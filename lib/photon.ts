import { photonOrigin } from './photon-origin'
import type { Point } from './types'
import { pointSchema } from './validation'

export type Place = { name: string; address: string; point: Point }

const limit = 8

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function label(value: unknown) {
  if (typeof value !== 'string' || value.length > 200 || /[\p{Cc}\p{Bidi_Control}]/u.test(value)) return ''
  return value.trim().replace(/\s+/gu, ' ')
}

function place(feature: unknown): Place | undefined {
  if (!object(feature) || feature.type !== 'Feature') return
  const { geometry, properties: p } = feature
  if (!object(geometry) || geometry.type !== 'Point' || !object(p)) return
  const coords = geometry.coordinates
  if (!Array.isArray(coords) || coords.length !== 2) return
  const point = pointSchema.safeParse({ lng: coords[0], lat: coords[1] })
  if (!point.success) return

  const street = label(p.street)
  const number = label(p.housenumber)
  const fullStreet = street && number ? number + ' ' + street : ''
  // Never infer a house number from the query or label a street as a house.
  const name = label(p.name) || fullStreet
  if (!name) return
  const parts = [
    fullStreet || street,
    label(p.locality) || label(p.district),
    label(p.city) || label(p.town) || label(p.village) || label(p.county),
    label(p.state) || label(p.region),
    label(p.country) || label(p.countrycode).toUpperCase(),
  ]
  const unique = new Set([name.toLowerCase()])
  const address = parts.filter((part) => {
    if (!part || unique.has(part.toLowerCase())) return false
    unique.add(part.toLowerCase())
    return true
  })
  return { name, address: address.join(', '), point: point.data }
}

function places(data: unknown): Place[] {
  if (!object(data) || data.type !== 'FeatureCollection' || !Array.isArray(data.features)) {
    throw new Error('Invalid collection')
  }
  const results = new Map<string, Place>()
  for (const feature of data.features.slice(0, limit)) {
    const item = place(feature)
    if (!item) continue
    const key = [item.point.lat, item.point.lng, item.name.toLowerCase()].join('/')
    if (!results.has(key)) results.set(key, item)
  }
  if (data.features.length && !results.size) throw new Error('Invalid places')
  return [...results.values()]
}

// Only called from the browser's explicit online search action. No inferred
// location, household context, referrer or credentials accompany the query.
export async function searchPhoton(query: string, signal: AbortSignal): Promise<Place[]> {
  const q = typeof query === 'string' ? query.trim() : ''
  if (q.length < 3 || q.length > 180 || /\p{Cc}/u.test(q)) {
    throw new Error('Enter a place or address between 3 and 180 characters.')
  }
  try {
    if (!photonOrigin) throw new Error('Search disabled')
    signal.throwIfAborted()
    const params = new URLSearchParams({ q, limit: String(limit) })
    const response = await fetch(photonOrigin + '/api/?' + params, {
      method: 'GET',
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      signal,
    })
    if (!response.ok) throw new Error('Search failed')
    const data: unknown = await response.json()
    signal.throwIfAborted()
    return places(data)
  } catch {
    if (signal.aborted) throw new DOMException('Search cancelled.', 'AbortError')
    throw new Error('Online place search is unavailable. Please try again.')
  }
}
