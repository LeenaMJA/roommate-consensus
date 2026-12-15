import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { z } from 'zod'
import { demoSnapshot } from './demo-fit'
import { PublicError } from './server/http'
import type { Action, Board, Invite, Preferences, Result } from './types'
import { parseCommand } from './validation'

export const idleSeconds = 2 * 60 * 60
const sessionLimit = 64

type Demo = {
  boards: Board[]
  tokens: Map<string, { board: Board; invite: Invite }>
  privateValues: Map<string, Preferences>
  timer: NodeJS.Timeout
  expires: number
}

function secret() {
  return randomBytes(32).toString('hex')
}
function hash(token: string) {
  return createHash('sha256').update(token).digest('hex')
}

function checkLimit(count: number, maximum: number) {
  if (count >= maximum) {
    throw new PublicError(409, 'Demo limit reached. Reset the demo to start fresh.')
  }
}

const envelope = z.strictObject({ action: z.string(), payload: z.unknown() })

function commandFor(input: unknown) {
  const request = envelope.safeParse(input)
  if (request.success) {
    const { action, payload } = request.data
    if (action === 'reset' && z.strictObject({}).safeParse(payload).success) {
      return { action: 'reset' } as const
    }
    const command = parseCommand(action, payload)
    if (command) return command
  }
  throw new PublicError(400, 'Check the submitted details and try again.')
}

// Each browser gets an independent copy of the fictional household. Nothing in
// this adapter can access a Supabase session, household or invitation.
export class DemoStore {
  private sessions = new Map<string, Demo>()

  constructor(private readonly seed: Board) {}

  private discard(key: string) {
    const demo = this.sessions.get(key)
    if (!demo) return
    clearTimeout(demo.timer)
    demo.privateValues.clear()
    this.sessions.delete(key)
  }

  run(key: string | undefined, input: unknown, now = Date.now()) {
    const command = commandFor(input)
    for (const [id, demo] of this.sessions) {
      if (demo.expires <= now) this.discard(id)
    }
    if (key && command.action === 'reset') this.discard(key)
    let demo = key ? this.sessions.get(key) : undefined
    if (!key || !demo) {
      if (command.action !== 'session' && command.action !== 'reset') {
        throw new PublicError(410, 'Demo expired. Refresh to start again.')
      }
      if (this.sessions.size >= sessionLimit) {
        // Map insertion order is least recently used first.
        const oldest = this.sessions.keys().next()
        if (!oldest.done) this.discard(oldest.value)
      }
      const id = secret()
      key = id
      // Purge even if the server receives no further requests.
      const timer = setTimeout(() => this.discard(id), idleSeconds * 1000).unref()
      demo = {
        boards: [structuredClone(this.seed)],
        tokens: new Map(),
        privateValues: new Map(),
        timer,
        expires: 0,
      }
    }
    demo.timer.refresh()
    demo.expires = now + idleSeconds * 1000
    this.sessions.delete(key)
    this.sessions.set(key, demo)
    const result = apply(demo, this.seed.members[0].id, command, now)
    return { key, result }
  }
}

function apply(
  demo: Demo,
  userId: string,
  command: ReturnType<typeof commandFor>,
  now: number,
): Result<Action> {
  const { boards, tokens, privateValues } = demo
  const createdAt = new Date(now).toISOString()
  switch (command.action) {
    case 'reset':
      return { ok: true }
    case 'session':
      return { userId, households: boards.map((b) => b.household) }
    case 'create': {
      checkLimit(boards.length, 8)
      const { name, location, currency, displayName } = command.payload
      const id = randomUUID()
      boards.unshift({
        household: { id, name, location, currency, role: 'owner' },
        members: [{ id: userId, name: displayName, role: 'owner' }],
        listings: [],
        invites: [],
        preferencesSaved: false,
        optedIn: false,
      })
      return { householdId: id }
    }
    case 'join': {
      // Simulate the new roommate in this sandbox only. The viewer stays the owner.
      const digest = hash(command.payload.token)
      const entry = tokens.get(digest)
      if (
        !entry ||
        entry.invite.revoked ||
        entry.invite.used ||
        Date.parse(entry.invite.expiresAt) <= now
      ) {
        throw new PublicError(400, 'This demo invitation is unavailable.')
      }
      const { board, invite } = entry
      invite.used = true
      tokens.delete(digest)
      board.members.push({ id: randomUUID(), name: command.payload.displayName, role: 'member' })
      board.optedIn = false
      privateValues.delete(board.household.id)
      return { householdId: board.household.id }
    }
  }

  const board = boards.find((b) => b.household.id === command.payload.householdId)
  if (!board) throw new PublicError(404, 'Household unavailable.')
  switch (command.action) {
    case 'board':
      return demoSnapshot(board, privateValues.get(board.household.id))
    case 'invite': {
      checkLimit(board.invites.length, 30)
      const expiresAt = new Date(now + 7 * 86_400_000).toISOString()
      const invite = { id: randomUUID(), expiresAt, revoked: false, used: false }
      board.invites.unshift(invite)
      const token = secret()
      tokens.set(hash(token), { board, invite })
      return { token }
    }
    case 'revoke': {
      const invite = board.invites.find((i) => i.id === command.payload.inviteId)
      if (!invite || invite.used) throw new PublicError(404, 'Invitation unavailable.')
      invite.revoked = true
      return { ok: true }
    }
    case 'preferences':
    case 'clearPreferences':
      board.preferencesSaved = command.action === 'preferences'
      board.optedIn = command.action === 'preferences' && command.payload.preferences.optIn
      if (command.action === 'preferences' && board.optedIn && board.members.length >= 2) {
        privateValues.set(board.household.id, command.payload.preferences)
      } else {
        privateValues.delete(board.household.id)
      }
      return { ok: true }
    case 'add':
      checkLimit(board.listings.length, 30)
      board.listings.unshift({
        ...command.payload.listing,
        id: randomUUID(),
        authorId: userId,
        createdAt,
        favorites: [],
        comments: [],
        fit: 'off',
      })
      return { ok: true }
    case 'favorite':
    case 'comment': {
      const listing = board.listings.find((l) => l.id === command.payload.listingId)
      if (!listing) throw new PublicError(404, 'Listing unavailable.')
      if (command.action === 'favorite') {
        listing.favorites = listing.favorites.filter((id) => id !== userId)
        if (command.payload.favorite) listing.favorites.push(userId)
      } else {
        checkLimit(
          board.listings.reduce((sum, l) => sum + l.comments.length, 0),
          30,
        )
        listing.comments.push({
          id: randomUUID(),
          authorId: userId,
          body: command.payload.body,
          createdAt,
        })
      }
      return { ok: true }
    }
  }
}
