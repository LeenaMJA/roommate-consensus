import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { DemoStore, idleSeconds } from '../lib/demo-server'
import { demoBoard } from '../lib/seed'
import type { Action, Board, Commands, Result } from '../lib/types'

const householdId = randomUUID()
const owner = { id: randomUUID(), name: 'Demo owner', role: 'owner' } as const
const seed: Board = {
  household: { id: householdId, name: 'Demo', location: 'Test City', currency: 'CAD', role: 'owner' },
  members: [owner],
  listings: [],
  invites: [],
  preferencesSaved: false,
  optedIn: false,
}
const create = { name: 'Flat', location: 'Testville', currency: 'EUR', displayName: 'Visitor' }
const listing = {
  title: 'Test flat',
  area: 'North',
  rent: 2500,
  currency: 'EUR',
  url: 'https://example.org/flat',
  beds: 2,
  baths: 1.5,
  rooms: [1100, 1400],
  commute: null,
  furnished: false,
}
const session = { action: 'session', payload: {} }

function visitor(store: DemoStore) {
  const { key } = store.run(undefined, session)
  return <A extends Action>(action: A, payload: Commands[A]) =>
    store.run(key, { action, payload }).result as Result<A>
}

test('demo creates an isolated household and supports two listings, comments and favorites', () => {
  const store = new DemoStore(seed)
  const first = visitor(store)
  const other = visitor(store)
  const created = first('create', create)
  assert.equal(first('session', {}).households[0].currency, 'EUR')
  assert.throws(() => other('board', created), { status: 404 })
  first('add', { ...created, listing })
  first('add', { ...created, listing: { ...listing, title: 'Second flat', rooms: [] } })
  const { listings } = first('board', created)
  assert.deepEqual(
    listings.map((l) => l.title),
    ['Second flat', listing.title],
  )
  assert.ok(listings.every((l) => l.fit === 'off'))
  const target = { ...created, listingId: listings[0].id }
  assert.throws(() => first('favorite', { ...target, householdId, favorite: true }), { status: 404 })
  first('favorite', { ...target, favorite: true })
  first('favorite', { ...target, favorite: true })
  first('comment', { ...target, body: 'Looks good!' })
  const updated = first('board', created).listings[0]
  assert.deepEqual(updated.favorites, [owner.id])
  assert.equal(updated.comments[0].body, 'Looks good!')
  first('favorite', { ...target, favorite: false })
  assert.deepEqual(first('board', created).listings[0].favorites, [])
})

test('demo invites are browser-local, revocable, single-use and never included on the board', () => {
  const store = new DemoStore(seed)
  const first = visitor(store)
  const other = visitor(store)
  const join = { ...first('invite', { householdId }), displayName: 'Demo guest' }
  const { invites } = first('board', { householdId })
  assert.ok(!JSON.stringify(invites).includes(join.token))
  assert.throws(() => other('join', join), { status: 400 })
  first('revoke', { householdId, inviteId: invites[0].id })
  assert.throws(() => first('join', join), { status: 400 })
  const valid = { ...join, ...first('invite', { householdId }) }
  first('join', valid)
  assert.throws(() => first('join', valid), { status: 400 })
  assert.equal(first('board', { householdId }).members.length, 2)
  assert.equal(other('board', { householdId }).members.length, 1)
  assert.equal(first('session', {}).userId, owner.id)
})

test('even an active demo rejects an invite at the seven-day deadline', () => {
  const store = new DemoStore(seed)
  const { key } = store.run(undefined, session, 0)
  const { token } = store.run(key, { action: 'invite', payload: { householdId } }, 0)
    .result as Result<'invite'>
  const hour = 3_600_000
  for (let i = 1; i < 7 * 24; i++) store.run(key, session, i * hour)
  const join = { action: 'join', payload: { token, displayName: 'Late guest' } }
  assert.throws(() => store.run(key, join, 7 * 24 * hour), { status: 400 })
})

test('a one-person demo returns only preference flags and rejects invalid requests', () => {
  const run = visitor(new DemoStore(seed))
  const preferences = {
    cap: 918.71,
    minBeds: 2,
    minBaths: 0,
    furnished: true,
    maxCommute: 33,
    optIn: true,
  }
  run('preferences', { householdId, preferences })
  assert.deepEqual(run('board', { householdId }), { ...seed, preferencesSaved: true, optedIn: true })
  run('clearPreferences', { householdId })
  assert.deepEqual(run('board', { householdId }), seed)
  assert.throws(() => run('add', { householdId, listing: { ...listing, rent: -10 } }), { status: 400 })
  assert.throws(() => run('preferences', { householdId, preferences: { ...preferences, cap: 0 } }), {
    status: 400,
  })
  for (let i = 0; i < 7; i++) run('create', create)
  assert.throws(() => run('create', create), { status: 409 })
})

const optedIn = { cap: 1200, minBeds: 0, minBaths: 0, furnished: false, maxCommute: null, optIn: true }

test('demo fit requires opt-in, stays anonymous and resets on opt-out, deletion or a new audience', () => {
  const store = new DemoStore(demoBoard)
  const first = visitor(store)
  const second = visitor(store)
  const maple = { householdId: demoBoard.household.id }
  const board = () => first('board', maple)
  const save = (optIn: boolean) => first('preferences', { ...maple, preferences: { ...optedIn, optIn } })
  const off = () => assert.ok(board().listings.every((l) => l.fit === 'off'))
  off()
  assert.deepEqual(save(true), { ok: true })
  const snapshot = board()
  assert.deepEqual(
    snapshot.listings.map((l) => l.fit),
    ['match', 'review', 'review', 'incomplete', 'incomplete', 'incomplete'],
  )
  // The response contains exactly the original public facts, verdicts and
  // viewer flags, even after all simulated roommates have opted in.
  assert.deepEqual(
    { ...snapshot, listings: snapshot.listings.map((l) => ({ ...l, fit: 'off' })) },
    { ...demoBoard, preferencesSaved: true, optedIn: true },
  )
  assert.deepEqual(second('board', maple), demoBoard)
  const another = first('create', create)
  first('add', { ...another, listing })
  assert.equal(first('board', another).listings[0].fit, 'off')
  save(false)
  off()
  assert.equal(board().preferencesSaved, true)
  save(true)
  first('clearPreferences', maple)
  assert.deepEqual(board(), demoBoard)
  save(true)
  first('join', { ...first('invite', maple), displayName: 'Fern' })
  assert.equal(board().optedIn, false)
  off()
})

test('demo compares sorted room prices in cents and applies each must-have without reasons', () => {
  const run = visitor(new DemoStore(seed))
  const home = run('create', create)
  const flat = { ...listing, commute: 20, rooms: [1379.42, 1120.58] }
  const prefs = { ...optedIn, cap: 1379.42 }
  const fit = () => run('board', home).listings[0].fit
  run('add', { ...home, listing: flat })
  run('preferences', { ...home, preferences: prefs })
  assert.equal(fit(), 'off')
  run('join', { ...run('invite', home), displayName: 'Roommate' })
  assert.equal(fit(), 'off')
  run('preferences', { ...home, preferences: prefs })
  assert.equal(fit(), 'match')
  run('add', { ...home, listing: { ...flat, rooms: [...flat.rooms].reverse() } })
  assert.equal(fit(), 'match')
  for (const change of [
    { cap: 1379.41 },
    { minBeds: 3 },
    { minBaths: 2 },
    { maxCommute: 19 },
    { furnished: true },
  ]) {
    run('preferences', { ...home, preferences: { ...prefs, ...change } })
    assert.equal(fit(), 'review')
  }
  run('preferences', { ...home, preferences: prefs })
  for (const change of [
    { currency: 'CAD' },
    { beds: 1 },
    { beds: null },
    { baths: null },
    { commute: null },
    { furnished: null },
    { rooms: [] },
    { rooms: [2500] },
    { rooms: [1120.57, 1379.42] },
    { rooms: [100, 1000, 1400] },
  ]) {
    run('add', { ...home, listing: { ...flat, ...change } })
    assert.equal(fit(), 'incomplete')
  }
  const snapshot = run('board', home)
  assert.equal(snapshot.listings.at(-1)?.fit, 'match')
  assert.deepEqual(snapshot.listings.at(-1)?.rooms, flat.rooms)
})

test('reset and idle expiry invalidate the previous demo cookie', () => {
  const store = new DemoStore(demoBoard)
  const { key } = store.run('supplied-by-client', session, 0)
  assert.match(key, /^[0-9a-f]{64}$/)
  const maple = { householdId: demoBoard.household.id }
  const prefs = { action: 'preferences', payload: { ...maple, preferences: optedIn } }
  const board = { action: 'board', payload: maple }
  store.run(key, prefs, 0)
  const reset = store.run(key, { action: 'reset', payload: {} }, 0)
  assert.notEqual(reset.key, key)
  assert.deepEqual(store.run(reset.key, board, 0).result, demoBoard)
  store.run(reset.key, prefs, 0)
  assert.throws(() => store.run(key, board, 1), { status: 410 })
  assert.throws(() => store.run(reset.key, board, idleSeconds * 1000), { status: 410 })
  const fresh = store.run(reset.key, session, idleSeconds * 1000)
  assert.deepEqual(store.run(fresh.key, board, idleSeconds * 1000).result, demoBoard)
})
