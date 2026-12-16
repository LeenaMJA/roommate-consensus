import type { Listing, Point } from './types'

const rad = Math.PI / 180
const earthKm = 6371.0088

// Great-circle distance. Keep full precision for the radius boundary.
export function distanceKm(from: Point, to: Point) {
  const halfChord =
    Math.sin(((to.lat - from.lat) * rad) / 2) ** 2 +
    Math.cos(from.lat * rad) * Math.cos(to.lat * rad) * Math.sin(((to.lng - from.lng) * rad) / 2) ** 2
  return 2 * earthKm * Math.asin(Math.sqrt(Math.min(1, halfChord)))
}

export function distanceLabel(center: Point, point?: Point) {
  if (!point) return 'No pin'
  const distance = distanceKm(center, point)
  return distance > 0 && distance < 0.1 ? '<0.1 km' : distance.toFixed(1) + ' km'
}

export type Circle = {
  center: Point
  km: number
  label: string
  source: 'area' | 'pin' | 'city' | 'place'
  address?: string
  online?: boolean
}
export type AreaFilter = { area: string; circle?: Circle }
export const everywhere: AreaFilter = { area: '' }
export const areaKey = (name: string) => name.trim().toLowerCase()

export function inArea(listing: Listing, { area, circle }: AreaFilter) {
  // A radius expands across neighborhood boundaries. Unlocated listings can
  // still be found by exact neighborhood, but never qualify by proximity.
  if (circle) return !!listing.point && distanceKm(circle.center, listing.point) <= circle.km
  return !area || areaKey(listing.area) === areaKey(area)
}

export function midpoint(points: Point[]) {
  if (!points.length) return undefined
  if (points.length === 1) return points[0]
  const lat = points.reduce((sum, p) => sum + p.lat, 0) / points.length
  const sin = points.reduce((sum, p) => sum + Math.sin(p.lng * rad), 0)
  const cos = points.reduce((sum, p) => sum + Math.cos(p.lng * rad), 0)
  return { lat, lng: Math.atan2(sin, cos) / rad }
}

export function neighborhoods(listings: Listing[]) {
  const entries = new Map<string, { name: string; pins: Point[] }>()
  for (const listing of listings) {
    const key = areaKey(listing.area)
    if (!entries.has(key)) entries.set(key, { name: listing.area, pins: [] })
    if (listing.point) entries.get(key)!.pins.push(listing.point)
  }
  return Array.from(entries.values(), ({ name, pins }) => ({ name, center: midpoint(pins) })).sort(
    (a, b) => a.name.localeCompare(b.name),
  )
}

// Web Mercator coordinates in fractions of a world. Screen projection never
// determines radius membership. Clamp only the display at the polar limits.
export const mapLimit = 85.05112878
export const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max))
export const kmPerWorld = (lat: number) =>
  2 * Math.PI * earthKm * Math.cos(clamp(lat, -mapLimit, mapLimit) * rad)
export function project({ lat, lng }: Point) {
  return {
    x: (lng + 180) / 360,
    y: (1 - Math.asinh(Math.tan(clamp(lat, -mapLimit, mapLimit) * rad)) / Math.PI) / 2,
  }
}
export function unproject(x: number, y: number): Point {
  return {
    lat: Math.atan(Math.sinh(Math.PI * (1 - 2 * clamp(y, 0, 1)))) / rad,
    lng: (x - Math.floor(x)) * 360 - 180,
  }
}
export function offset(origin: Point, point: Point) {
  const a = project(origin)
  const b = project(point)
  const dx = b.x - a.x
  return { x: dx - Math.round(dx), y: b.y - a.y }
}
