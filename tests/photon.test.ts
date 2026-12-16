import assert from 'node:assert/strict'
import { before, test } from 'node:test'

// Keep this test independent of the site's build-time provider setting.
const photonOrigin = 'https://places.example'
let searchPhoton: typeof import('../lib/photon').searchPhoton
before(async () => {
  const previous = process.env.NEXT_PUBLIC_PHOTON_ORIGIN
  process.env.NEXT_PUBLIC_PHOTON_ORIGIN = photonOrigin
  try {
    searchPhoton = (await import('../lib/photon')).searchPhoton
  } finally {
    if (previous === undefined) delete process.env.NEXT_PUBLIC_PHOTON_ORIGIN
    else process.env.NEXT_PUBLIC_PHOTON_ORIGIN = previous
  }
})

const signal = new AbortController().signal
const collection = (...features: unknown[]) => ({ type: 'FeatureCollection', features })
const feature = (properties: unknown, coordinates: unknown = [-123.4, 22.5]) => ({
  type: 'Feature',
  properties,
  geometry: { type: 'Point', coordinates },
})

test('online search sends only the trimmed query and limit with no browser credentials', async (t) => {
  const request = t.mock.method(globalThis, 'fetch', async () => Response.json(collection()))
  const query = 'Crème & Co. #2?lang=fr'
  assert.deepEqual(await searchPhoton('  ' + query + '  ', signal), [])
  assert.equal(request.mock.callCount(), 1)
  const [target, init] = request.mock.calls[0].arguments
  const url = new URL(String(target))
  assert.equal(url.origin, photonOrigin)
  assert.equal(url.pathname, '/api/')
  assert.deepEqual([...url.searchParams], [
    ['q', query],
    ['limit', '8'],
  ])
  assert.equal(url.hash, '')
  assert.deepEqual(init, {
    method: 'GET',
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    signal,
  })
})

test('invalid and pre-cancelled searches make no requests', async (t) => {
  const request = t.mock.method(globalThis, 'fetch', async () => Response.json(collection()))
  for (const query of ['', '   ', ' a ', ' xy ', 'first\nsecond', 'a'.repeat(181)]) {
    await assert.rejects(searchPhoton(query, signal), /3 and 180/)
  }
  await assert.rejects(searchPhoton('Park', AbortSignal.abort()), { name: 'AbortError' })
  assert.equal(request.mock.callCount(), 0)
  for (const query of [' Elm ', 'a'.repeat(180)]) await searchPhoton(query, signal)
  assert.equal(request.mock.callCount(), 2)
})

test('results use returned addresses and longitude-first points, keeping distinct places', async (t) => {
  const venue = {
    name: '  West   Hall ',
    street: 'Canal Way',
    housenumber: '3B',
    locality: 'East End',
    city: 'Oakville',
    state: 'North',
    country: 'Testland',
  }
  const data = collection(
    feature(venue),
    feature({ ...venue, name: 'west hall' }),
    feature({ ...venue, name: '', locality: 'Oakville' }, [0, 0]),
    feature({ name: 'West Hall', city: 'Grove', region: 'East', country: 'Testland' }, [180, -90]),
    feature({ street: 'Canal Way', type: 'street' }),
    feature({ name: 'Canal Way', type: 'street', street: 'Canal Way', city: 'Oakville' }),
  )
  t.mock.method(globalThis, 'fetch', async () => Response.json(data))
  assert.deepEqual(await searchPhoton('99 Canal Way', signal), [
    {
      name: 'West Hall',
      address: '3B Canal Way, East End, Oakville, North, Testland',
      point: { lng: -123.4, lat: 22.5 },
    },
    { name: '3B Canal Way', address: 'Oakville, North, Testland', point: { lng: 0, lat: 0 } },
    { name: 'West Hall', address: 'Grove, East, Testland', point: { lng: 180, lat: -90 } },
    { name: 'Canal Way', address: 'Oakville', point: { lng: -123.4, lat: 22.5 } },
  ])
})

test('cancellation while the request is in flight ignores a late provider reply', async (t) => {
  const controller = new AbortController()
  t.mock.method(globalThis, 'fetch', async () => {
    controller.abort()
    return Response.json(collection(feature({ name: 'Park' })))
  })
  await assert.rejects(searchPhoton('Park', controller.signal), { name: 'AbortError' })
})

test('invalid geometry and malformed or failed responses never echo provider or query text', async (t) => {
  const hidden = 'sensitive search text'
  const name = { name: 'Green' }
  const invalid = collection(
    null,
    feature(name, [0, 91]),
    feature(name, [-181, 0]),
    feature(name, ['3', 4]),
    feature(name, [1]),
    { ...feature(name), geometry: { type: 'Polygon', coordinates: [0, 0] } },
    feature({ name: { text: hidden } }),
    feature({ street: hidden }),
  )
  const replies = [
    Response.json(null),
    Response.json({ features: [] }),
    Response.json(invalid),
    new Response(hidden, { status: 429 }),
    new Response(hidden),
  ]
  t.mock.method(globalThis, 'fetch', async () => {
    const response = replies.shift()
    if (!response) throw new Error(hidden)
    return response
  })
  const query = hidden + ' 123'
  const attempts = replies.length + 1
  for (let i = 0; i < attempts; i++) {
    await assert.rejects(searchPhoton(query, signal), {
      message: 'Online place search is unavailable. Please try again.',
    })
  }
})
