import { useEffect, useState } from 'react'
import { clamp, project } from '../lib/geo'
import type { Point } from '../lib/types'

type Viewport = { view: Point; scale: number; width: number; height: number }

// Request only tiles intersecting the on-screen map, after a deliberate opt-in.
// Browser caching and the origin referrer follow the OSM tile usage policy.
function visibleTiles({ view, scale, width, height }: Viewport) {
  const world = project(view)
  const zoom = clamp(Math.floor(Math.log2(scale / 256)), 0, 16)
  const count = 2 ** zoom
  const size = scale / count
  const x0 = world.x * scale - width / 2
  const y0 = world.y * scale - height / 2
  const tiles = []
  for (let x = Math.floor(x0 / size); x < (x0 + width) / size; x++) {
    for (let y = Math.floor(y0 / size); y < (y0 + height) / size; y++) {
      if (y < 0 || y >= count) continue
      const col = ((x % count) + count) % count
      tiles.push({
        key: zoom + '-' + x + '-' + y,
        src: 'https://tile.openstreetmap.org/' + zoom + '/' + col + '/' + y + '.png',
        left: x * size - x0,
        top: y * size - y0,
        size: size + 0.5,
      })
    }
  }
  return tiles
}

export function MapStreets({ view, scale, width, height, failed }: Viewport & { failed: () => void }) {
  // Avoid requesting intermediate views during a drag or a slider adjustment.
  const key = [view.lat, view.lng, scale, width, height].join('/')
  const [ready, setReady] = useState('')
  useEffect(() => {
    const timer = window.setTimeout(() => setReady(key), 250)
    return () => window.clearTimeout(timer)
  }, [key])
  if (key !== ready) return null
  return visibleTiles({ view, scale, width, height }).map(({ key, src, left, top, size }) => (
    <img
      key={key}
      alt=""
      draggable={false}
      referrerPolicy="origin"
      src={src}
      onError={failed}
      style={{ position: 'absolute', left, top, width: size, height: size }}
    />
  ))
}
