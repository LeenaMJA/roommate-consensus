import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { type Gateway, householdRequest } from '../lib/server/household'
import { jsonPost, PublicError } from '../lib/server/http'
import type { Action, Household } from '../lib/types'

const userId = randomUUID()
const householdId = randomUUID()
const house: Household = {
  id: householdId,
  name: 'Test house',
  role: 'member',
  location: 'Fable',
  currency: 'EUR',
}
const preferences = {
  cap: 895,
  furnished: true,
  minBeds: 2,
  minBaths: 1,
  maxCommute: 22,
  optIn: false,
}

function service(role: Household['role'] = 'member') {
  const household = { ...house, role }
  const calls: Action[] = []
  const gateway: Gateway = {
    async verifiedUserId() {
      return userId
    },
    async rpc(action) {
      calls.push(action)
      switch (action) {
        case 'session':
          return { userId, households: [{ ...household, preferences }] }
        case 'board':
          return {
            household,
            members: [{ id: userId, role, name: 'Blue', preferences }],
            invites: [{ id: randomUUID(), expiresAt: '2030-07-11', revoked: false, used: false }],
            preferencesSaved: true,
            optedIn: false,
            preferences,
            listings: [],
          }
        default:
          return { ok: true, preferences }
      }
    },
  }
  return {
    gateway,
    calls,
    run(action: Action, payload: object = {}) {
      return householdRequest({ action, payload }, gateway)
    },
  }
}

const httpError = (status: number) => (e: unknown) => e instanceof PublicError && e.status === status

test('service requires verified identity before private reads, joining or writes', async () => {
  const { run, gateway, calls } = service()
  gateway.verifiedUserId = async () => null
  const anonymous = { userId: null, households: [] }
  assert.deepEqual(await run('session'), anonymous)
  assert.deepEqual(await householdRequest({ action: 'session', payload: {} }, null), anonymous)
  await assert.rejects(run('join', { displayName: 'Moss', token: '0'.repeat(64) }), httpError(401))
  await assert.rejects(run('board', { householdId }), httpError(401))
  await assert.rejects(run('preferences', { householdId, preferences }), httpError(401))
  assert.deepEqual(calls, [])

  gateway.verifiedUserId = async () => randomUUID()
  await assert.rejects(run('session'), httpError(403))
})

test('service blocks cross-household access and member invite management before mutations', async () => {
  const { run, calls } = service()
  const elsewhere = randomUUID()
  await assert.rejects(run('board', { householdId: elsewhere }), httpError(403))
  await assert.rejects(run('preferences', { householdId: elsewhere, preferences }), httpError(403))
  await assert.rejects(run('invite', { householdId }), httpError(403))
  await assert.rejects(run('revoke', { householdId, inviteId: randomUUID() }), httpError(403))
  assert.deepEqual(calls, ['session', 'session', 'session', 'session'])
})

test('nested resource IDs must belong to the same household', async () => {
  const { run, calls } = service('owner')
  const listingId = randomUUID()
  await assert.rejects(run('comment', { householdId, listingId, body: 'Hello!' }), httpError(403))
  await assert.rejects(run('favorite', { householdId, listingId, favorite: true }), httpError(403))
  await assert.rejects(run('revoke', { householdId, inviteId: randomUUID() }), httpError(403))
  assert.deepEqual(calls, ['session', 'board', 'session', 'board', 'session', 'board'])
})

test('private fields are stripped even if backend returns unexpected columns', async () => {
  const { run } = service()
  assert.deepEqual(await run('session'), { userId, households: [house] })
  assert.deepEqual(await run('preferences', { householdId, preferences }), { ok: true })
  assert.deepEqual(await run('board', { householdId }), {
    household: house,
    members: [{ id: userId, role: house.role, name: 'Blue' }],
    invites: [],
    listings: [],
    preferencesSaved: true,
    optedIn: false,
  })
})

test('owner invite tokens are generated in the service and rejected when supplied by callers', async () => {
  const { gateway, run } = service('owner')
  const rpc = gateway.rpc
  let privatePayload: object = {}
  gateway.rpc = async (action, payload) => {
    if (action === 'invite') privatePayload = payload
    return rpc(action, payload)
  }
  const first = await run('invite', { householdId })
  assert.ok('token' in first)
  assert.match(first.token, /^[a-f0-9]{64}$/)
  assert.deepEqual(privatePayload, { householdId, token: first.token })
  assert.notDeepEqual(await run('invite', { householdId }), first)
  await assert.rejects(run('invite', { householdId, token: first.token }), httpError(400))
})

test('malformed commands, spoofed identity and invalid preferences are not forwarded', async () => {
  const { gateway, run, calls } = service()
  await assert.rejects(householdRequest({ action: '__proto__', payload: {} }, gateway), httpError(400))
  await assert.rejects(run('join', { token: 'short', displayName: 'Blue' }), httpError(400))
  await assert.rejects(run('session', { userId }), httpError(400))
  await assert.rejects(
    run('preferences', { householdId, preferences: { ...preferences, cap: -1 } }),
    httpError(400),
  )
  assert.deepEqual(calls, [])
})

test('HTTP boundary blocks other origins, huge payloads and non-JSON input without reflecting secrets', async () => {
  const origin = process.env.APP_ORIGIN
    ? new URL(process.env.APP_ORIGIN).origin
    : 'https://roommate.example'
  const secret = 'sensitive data'
  const post = jsonPost(async () => {
    throw new Error(secret)
  })
  const send = (body: string, ref = origin, contentType = 'application/json') =>
    post(
      new Request(origin + '/api/household', {
        method: 'POST',
        headers: { origin: ref, 'content-type': contentType },
        body,
      }),
    )
  assert.equal((await send('{}', 'https://other.example')).status, 403)
  assert.equal((await send('{}', origin, 'text/plain')).status, 415)
  assert.equal((await send('x'.repeat(32769))).status, 413)
  assert.equal((await send('[')).status, 400)
  const reply = await send('{}')
  assert.equal(reply.status, 503)
  assert.match(reply.headers.get('cache-control')!, /no-store/)
  assert.equal((await reply.text()).includes(secret), false)
})
