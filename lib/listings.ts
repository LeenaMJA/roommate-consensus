import type { Listing } from './types'
export const fitLabels = {
  off: 'Shared facts only',
  incomplete: 'Missing information',
  review: 'Needs discussion',
  match: 'Group match',
}
export const money = (value: number, currency: string) =>
  new Intl.NumberFormat('en-US', {
    currency,
    style: 'currency',
    currencyDisplay: 'narrowSymbol',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(value)
export const emptyFilters = {
  minBeds: '',
  minBaths: '',
  maxRent: '',
  maxCommute: '',
  furnished: '',
  currency: '',
}
export type Filters = typeof emptyFilters
export function selectListings(
  all: Listing[],
  query: string,
  f: Filters,
  sort: string,
  favorites: boolean,
) {
  const search = query.trim().toLowerCase()
  const list = all.filter(
    (l) =>
      (!favorites || !!l.favorites.length) &&
      (!search || [l.title, l.area].some((v) => v.toLowerCase().includes(search))) &&
      (!f.currency || l.currency === f.currency) &&
      (!f.maxRent || l.rent <= Number(f.maxRent)) &&
      (!f.minBeds || (l.beds !== null && l.beds >= Number(f.minBeds))) &&
      (!f.minBaths || (l.baths !== null && l.baths >= Number(f.minBaths))) &&
      (!f.maxCommute || (l.commute !== null && l.commute <= Number(f.maxCommute))) &&
      (!f.furnished || String(l.furnished) === f.furnished),
  )
  if (sort === 'rent') list.sort((a, b) => a.currency.localeCompare(b.currency) || a.rent - b.rent)
  if (sort === 'commute') list.sort((a, b) => (a.commute ?? Infinity) - (b.commute ?? Infinity))
  if (sort === 'popular') list.sort((a, b) => b.favorites.length - a.favorites.length)
  return list
}
