import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { randomUUID, randomBytes } from 'node:crypto'
import { createDatabase, rpc as callRpc } from './db-fixture.mjs'

const alice = randomUUID(),
  ben = randomUUID(),
  cam = randomUUID()
const token = () => randomBytes(32).toString('hex')
let db
before(async () => {
  db = await createDatabase([alice, ben, cam])
})
after(async () => {
  await db.close()
})
const rpc = (...args) => callRpc(db, ...args)

const ok = { ok: true }
const invalid = { error: 'invalid' }
const forbidden = { error: 'forbidden' }
const missing = { error: 'missing' }
const unavailable = { error: 'invite' }
const home = { name: 'Tiny Castle', location: 'Storyvale', currency: 'EUR', displayName: 'Alice' }
const listing = {
  title: 'Terrace flat',
  area: 'North',
  url: 'https://apartments.example/2',
  rent: 2100,
  currency: 'EUR',
  beds: 2,
  baths: 1.5,
  furnished: true,
  commute: 22,
  rooms: [1200, 900],
}
const preferences = {
  cap: 1291.23,
  minBeds: 2,
  minBaths: 1,
  furnished: false,
  maxCommute: 28,
  optIn: true,
}

async function create(user = alice) {
  const result = await rpc(user, 'create', home)
  assert.ok(result.householdId)
  return result
}

const board = (user, group) => rpc(user, 'board', group)
async function addMember(group, id, name) {
  const key = token()
  assert.deepEqual(await rpc(alice, 'invite', { ...group, token: key }), ok)
  assert.deepEqual(await rpc(id, 'join', { token: key, displayName: name }), group)
}

test('create, join and share a listing, vote and discussion within the household', async () => {
  const group = await create()
  await addMember(group, ben, 'Ben')
  assert.deepEqual(await rpc(alice, 'add', { ...group, listing }), ok)
  const first = await board(ben, group)
  assert.equal(first.household.role, 'member')
  assert.deepEqual(first.members, [
    { id: alice, name: 'Alice', role: 'owner' },
    { id: ben, name: 'Ben', role: 'member' },
  ])
  assert.deepEqual(first.invites, [])
  assert.equal(first.listings[0].fit, 'off')
  assert.equal(first.listings[0].authorId, alice)
  const target = { ...group, listingId: first.listings[0].id }
  for (const user of [alice, ben, ben]) {
    assert.deepEqual(await rpc(user, 'favorite', { ...target, favorite: true }), ok)
  }
  assert.deepEqual(await rpc(alice, 'favorite', { ...target, favorite: false }), ok)
  assert.deepEqual(await rpc(ben, 'comment', { ...target, body: 'Near the park?' }), ok)
  assert.deepEqual(await rpc(alice, 'comment', { ...target, body: 'Yes!\nAcross the street.' }), ok)
  for (const body of ['', '   ', 'x'.repeat(1001), 'bad\u0001value', 7]) {
    assert.deepEqual(await rpc(ben, 'comment', { ...target, body }), invalid)
  }
  assert.deepEqual(await rpc(ben, 'favorite', { ...target, favorite: 'false' }), invalid)
  const {
    listings: [shared],
  } = await board(alice, group)
  assert.deepEqual(shared.favorites, [ben])
  assert.equal(shared.comments[0].body, 'Near the park?')
  assert.equal(shared.comments[0].authorId, ben)
  assert.equal(shared.comments[1].body, 'Yes!\nAcross the street.')
  assert.equal(shared.comments.length, 2)
  assert.deepEqual(shared.rooms, listing.rooms)
})

test('optional listing points are scoped to the household and independent of group fit', async () => {
  const group = await create()
  await addMember(group, ben, 'Ben')
  assert.deepEqual(await rpc(alice, 'add', { ...group, listing }), ok)
  const points = [
    { lat: 0, lng: 0 },
    { lat: -90, lng: 180 },
    { lat: 90, lng: -180 },
    { lat: -12.3456789, lng: 120.01345 },
  ]
  for (const [i, point] of points.entries()) {
    const pinned = { ...listing, title: 'Flat ' + i, point }
    assert.deepEqual(await rpc(ben, 'add', { ...group, listing: pinned }), ok)
    assert.deepEqual(await rpc(cam, 'add', { ...group, listing: pinned }), forbidden)
  }
  assert.deepEqual(await board(cam, group), forbidden)
  const { listings } = await board(alice, group)
  assert.equal(listings.length, points.length + 1)
  assert.ok(listings.every((l) => l.fit === 'off'))
  assert.equal('point' in listings.find((l) => l.title === listing.title), false)
  for (const [i, point] of points.entries()) {
    assert.deepEqual(listings.find((l) => l.title === 'Flat ' + i).point, point)
  }
  for (const user of [alice, ben]) {
    assert.deepEqual(await rpc(user, 'preferences', { ...group, preferences }), ok)
  }
  assert.ok((await board(ben, group)).listings.every((l) => l.fit === 'match'))
})

test('direct RPC rejects missing coordinate halves, invalid ranges, types and extra keys', async () => {
  const group = await create()
  for (const point of [
    null,
    {},
    [1, 2],
    { lat: 1 },
    { lng: 1 },
    { lat: 1, lng: null },
    { lat: '1', lng: 2 },
    { lat: 1, lng: false },
    { lat: 1, lng: 2, label: 'extra' },
    { lat: -90.00001, lng: 0 },
    { lat: 90.01, lng: 0 },
    { lat: 0, lng: 180.01 },
    { lat: 0, lng: -180.01 },
  ]) {
    assert.deepEqual(await rpc(alice, 'add', { ...group, listing: { ...listing, point } }), invalid)
  }
  assert.deepEqual((await board(alice, group)).listings, [])
})

test('grant boundaries and default-deny RLS protect every table and private helper', async () => {
  const { rows } = await db.query(`
    select tablename, rowsecurity from pg_tables where schemaname = 'household_private'
  `)
  assert.equal(rows.length, 7)
  for (const { tablename, rowsecurity } of rows) {
    assert.equal(rowsecurity, true)
    for (const role of ['anon', 'authenticated']) {
      await assert.rejects(
        db.transaction(async (tx) => {
          await tx.exec('set local role ' + role)
          await tx.query(`select * from household_private.${tablename}`)
        }),
        { code: '42501' },
      )
    }
  }
  await assert.rejects(
    db.transaction(async (tx) => {
      await tx.exec('set local role anon')
      await tx.query("select public.household_api('session', '{}')")
    }),
    { code: '42501' },
  )
  await assert.rejects(
    db.transaction(async (tx) => {
      await tx.exec('set local role authenticated')
      await tx.query('select household_private.board(null, null)')
    }),
    { code: '42501' },
  )
  assert.deepEqual(await rpc(null, 'session'), forbidden)

  // Verify defense in depth even after intentionally granting table access.
  const group = await create()
  assert.deepEqual(await rpc(alice, 'preferences', { ...group, preferences }), ok)
  await db.transaction(async (tx) => {
    await tx.exec(`
      grant usage on schema household_private to authenticated;
      grant select, insert, update, delete on household_private.preferences to authenticated;
      set local role authenticated;
    `)
    for (const id of [alice, ben]) {
      await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [id])
      assert.equal((await tx.query('select * from household_private.preferences')).rows.length, 0)
      assert.equal((await tx.query('delete from household_private.preferences')).affectedRows, 0)
    }
    await tx.rollback()
  })
  assert.equal((await board(alice, group)).preferencesSaved, true)
})

test('denies all foreign household actions and mixing item IDs across households', async () => {
  const group = await create()
  const other = await create(cam)
  await addMember(group, ben, 'Ben')
  assert.deepEqual(await rpc(ben, 'add', { ...group, listing }), ok)
  const first = await board(alice, group)
  const listingId = first.listings[0].id
  const inviteId = first.invites[0].id
  const session = await rpc(cam, 'session')
  assert.equal(session.userId, cam)
  assert.deepEqual(
    session.households.map((h) => h.id),
    [other.householdId],
  )
  for (const [action, details] of [
    ['board', {}],
    ['add', { listing }],
    ['favorite', { listingId, favorite: true }],
    ['comment', { listingId, body: 'Crossed wires' }],
    ['preferences', { preferences }],
    ['clearPreferences', {}],
    ['invite', { token: token() }],
    ['revoke', { inviteId }],
  ]) {
    assert.deepEqual(await rpc(cam, action, { ...group, ...details }), forbidden, action)
  }
  assert.deepEqual(await rpc(cam, 'comment', { ...other, listingId, body: 'Oops' }), missing)
  assert.deepEqual(await rpc(cam, 'favorite', { ...other, listingId, favorite: true }), missing)
  assert.deepEqual(await rpc(cam, 'revoke', { ...other, inviteId }), missing)
  assert.deepEqual(await rpc(ben, 'invite', { ...group, token: token() }), forbidden)
  assert.deepEqual(await rpc(ben, 'revoke', { ...group, inviteId }), forbidden)
  assert.deepEqual(
    await rpc(ben, 'favorite', { ...group, listingId, favorite: true, userId: alice }),
    invalid,
  )
  assert.deepEqual(await board(alice, group), first)
})

test('invite tokens are hashed, single-use and left active by existing members', async () => {
  const group = await create()
  const key = token()
  assert.deepEqual(await rpc(alice, 'invite', { ...group, token: key }), ok)
  const owner = await board(alice, group)
  const [invite] = owner.invites
  assert.equal(JSON.stringify(owner).includes(key), false)
  const {
    rows: [stored],
  } = await db.query(
    `
    select token_hash = sha256(decode($1, 'hex')) as hashed,
           expires_at - created_at = interval '168 hours' as duration
    from household_private.invites where id = $2`,
    [key, invite.id],
  )
  assert.deepEqual(stored, { hashed: true, duration: true })
  const request = { token: key, displayName: 'Ben' }
  assert.deepEqual(await rpc(alice, 'join', request), group)
  assert.deepEqual(await rpc(ben, 'join', request), group)
  assert.deepEqual(await rpc(cam, 'join', request), unavailable)
  assert.deepEqual(await rpc(cam, 'join', { ...request, token: token() }), unavailable)
  assert.equal((await board(alice, group)).invites[0].used, true)
  assert.deepEqual(await rpc(alice, 'revoke', { ...group, inviteId: invite.id }), missing)
})

test('revocation and expiry each block redemption before membership is granted', async () => {
  const group = await create()
  for (const mode of ['expire', 'revoke']) {
    const key = token()
    assert.deepEqual(await rpc(alice, 'invite', { ...group, token: key }), ok)
    const inviteId = (await board(alice, group)).invites[0].id
    if (mode === 'expire') {
      await db.query(
        "update household_private.invites set expires_at = now() - interval '1 second' where id = $1",
        [inviteId],
      )
    } else {
      assert.deepEqual(await rpc(alice, 'revoke', { ...group, inviteId }), ok)
    }
    assert.deepEqual(await rpc(ben, 'join', { token: key, displayName: 'Ben' }), unavailable)
    assert.deepEqual(await board(ben, group), forbidden)
  }
  assert.equal((await board(alice, group)).members.length, 1)
})

test('preferences are write-only, require unanimous explicit consent and reset on audience change', async () => {
  const group = await create()
  assert.deepEqual(await rpc(alice, 'add', { ...group, listing }), ok)
  const save = (user, overrides = {}) =>
    rpc(user, 'preferences', { ...group, preferences: { ...preferences, ...overrides } })
  const fit = async () => (await board(alice, group)).listings[0].fit
  assert.deepEqual(await save(alice), ok)
  assert.equal(await fit(), 'off')
  await addMember(group, ben, 'Ben')
  assert.equal((await board(alice, group)).optedIn, false)
  const before = await board(ben, group)
  assert.deepEqual(await save(alice), ok)
  assert.equal(await fit(), 'off')
  assert.deepEqual(await board(ben, group), before)
  assert.deepEqual(await save(ben, { optIn: false }), ok)
  assert.equal(await fit(), 'off')
  assert.deepEqual(await save(ben, { cap: 900 }), ok)
  assert.equal(await fit(), 'match')
  for (const user of [alice, ben]) {
    const view = await board(user, group)
    assert.equal(view.preferencesSaved, true)
    assert.equal(view.optedIn, true)
    assert.doesNotMatch(
      JSON.stringify(view),
      /1291\.23|"(cap|minBeds|minBaths|maxCommute|optIn|reason|preferences|caps)"/,
    )
  }
  assert.deepEqual(await rpc(ben, 'clearPreferences', { ...group, userId: alice }), invalid)
  assert.deepEqual(await rpc(ben, 'clearPreferences', group), ok)
  assert.equal(await fit(), 'off')
  assert.equal((await board(alice, group)).preferencesSaved, true)
  assert.equal((await board(ben, group)).preferencesSaved, false)
  assert.deepEqual(await save(ben), ok)
  assert.equal(await fit(), 'match')
  await addMember(group, cam, 'Cam')
  assert.equal((await board(alice, group)).optedIn, false)
  assert.equal((await board(ben, group)).optedIn, false)
  assert.equal(await fit(), 'off')
})

test('unknown facts, different currencies and incomplete room splits never show a match', async () => {
  const group = await create()
  await addMember(group, ben, 'Ben')
  for (const user of [alice, ben]) {
    assert.deepEqual(await rpc(user, 'preferences', { ...group, preferences }), ok)
  }
  for (const change of [
    { currency: 'CAD' },
    { rooms: [] },
    { rooms: [2100] },
    { rooms: [700, 700, 700] },
    { rooms: [1000, 1099.99] },
    { beds: 0 },
    { beds: 1 },
    { beds: null },
    { baths: null },
    { furnished: null },
    { commute: null },
  ]) {
    assert.deepEqual(await rpc(alice, 'add', { ...group, listing: { ...listing, ...change } }), ok)
  }
  const result = await board(ben, group)
  assert.equal(result.listings.length, 11)
  assert.ok(result.listings.every((item) => item.fit === 'incomplete'))
})

test('sorted caps and all must-haves contribute only a single, anonymous verdict', async () => {
  const group = await create()
  await addMember(group, ben, 'Ben')
  assert.deepEqual(await rpc(ben, 'add', { ...group, listing: { ...listing, furnished: false } }), ok)
  assert.deepEqual(
    await rpc(ben, 'preferences', {
      ...group,
      preferences: { ...preferences, cap: 1200, maxCommute: null },
    }),
    ok,
  )
  const check = async (change) => {
    assert.deepEqual(
      await rpc(alice, 'preferences', { ...group, preferences: { ...preferences, ...change } }),
      ok,
    )
    return board(ben, group)
  }
  const match = await check({ cap: 900, maxCommute: null })
  assert.equal(match.listings[0].fit, 'match')
  const review = structuredClone(match)
  review.listings[0].fit = 'review'
  for (const change of [
    { cap: 899.99 },
    { minBeds: 3 },
    { minBaths: 2 },
    { furnished: true },
    { maxCommute: 21 },
  ]) {
    assert.deepEqual(await check(change), review)
  }
  // Total caps exceed the rent, but neither roommate can afford the expensive room.
  assert.deepEqual(
    await rpc(ben, 'preferences', { ...group, preferences: { ...preferences, cap: 1199.99 } }),
    ok,
  )
  assert.deepEqual(await check({ cap: 1000 }), review)
})

test('invalid and spoofed RPC payloads fail without storing or echoing private inputs', async () => {
  const group = await create()
  for (const overrides of [
    { name: '    ' },
    { currency: 'eu' },
    { displayName: 'x'.repeat(41) },
    { role: 'owner' },
  ]) {
    assert.deepEqual(await rpc(alice, 'create', { ...home, ...overrides }), invalid)
  }
  for (const patch of [
    { cap: 0 },
    { cap: '1291.23' },
    { cap: 1.234 },
    { cap: null },
    { minBeds: 1.1 },
    { minBaths: 0.25 },
    { maxCommute: 1441 },
    { furnished: 'true' },
    { optIn: undefined },
    { userId: ben },
  ]) {
    assert.deepEqual(
      await rpc(alice, 'preferences', { ...group, preferences: { ...preferences, ...patch } }),
      invalid,
    )
  }
  for (const change of [
    { title: '  ' },
    { title: 'bad\nvalue' },
    { area: 'x'.repeat(101) },
    { rent: -1 },
    { rent: 10000001 },
    { rent: '2100' },
    { url: 'javascript:alert(1)' },
    { url: 'https://me:you@example.org/1' },
    { url: 'https://example.org:65536' },
    { url: 'HTTPS://example.org:99999/flat' },
    { url: 'https://example.org:' + '9'.repeat(1600) },
    { url: 'https://example.org\\@other.org' },
    { url: 'https://example.org/ bad' },
    { url: 'http:///a' },
    { currency: 'usd' },
    { currency: 123 },
    { beds: -1 },
    { beds: 0.5 },
    { baths: 1.75 },
    { furnished: 0 },
    { commute: 1441 },
    { rooms: [null] },
    { rooms: [1000, 1100.01] },
    { rooms: Array(31).fill(1) },
    { rooms: ['1100'] },
    { rooms: {} },
    { authorId: cam },
    { baths: undefined },
  ]) {
    assert.deepEqual(
      await rpc(alice, 'add', { ...group, listing: { ...listing, ...change } }),
      invalid,
      JSON.stringify(change),
    )
  }
  assert.deepEqual(await rpc(alice, 'board', { householdId: 'not-an-id' }), invalid)
  assert.deepEqual(await rpc(alice, 'unknown', group), invalid)
  assert.deepEqual(await rpc(alice, 'invite', { ...group, token: 'abc' }), invalid)
  const view = await board(alice, group)
  assert.equal(view.preferencesSaved, false)
  assert.deepEqual(view.listings, [])
})

test('malformed nested JSON types return generic errors without exposing cast failures', async () => {
  const group = await create()
  for (const [key, action, value] of [
    ['listing', 'add', listing],
    ['preferences', 'preferences', preferences],
  ]) {
    for (const field of Object.keys(value)) {
      for (const malformed of [[], [false], {}, [{}], { message: 'x' }, '\b', '\u007f']) {
        if (field === 'rooms' && Array.isArray(malformed) && malformed.length === 0) continue
        const input = { ...group, [key]: { ...value, [field]: malformed } }
        assert.deepEqual(await rpc(alice, action, input), invalid)
      }
    }
  }
})
