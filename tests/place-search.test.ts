import assert from 'node:assert/strict'
import { test } from 'node:test'
import { localPlaces } from '../lib/place-search'
import { placeSearchOrigin } from '../lib/photon-origin'

test('campus suggestions handle aliases, accents and multiple campuses', () => {
  const campuses = localPlaces(' UofT ')
  assert.equal(campuses.length, 3)
  assert.match(campuses[0].name, /St. George Campus/)
  assert.equal(new Set(campuses.map((place) => place.address)).size, 3)
  assert.deepEqual(localPlaces('Université McGill'), localPlaces('mcgill montreal'))
  assert.match(localPlaces('universite d’ottawa')[0].name, /University of Ottawa/)
  assert.match(localPlaces('ubc')[0].name, /Vancouver Campus/)
  assert.equal(localPlaces('University').length, 5)
})

test('local addresses accept abbreviated street names and keep house numbers exact', () => {
  assert.match(localPlaces("27 King's College Cir.")[0].name, /St. George Campus/)
  assert.match(localPlaces('100 Queen St W, Toronto')[0].name, /Toronto City Hall/)
  for (const partial of ['1', '10 Queen St', '127 Kings College', '???', 'Unlisted University']) {
    assert.deepEqual(localPlaces(partial), [])
  }
})

test('empty searches show nearby landmarks only with a local reference point', () => {
  assert.deepEqual(localPlaces(''), [])
  assert.deepEqual(localPlaces('', { lat: 0, lng: 0 }), [])
  const hall = localPlaces('Toronto City Hall')[0]
  const nearby = localPlaces(' ', hall.point)
  assert.equal(nearby.length, 3)
  assert.deepEqual(nearby[0], hall)
  assert.match(localPlaces('UBC', hall.point)[0].name, /Vancouver Campus/)
})

test('the online lookup and CSP share a single HTTPS origin or can be turned off', () => {
  assert.equal(placeSearchOrigin(), 'https://photon.komoot.io')
  assert.equal(placeSearchOrigin('off'), '')
  assert.equal(placeSearchOrigin('https://places.example:8443/'), 'https://places.example:8443')
  for (const value of [
    'http://places.example',
    'https://user@places.example',
    'https://places.example/token',
    'https://places.example?key=secret',
    'https://places.example#key',
    'https://*.example',
    'https://a;b.example',
  ]) {
    assert.throws(() => placeSearchOrigin(value))
  }
})
