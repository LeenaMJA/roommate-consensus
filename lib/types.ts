export type Household = {
  id: string
  name: string
  location: string
  currency: string
  role: 'owner' | 'member'
}
export type Member = { id: string; name: string; role: 'owner' | 'member' }
export type Invite = { id: string; expiresAt: string; revoked: boolean; used: boolean }
export type Point = { lat: number; lng: number }
export type ListingInput = {
  title: string
  url: string
  area: string
  point?: Point
  rent: number
  currency: string
  beds: number | null
  baths: number | null
  furnished: boolean | null
  commute: number | null
  rooms: number[]
}
export type Listing = ListingInput & {
  id: string
  authorId: string
  createdAt: string
  favorites: string[]
  comments: { id: string; authorId: string; body: string; createdAt: string }[]
  fit: 'off' | 'incomplete' | 'review' | 'match'
}
export type Board = {
  household: Household
  members: Member[]
  listings: Listing[]
  invites: Invite[]
  preferencesSaved: boolean
  optedIn: boolean
}
export type Session = { userId: string | null; households: Household[] }
export type Preferences = {
  cap: number
  furnished: boolean
  minBeds: number
  minBaths: number
  maxCommute: number | null
  optIn: boolean
}
export type Commands = {
  session: {}
  board: { householdId: string }
  create: { name: string; location: string; currency: string; displayName: string }
  join: { token: string; displayName: string }
  invite: { householdId: string }
  revoke: { householdId: string; inviteId: string }
  add: { householdId: string; listing: ListingInput }
  favorite: { householdId: string; listingId: string; favorite: boolean }
  comment: { householdId: string; listingId: string; body: string }
  preferences: { householdId: string; preferences: Preferences }
  clearPreferences: { householdId: string }
}
export type Action = keyof Commands
export type Result<A extends Action> = A extends 'session'
  ? Session
  : A extends 'board'
    ? Board
    : A extends 'create' | 'join'
      ? { householdId: string }
      : A extends 'invite'
        ? { token: string }
        : { ok: true }
