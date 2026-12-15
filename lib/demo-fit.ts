import type { Board, Listing, Preferences } from './types'

// Only simulated roommates in one visitor's sandbox use these invented
// profiles. Nobody can join another visitor's sandbox or enter data for them.
const fictional: Preferences[] = [
  { cap: 1150, minBeds: 2, minBaths: 1, furnished: false, maxCommute: 20, optIn: true },
  { cap: 1250, minBeds: 2, minBaths: 1, furnished: false, maxCommute: null, optIn: true },
]

const cents = (value: number) => Math.round(value * 100)
const ascending = (a: number, b: number) => a - b

// Mirror household_private.board's verdict order. This function is only used
// by the demo server. The authenticated app computes the signal in Postgres.
function fit(listing: Listing, currency: string, group: Preferences[]): Listing['fit'] {
  if (group.length < 2 || !group.every((p) => p.optIn)) return 'off'
  const { beds, baths, furnished, commute, rooms, rent } = listing
  if (
    listing.currency !== currency ||
    beds === null ||
    baths === null ||
    furnished === null ||
    commute === null ||
    rooms.length !== group.length ||
    beds < rooms.length ||
    rooms.reduce((sum, cost) => sum + cents(cost), 0) !== cents(rent)
  ) {
    return 'incomplete'
  }
  const caps = group.map((p) => cents(p.cap)).sort(ascending)
  const costs = rooms.map(cents).sort(ascending)
  if (
    costs.some((cost, i) => cost > caps[i]) ||
    group.some(
      (p) =>
        beds < p.minBeds ||
        baths < p.minBaths ||
        (p.furnished && !furnished) ||
        (p.maxCommute !== null && commute > p.maxCommute),
    )
  )
    return 'review'
  return 'match'
}

export function demoSnapshot(board: Board, viewer?: Preferences): Board {
  const result = structuredClone(board)
  // Member zero is always the visitor. Simulate the other members opting in
  // only for the duration of the visitor's own explicit consent.
  const group =
    board.optedIn && viewer?.optIn
      ? [viewer, ...board.members.slice(1).map((_, i) => fictional[i % fictional.length])]
      : []
  for (const listing of result.listings) {
    listing.fit = fit(listing, board.household.currency, group)
  }
  return result
}
