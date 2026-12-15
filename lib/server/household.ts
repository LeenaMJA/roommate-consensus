import { randomBytes } from 'node:crypto'
import { z } from 'zod'
import type { Action, Result } from '../types'
import { parseCommand, pointSchema } from '../validation'
import { PublicError } from './http'

// The RPC runs with the same authenticated user's JWT as getUser(). No admin key.
export type Gateway = {
  verifiedUserId(): Promise<string | null>
  rpc(action: Action, payload: object): Promise<unknown>
}

// Use an explicit, nested allowlist on outbound JSON. If the database response
// changes, new columns must not become visible to browsers automatically.
const id = z.string()
const role = z.enum(['owner', 'member'])
const household = z.object({ id, name: z.string(), role, location: z.string(), currency: z.string() })
const session = z.object({ userId: id, households: z.array(household) })
const board = z.object({
  household,
  preferencesSaved: z.boolean(),
  optedIn: z.boolean(),
  members: z.array(z.object({ id, role, name: z.string() })),
  invites: z.array(z.object({ id, expiresAt: z.string(), revoked: z.boolean(), used: z.boolean() })),
  listings: z.array(
    z.object({
      id,
      authorId: id,
      createdAt: z.string(),
      title: z.string(),
      area: z.string(),
      point: z.object(pointSchema.shape).optional(),
      url: z.string(),
      currency: z.string(),
      rent: z.number(),
      rooms: z.array(z.number()),
      beds: z.number().nullable(),
      baths: z.number().nullable(),
      commute: z.number().nullable(),
      furnished: z.boolean().nullable(),
      favorites: z.array(id),
      comments: z.array(z.object({ id, authorId: id, body: z.string(), createdAt: z.string() })),
      fit: z.enum(['off', 'incomplete', 'review', 'match']),
    }),
  ),
})

function denied() {
  return new PublicError(403, 'You do not have access to this household or action.')
}

function result(data: unknown) {
  if (data && typeof data === 'object' && 'error' in data) {
    switch (data.error) {
      case 'forbidden':
        throw denied()
      case 'invalid':
        throw new PublicError(400, 'Check your entries and try again.')
      case 'invite':
        throw new PublicError(400, 'This invite is invalid or no longer active.')
      case 'missing':
        throw new PublicError(404, 'This item is unavailable.')
      default:
        throw new PublicError(503, 'Could not complete this request. Please try again.')
    }
  }
  return data
}

const envelope = z.strictObject({ action: z.string(), payload: z.unknown() })

export async function householdRequest(input: unknown, db: Gateway | null): Promise<Result<Action>> {
  const request = envelope.safeParse(input)
  const command = request.success && parseCommand(request.data.action, request.data.payload)
  if (!command) throw new PublicError(400, 'Check your entries and try again.')

  const { action, payload } = command
  const userId = await db?.verifiedUserId()
  if (!db || !userId) {
    if (action === 'session') return { userId: null, households: [] }
    throw new PublicError(401, 'Sign in to continue.')
  }

  // A user may create or join before they have a membership. For everything
  // scoped to a household, check membership before forwarding a command, then
  // SQL rechecks it in the same transaction as the actual read or write.
  if (action === 'create' || action === 'join') {
    return z.object({ householdId: id }).parse(result(await db.rpc(action, payload)))
  }
  const mine = session.parse(result(await db.rpc('session', {})))
  if (mine.userId !== userId) throw denied()
  if (action === 'session') return mine

  const membership = mine.households.find((h) => h.id === payload.householdId)
  if (!membership) throw denied()
  if ((action === 'invite' || action === 'revoke') && membership.role !== 'owner') throw denied()

  if (action === 'board' || 'listingId' in payload || 'inviteId' in payload) {
    const data = board.parse(result(await db.rpc('board', { householdId: membership.id })))
    if (data.household.id !== membership.id || data.household.role !== membership.role) throw denied()
    if (membership.role !== 'owner') data.invites = []
    if (action === 'board') return data
    if ('listingId' in payload && !data.listings.some((item) => item.id === payload.listingId))
      throw denied()
    if ('inviteId' in payload && !data.invites.some((item) => item.id === payload.inviteId))
      throw denied()
  }

  if (action === 'invite') {
    const token = randomBytes(32).toString('hex')
    z.object({ ok: z.literal(true) }).parse(result(await db.rpc(action, { ...payload, token })))
    return { token }
  }
  const response = result(await db.rpc(action, payload))
  return z.object({ ok: z.literal(true) }).parse(response)
}
