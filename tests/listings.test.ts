import { test } from 'node:test'
import assert from 'node:assert/strict'
import { selectListings, emptyFilters } from '../lib/listings'
import { demoBoard } from '../lib/seed'
import { listingSchema, parseCommand } from '../lib/validation'

const { listings } = demoBoard
test('filtering excludes unknown facts and respects the rent currency and shared votes', () => {
  const items = [...listings, { ...listings[1], currency: 'USD' }]
  const filtered = selectListings(
    items,
    '',
    {
      ...emptyFilters,
      maxRent: '3400',
      currency: 'CAD',
      maxCommute: '30',
      minBeds: '3',
      minBaths: '1.5',
      furnished: 'false',
    },
    'rent',
    false,
  )
  assert.deepEqual(
    filtered.map((l) => l.title),
    ['Canvas Lofts', 'Willow Place'],
  )
  assert.deepEqual(
    selectListings(items, 'Liberty', { ...emptyFilters, currency: 'USD' }, 'newest', false).map(
      (l) => l.currency,
    ),
    ['USD'],
  )
  assert.deepEqual(
    selectListings(items, '', emptyFilters, 'newest', true).map((l) => l.title),
    ['Linden House', 'Cedar Grove', 'Willow Place'],
  )
  assert.equal(
    selectListings(items, '', { ...emptyFilters, maxCommute: '1440' }, 'commute', false).some(
      (l) => l.commute === null,
    ),
    false,
  )
  assert.equal(
    selectListings(items, '', { ...emptyFilters, furnished: 'false' }, 'newest', false).some(
      (l) => l.furnished === null,
    ),
    false,
  )
  assert.deepEqual(selectListings(items, 'bunkhouse', emptyFilters, 'rent', false), [])
})

test('invalid links, inconsistent room totals and malformed listing facts are rejected', () => {
  const good = {
    url: 'https://flat.example/unit?id=2',
    area: 'South',
    title: 'Pine',
    rent: 1400,
    currency: 'USD',
    rooms: [650, 750],
    furnished: null,
    beds: 2,
    baths: 1.5,
    commute: 0,
  }
  assert.equal(listingSchema.safeParse(good).success, true)
  for (const invalid of [
    { url: 'https://name:pass@flat.example/' },
    { url: 'javascript:void(0)' },
    { url: 'file:///tmp' },
    { url: 'https://flat.example/a\x07b' },
    { url: 'https://flat.example:99999/' },
    { url: 'https://flat.example/\nfoo' },
    { url: 'http://' },
    { rent: 1.009 },
    { rent: 0 },
    { rooms: [700, 701] },
    { rooms: [0] },
    { area: ' ' },
    { baths: 1.33 },
    { beds: 1.5 },
    { commute: -1 },
    { currency: '$$$' },
    { furnished: 'yes' },
    { authorId: demoBoard.members[2].id },
    { fit: 'match' },
  ]) {
    assert.equal(listingSchema.safeParse({ ...good, ...invalid }).success, false)
  }
  const householdId = demoBoard.household.id
  for (const action of ['__proto__', 'toString', {}, 1, null])
    assert.equal(parseCommand(action, {}), null)
  assert.equal(parseCommand('comment', { householdId, listingId: listings[0].id, body: '  ' }), null)
  assert.equal(parseCommand('add', { householdId, listing: good })?.action, 'add')
})
