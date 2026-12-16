import { campuses } from './campuses'
import { distanceKm } from './geo'
import type { Point } from './types'

const abbreviations = new Map(
  Object.entries({
    street: 'st',
    avenue: 'ave',
    road: 'rd',
    west: 'w',
    east: 'e',
    north: 'n',
    south: 's',
    circle: 'cir',
    drive: 'dr',
    boulevard: 'blvd',
    ontario: 'on',
    quebec: 'qc',
  }),
)

function normalize(name: string) {
  return name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((word) => abbreviations.get(word) || word)
    .join(' ')
}

// Match local public landmarks without transmitting even a partial query.
// Keep house numbers exact so "27" cannot be suggested for "127".
export function localPlaces(query: string, near?: Point) {
  const term = normalize(query)
  if (!term && query.trim()) return []
  const matches = []
  for (const place of campuses) {
    const distance = near ? distanceKm(near, place.point) : Infinity
    if (!term && distance > 40) continue
    const labels = [place.name, place.address, ...place.aliases].map(normalize)
    const number = term.match(/^\d+\b/)
    if (number && normalize(place.address).split(' ')[0] !== number[0]) continue
    const score = labels.includes(term)
      ? 0
      : labels.some((l) => l.startsWith(term))
        ? 1
        : labels.some((l) => l.includes(' ' + term))
          ? 2
          : -1
    if (score !== -1) matches.push({ place, score, distance })
  }
  return matches
    .sort((a, b) => a.score - b.score || a.distance - b.distance)
    .slice(0, term ? 5 : 3)
    .map((item) => item.place)
}
