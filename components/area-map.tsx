import { useId, useLayoutEffect, useRef, useState } from 'react'
import { Crosshair, Layers, MapPin, Minus, Plus } from 'lucide-react'
import { clamp, kmPerWorld, mapLimit, offset, project, unproject } from '../lib/geo'
import { money } from '../lib/listings'
import type { Listing, Point } from '../lib/types'
import styles from './area-map.module.css'
import { MapStreets } from './map-streets'

type Props = {
  listings: Listing[]
  center: Point
  pin?: Point
  radius?: number
  compact?: boolean
  onPick: (point: Point) => void
  openListing?: (listing: Listing) => void
  highlight?: string
  onHighlight?: (id: string) => void
  currency?: string
}
const toronto = { lat: 43.66, lng: -79.39 }
const localWidth = 24 / kmPerWorld(toronto.lat)
const localHeight = (localWidth * 5) / 6
const labels: [string, number, number][] = [
  ['Toronto', 43.649, -79.382],
  ['Yorkville', 43.673, -79.39],
  ['High Park', 43.645, -79.464],
  ['The Beaches', 43.672, -79.295],
  ['Riverdale', 43.676, -79.352],
  ['Rosedale', 43.683, -79.378],
  ['Lake Ontario', 43.623, -79.344],
  ['Parkdale', 43.644, -79.439],
  ['The Junction', 43.666, -79.473],
  ['Forest Hill', 43.693, -79.416],
  ['East York', 43.695, -79.333],
  ['Midtown', 43.708, -79.399],
  ['Toronto Islands', 43.621, -79.382],
  ['Little Italy', 43.656, -79.417],
  ['Queen West', 43.647, -79.404],
  ['Cabbagetown', 43.665, -79.366],
  ['Danforth', 43.682, -79.322],
  ['Summerhill', 43.68, -79.391],
]

type Size = { width: number; height: number }
type Position = { x: number; y: number }
const span = (n: number) => Math.abs(n) * 2
function fitScale({ width, height }: Size, center: Point, listings: Listing[], radius?: number) {
  const minSpan = radius ? Math.max(8, 2 * radius) : 4
  let dx = minSpan / kmPerWorld(center.lat),
    dy = dx
  if (!radius) {
    for (const { point } of listings) {
      if (!point) continue
      const { x, y } = offset(center, point)
      dx = Math.max(dx, span(x))
      dy = Math.max(dy, span(y))
    }
  }
  return clamp(Math.min((width - (width < 365 ? 78 : 104)) / dx, (height - 100) / dy), 256, 2 ** 25)
}

function projectScreen(view: Point, scale: number, size: Size) {
  const world = project(view)
  return {
    locate(point: Point) {
      const delta = offset(view, point)
      return { x: size.width / 2 + delta.x * scale, y: size.height / 2 + delta.y * scale }
    },
    shift(dx: number, dy: number) {
      return unproject(world.x + dx / scale, world.y + dy / scale)
    },
  }
}

function rounded(p: Point) {
  return { lat: Number(p.lat.toFixed(6)), lng: Number(p.lng.toFixed(6)) }
}

type Rect = Position & Size
function overlaps(rect: Rect, others: Rect[]) {
  return others.some(
    (r) =>
      span(rect.x - r.x) < r.width + rect.width + 6 && span(rect.y - r.y) < r.height + rect.height + 6,
  )
}

// Keep the real anchor fixed. Stagger nearby price labels, including homes
// sharing the same pin. The listing cards remain available at every zoom.
function arrangePrices(
  listings: Listing[],
  locate: (point: Point) => Position,
  size: Size,
  currency?: string,
) {
  const occupied: Rect[] = [
    { x: size.width - 29, y: 76, width: 54, height: 150 },
    { x: 30, y: 30, width: 54, height: 54 },
    { x: size.width / 2, y: size.height - 15, width: size.width, height: 30 },
  ]
  const prices = []
  let crowded = false
  for (const listing of listings) {
    if (!listing.point) continue
    const { x, y } = locate(listing.point)
    if (x < 0 || x > size.width || y < 0 || y > size.height) continue
    const text =
      money(listing.rent, listing.currency) +
      (currency === listing.currency ? '' : ' ' + listing.currency)
    const width = Math.min(
      size.width - 16,
      size.width < 365 ? 19 + text.length * 7.3 : 26 + text.length * 7.8,
    )
    const left = clamp(x, width / 2 + 6, size.width - width / 2 - 6)
    const choices = [-23, 23, -62, 62, -101, 101].map((dy) => ({
      x: left,
      y: y + dy,
      width,
      height: 32,
    }))
    const box = choices.find((r) => r.y > 20 && r.y < size.height - 20 && !overlaps(r, occupied))
    if (!box) {
      crowded = true
      continue
    }
    occupied.push(box)
    prices.push({ listing, text, x, y, box })
  }
  return { prices, occupied, crowded }
}

export function AreaMap({
  listings,
  center,
  pin,
  radius,
  onPick,
  compact,
  openListing,
  highlight,
  onHighlight,
  currency,
}: Props) {
  const instructions = useId()
  const [layer, setLayer] = useState<'local' | 'confirm' | 'online' | 'failed'>('local')
  const layerButton = useRef<HTMLButtonElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const online = layer === 'online'
  useLayoutEffect(() => {
    if (layer === 'confirm') cancel.current?.focus()
  }, [layer])
  function setStreets(enabled: boolean) {
    setLayer(enabled ? 'online' : 'local')
    layerButton.current?.focus()
  }
  const el = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState<Size>({ width: 0, height: 0 })
  const [pan, setPan] = useState<Point>()
  const [zoom, setZoom] = useState(1)
  const [keyboard, setKeyboard] = useState(false)
  const drag = useRef<{ id: number; x: number; y: number; start: Point; moved: boolean } | null>(null)
  const { width, height } = size

  useLayoutEffect(() => {
    const target = el.current!
    const measure = () => setSize({ width: target.clientWidth, height: target.clientHeight })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(target)
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(() => {
    setPan(undefined)
    setZoom(1)
  }, [center.lat, center.lng, radius])

  const view = pan || center
  const base = fitScale(size, center, listings, radius)
  const scale = clamp(base * zoom, 256, 2 ** 25)
  const { locate, shift } = projectScreen(view, scale, size)
  const pxPerKm = scale / kmPerWorld(view.lat)
  const local = locate(toronto)
  const showLocal =
    !online &&
    Math.abs(local.x - width / 2) < width / 2 + (scale * localWidth) / 2 &&
    Math.abs(local.y - height / 2) < height / 2 + (scale * localHeight) / 2
  const centerPin = pin && locate(pin)
  const ring = radius && pin ? (radius * scale) / kmPerWorld(pin.lat) : 0
  const { prices, occupied, crowded } = arrangePrices(listings, locate, size, currency)
  const bar = [
    0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000,
  ]
    .filter((km) => km * pxPerKm <= 80)
    .at(-1)
  const polar = Math.abs(center.lat) > mapLimit
  const tip = compact ? 'Place listing pin' : 'Set search center'
  return (
    <div className={compact ? styles.compact : styles.frame}>
      <div
        className={styles.map}
        ref={el}
        role="group"
        aria-label={compact ? 'Listing pin map' : 'Listing map'}
      >
        <div
          role="button"
          tabIndex={0}
          className={styles.surface}
          aria-label={tip + ' on map'}
          aria-describedby={instructions}
          onKeyDown={(event) => {
            const key = event.key
            if (key === 'Enter' || key === ' ') {
              event.preventDefault()
              onPick(rounded(view))
              return
            }
            const step = event.shiftKey ? 80 : 20
            if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(key)) return
            event.preventDefault()
            setKeyboard(true)
            setPan(
              shift(
                key === 'ArrowLeft' ? -step : key === 'ArrowRight' ? step : 0,
                key === 'ArrowUp' ? -step : key === 'ArrowDown' ? step : 0,
              ),
            )
          }}
          onBlur={() => setKeyboard(false)}
          onClick={(event) => {
            // Screen readers can issue a click without a pointer event.
            if (event.detail === 0) onPick(rounded(view))
          }}
          onPointerDown={(event) => {
            if (!event.isPrimary || event.button !== 0) return
            setKeyboard(false)
            event.currentTarget.setPointerCapture(event.pointerId)
            drag.current = {
              id: event.pointerId,
              x: event.clientX,
              y: event.clientY,
              start: view,
              moved: false,
            }
          }}
          onPointerMove={(event) => {
            const start = drag.current
            if (start?.id !== event.pointerId) return
            const dx = start.x - event.clientX,
              dy = start.y - event.clientY
            if (!start.moved && Math.hypot(dx, dy) < 5) return
            start.moved = true
            setPan(projectScreen(start.start, scale, size).shift(dx, dy))
          }}
          onPointerUp={(event) => {
            const start = drag.current
            if (start?.id !== event.pointerId) return
            drag.current = null
            if (start.moved) return
            const rect = event.currentTarget.getBoundingClientRect()
            onPick(
              rounded(
                shift(event.clientX - rect.left - width / 2, event.clientY - rect.top - height / 2),
              ),
            )
          }}
          onLostPointerCapture={() => {
            drag.current = null
          }}
        >
          {online && (
            <MapStreets
              view={view}
              scale={scale}
              width={width}
              height={height}
              failed={() => setLayer('failed')}
            />
          )}
          {showLocal && (
            <div
              className={styles.local}
              style={{
                left: local.x,
                top: local.y,
                width: scale * localWidth,
                height: scale * localHeight,
              }}
            />
          )}
          {showLocal &&
            labels.map(([name, lat, lng], i) => {
              const { x, y } = locate({ lat, lng })
              const box = { x, y, width: name.length * (i === 0 ? 11 : 7), height: i === 0 ? 24 : 15 }
              if (
                pxPerKm < (i === 0 ? 13 : i < 13 ? 21 : 70) ||
                x < box.width / 2 ||
                x > width - box.width / 2 ||
                y < 10 ||
                y > height - 10 ||
                overlaps(box, occupied)
              )
                return null
              occupied.push(box)
              return (
                <span
                  key={name}
                  aria-hidden
                  className={i === 0 ? styles.city : styles.label}
                  style={{ left: x, top: y }}
                >
                  {name}
                </span>
              )
            })}
          {centerPin && (
            <div className={styles.origin} style={{ left: centerPin.x, top: centerPin.y }}>
              {!!ring && <div className={styles.ring} style={{ width: ring * 2, height: ring * 2 }} />}
              {compact && <MapPin size={30} fill="var(--dark)" color="white" aria-hidden />}
            </div>
          )}
          {keyboard && <Crosshair size={23} aria-hidden className={styles.crosshair} />}
        </div>
        {prices.map(({ listing, text, x, y, box }) => (
          <div
            key={listing.id}
            className={styles.marker}
            data-active={highlight === listing.id}
            style={{ left: x, top: y }}
          >
            <i
              style={{
                height: Math.hypot(box.y - y, box.x - x),
                transform: 'rotate(' + Math.atan2(x - box.x, box.y - y) + 'rad)',
              }}
            />
            <button
              type="button"
              className={styles.price}
              aria-label={'View ' + listing.title + ' at ' + text + ' per month'}
              aria-haspopup="dialog"
              style={{ left: box.x - x, top: box.y - y }}
              onFocus={() => onHighlight?.(listing.id)}
              onBlur={() => onHighlight?.('')}
              onMouseEnter={() => onHighlight?.(listing.id)}
              onMouseLeave={() => onHighlight?.('')}
              onClick={() => openListing?.(listing)}
            >
              {text}
            </button>
          </div>
        ))}
        <button
          ref={layerButton}
          type="button"
          className={styles.layer}
          aria-label={online ? 'Turn off online streets' : 'Online street map'}
          aria-pressed={online}
          title={online ? 'Turn off online streets' : 'Online street map'}
          onClick={() => (online || layer === 'confirm' ? setStreets(false) : setLayer('confirm'))}
        >
          <Layers size={18} aria-hidden />
          {!showLocal && !online && 'Streets'}
        </button>
        {layer === 'confirm' && (
          <div
            className={styles.prompt}
            role="group"
            aria-label="Online street map"
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.stopPropagation()
                e.preventDefault()
                setStreets(false)
              }
            }}
          >
            <p id={instructions + '-warning'}>
              OpenStreetMap will see your IP address and the map area you view. Pins and prices stay in
              the app.
            </p>
            <div>
              <button
                type="button"
                ref={cancel}
                aria-describedby={instructions + '-warning'}
                onClick={() => setStreets(false)}
              >
                Cancel
              </button>
              <button type="button" onClick={() => setStreets(true)}>
                Load streets
              </button>
            </div>
          </div>
        )}
        <div className={styles.zoom}>
          <button
            type="button"
            aria-label="Zoom in"
            disabled={scale >= 2 ** 25}
            onClick={() => setZoom((scale * 1.6) / base)}
          >
            <Plus size={18} />
          </button>
          <button
            type="button"
            aria-label="Zoom out"
            disabled={scale <= 256}
            onClick={() => setZoom(scale / 1.6 / base)}
          >
            <Minus size={18} />
          </button>
          <button
            type="button"
            aria-label="Recenter map"
            title="Recenter map"
            onClick={() => {
              setPan(undefined)
              setZoom(1)
            }}
          >
            <Crosshair size={18} />
          </button>
        </div>
        {bar && (
          <span aria-hidden className={styles.scale} style={{ width: bar * pxPerKm }}>
            {bar < 1 ? bar * 1000 + ' m' : bar + ' km'}
          </span>
        )}
        {online && (
          <a
            className={styles.credit}
            target="_blank"
            rel="noopener noreferrer"
            href="https://www.openstreetmap.org/copyright"
          >
            © OpenStreetMap contributors<span className="sr-only"> (new tab)</span>
          </a>
        )}
        {showLocal && (
          <a className={styles.credit} target="_blank" rel="noopener noreferrer" href="/toronto.txt">
            City of Toronto Open Data<span className="sr-only"> (new tab)</span>
          </a>
        )}
      </div>
      {layer === 'failed' && (
        <p role="alert" className={styles.instructions}>
          Streets unavailable. You can still use pins and distances.
        </p>
      )}
      {crowded && (
        <p role="status" className={styles.instructions}>
          Some pins overlap. Zoom in or use the list to see all homes.
        </p>
      )}
      <p className={styles.instructions} id={instructions}>
        {!online && !showLocal && 'Pins only. Choose Streets for map detail. '}
        {polar
          ? 'Map display stops at 85° latitude. Use coordinates for polar locations.'
          : compact
            ? 'Tap to place the pin. Drag to pan.'
            : 'Tap to set a center. Drag to pan.'}
        <span className="sr-only"> Use arrow keys to pan, then Enter to {tip.toLowerCase()}.</span>
      </p>
      <span className={keyboard ? styles.readout : 'sr-only'} role="status">
        {keyboard && view.lat.toFixed(5) + ', ' + view.lng.toFixed(5) + ' · Enter to set'}
      </span>
    </div>
  )
}
