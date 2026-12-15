import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cityCenter } from '../lib/cities'
import {
  areaKey,
  distanceKm,
  distanceLabel,
  everywhere,
  inArea,
  midpoint,
  neighborhoods,
  offset,
  project,
  unproject,
} from '../lib/geo'
import { demoBoard } from '../lib/seed'
import { emptyFilters, selectListings } from '../lib/listings'

const origin = { lat: 0, lng: 0 }
const homes = demoBoard.listings

test('radius uses great-circle distance across hemispheres and the date line', () => {
  assert.equal(distanceKm(origin, origin), 0)
  assert.ok(Math.abs(distanceKm(origin, { lat: 0, lng: 1 }) - 111.195) < 0.001)
  assert.ok(Math.abs(distanceKm({ lat: 60, lng: 0 }, { lat: 60, lng: 1 }) - 55.597) < 0.001)
  assert.ok(Math.abs(distanceKm({ lat: 0, lng: 179.99 }, { lat: 0, lng: -179.99 }) - 2.224) < 0.001)
  assert.ok(Number.isFinite(distanceKm({ lat: 90, lng: 0 }, { lat: -90, lng: 180 })))
  assert.equal(distanceLabel(origin, { lat: 0, lng: 0.0001 }), '<0.1 km')
  assert.equal(distanceLabel(origin), 'No pin')
})

test('only an actual shared pin qualifies at the inclusive boundary, with full precision', () => {
  const [home] = homes
  const point = { lat: 0, lng: 0.01 }
  const km = distanceKm(origin, point)
  const circle = { center: origin, km, label: 'Pin', source: 'pin' as const }
  const filter = { area: '', circle }
  assert.equal(inArea({ ...home, point }, filter), true)
  assert.equal(inArea({ ...home, point }, { area: '', circle: { ...circle, km: km - 0.00001 } }), false)
  assert.equal(inArea({ ...home, point: undefined }, filter), false)
  assert.equal(inArea({ ...home, point: undefined }, { area: ' the annex ' }), true)
  assert.equal(inArea({ ...home, point: undefined }, everywhere), true)
  assert.equal(inArea(home, { area: 'Annex' }), false)
})

test('area names are grouped exactly and radius extends past the selected neighborhood', () => {
  const [first, second] = homes
  const area = 'the annex'
  const same = { ...second, area: ' THE Annex ' }
  const options = neighborhoods([first, same, { ...second, point: undefined }])
  assert.equal(options.length, 2)
  assert.deepEqual(
    options.find((option) => areaKey(option.name) === area)?.center,
    midpoint([first.point!, second.point!]),
  )
  assert.equal(options.find((option) => option.name === second.area)?.center, undefined)
  const filter = {
    area,
    circle: { center: first.point!, km: 3, label: first.area, source: 'area' as const },
  }
  assert.deepEqual(
    homes.filter((l) => inArea(l, filter)).map((l) => l.title),
    ['Linden House', 'Sage Studios', 'Parkview Terrace'],
  )
  assert.deepEqual(
    selectListings(homes, '', emptyFilters, 'newest', true).filter((l) => inArea(l, filter)),
    [first],
  )
  assert.deepEqual(
    selectListings(homes, '', { ...emptyFilters, maxRent: '3000' }, 'rent', false).filter((l) =>
      inArea(l, filter),
    ),
    [homes[4]],
  )
})

test('projection round trips and nearby longitudes wrap across the date line', () => {
  for (const point of [origin, { lat: -32.2, lng: 171.2 }, { lat: 80, lng: -101 }]) {
    const projected = project(point)
    assert.ok(distanceKm(point, unproject(projected.x, projected.y)) < 0.000001)
  }
  const a = { lat: 10, lng: 179.9 },
    b = { lat: 10, lng: -179.9 }
  assert.ok(Math.abs(offset(a, b).x - 0.2 / 360) < 1e-10)
  assert.equal(Math.abs(midpoint([a, b])!.lng), 180)
})

test('local city lookup resolves qualified places and avoids guessing ambiguous or unknown names', () => {
  assert.equal(cityCenter('London'), undefined)
  assert.ok(cityCenter('London, UK')!.lat > 50)
  assert.ok(cityCenter('London, ON')!.lat < 50)
  assert.deepEqual(cityCenter('Toronto, ON'), cityCenter('TORONTO'))
  assert.deepEqual(cityCenter('Montréal, Québec'), cityCenter('montreal'))
  assert.equal(cityCenter('Novel Cove'), undefined)
  assert.equal(cityCenter('__proto__'), undefined)
})
