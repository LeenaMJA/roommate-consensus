// Approximate map starting positions only. See README for local data sources.
import places from './places.json'
import type { Point } from './types'
const catalog: Record<string, (number | string)[][]> = places
const aliases = new Map(
  Object.entries({
    uk: 'gb',
    england: 'gb',
    canada: 'ca',
    usa: 'us',
    'united states': 'us',
    'united kingdom': 'gb',
    on: 'ontario',
    bc: 'british columbia',
    qc: 'quebec',
    ab: 'alberta',
    ny: 'new york',
    'new york city': 'new york',
  }),
)

export function cityCenter(location: string): Point | undefined {
  const [city, ...qualifiers] = location
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(',')
    .map((part) => part.trim())
  const key = aliases.get(city) || city
  if (!Object.hasOwn(catalog, key)) return
  const options = catalog[key]
  const matches = qualifiers.length
    ? options.filter(([country, region]) =>
        qualifiers.some(
          (part) =>
            (aliases.get(part) || part) === country ||
            (aliases.get(part) || part) === region ||
            (part === 'ca' && region === 'california'),
        ),
      )
    : options
  if (matches.length !== 1) return
  const [, , lat, lng] = matches[0]
  return { lat: Number(lat), lng: Number(lng) }
}
