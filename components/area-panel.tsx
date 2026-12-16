import { useLayoutEffect, useRef } from 'react'
import { ChevronDown, List, MapPin, RotateCcw } from 'lucide-react'
import { AreaMap } from './area-map'
import { useCityCenter } from './city-center'
import { everywhere, midpoint, neighborhoods, type AreaFilter } from '../lib/geo'
import type { Board, Listing, Point } from '../lib/types'
import styles from './area-panel.module.css'

type Props = {
  board: Board
  items: Listing[]
  filter: AreaFilter
  setFilter: (filter: AreaFilter) => void
  close: () => void
  findPlace: () => void
  detail: (listing: Listing) => void
  highlight: string
  onHighlight: (id: string) => void
}
export function AreaPanel({
  board,
  items,
  filter,
  setFilter,
  close,
  findPlace,
  detail,
  highlight,
  onHighlight,
}: Props) {
  const { location, currency } = board.household
  const city = useCityCenter(location)
  const areas = neighborhoods(board.listings)
  const allPins = board.listings.flatMap((l) => (l.point ? [l.point] : []))
  const middle = midpoint(allPins)
  const { area, circle } = filter
  const selected = areas.find((option) => option.name === area)
  const anchor = circle?.center || (selected ? selected.center : city || middle)
  const view = anchor || middle || city
  const radius = useRef<HTMLInputElement>(null)
  const select = useRef<HTMLSelectElement>(null)
  const panel = useRef<HTMLElement>(null)
  const km = circle?.km ?? 0
  const place = circle?.source === 'place' ? circle.center : undefined
  const label = circle?.label || area || (city ? location : 'Listing center')
  const source = circle?.source || (area ? 'area' : city ? 'city' : 'pin')
  const opened = useRef(false)
  useLayoutEffect(() => {
    // Give the initial view focus, then refocus only after an explicit place choice.
    if (opened.current && !place) return
    opened.current = true
    if (place) radius.current?.focus({ preventScroll: true })
    else select.current?.focus({ preventScroll: true })
    // Bring both the controls and the map into view when opened from the toolbar.
    panel.current?.scrollIntoView({ block: 'nearest' })
  }, [place])

  function choose(key: string) {
    if (key === 'search') return findPlace()
    if (key === '') return setFilter(everywhere)
    if (key === 'city' && city) {
      setFilter({ area: '', circle: { center: city, km: km || 3, label: location, source: 'city' } })
      return
    }
    const option = areas.find((a) => 'area:' + a.name === key)
    if (!option) return
    if (km && option.center) {
      setFilter({
        area: option.name,
        circle: { center: option.center, km, label: option.name, source: 'area' },
      })
    } else setFilter({ area: option.name })
  }
  function pick(center: Point) {
    setFilter({ area: '', circle: { center, km: km || 3, label: 'Dropped pin', source: 'pin' } })
  }
  function changeRadius(value: number) {
    if (!value || !anchor) return setFilter({ area })
    setFilter({
      area,
      circle: circle ? { ...circle, km: value } : { center: anchor, km: value, label, source },
    })
  }

  return (
    <aside
      className={styles.panel}
      ref={panel}
      aria-label="Area and radius"
      id="area-panel"
      onKeyDown={(e) => {
        if (e.key === 'Escape') close()
      }}
    >
      <div className={styles.controls}>
        <label className={styles.where}>
          <MapPin size={19} aria-hidden />
          <span>
            <strong>Area</strong>
            <span>{circle?.label || area || 'All areas'}</span>
          </span>
          <ChevronDown size={16} aria-hidden />
          <select
            aria-label="Area"
            ref={select}
            onChange={(e) => choose(e.target.value)}
            value={area ? 'area:' + area : circle?.source || ''}
          >
            <option value="">All areas</option>
            <option value="search">Find an address or university…</option>
            {place && <option value="place">{label}</option>}
            {!!allPins.length && (city || circle?.source === 'city') && (
              <option value="city">{location} · city center</option>
            )}
            {circle?.source === 'pin' && <option value="pin">{label}</option>}
            <optgroup label="Neighborhoods">
              {areas.map(({ name }) => (
                <option key={name} value={'area:' + name}>
                  {name}
                </option>
              ))}
            </optgroup>
          </select>
        </label>
        <label className={styles.radius}>
          <span>
            Radius <strong>{km ? km + ' km' : area ? 'Area only' : 'Any'}</strong>
          </span>
          <input
            type="range"
            ref={radius}
            aria-label="Radius"
            min={place ? 0.5 : 0}
            max="20"
            step="0.5"
            value={km}
            aria-valuetext={km ? km + ' kilometers' : area ? 'Neighborhood only' : 'Any distance'}
            aria-describedby="radius-note"
            disabled={!anchor || (!allPins.length && !circle)}
            onChange={(e) => changeRadius(Number(e.target.value))}
          />
        </label>
        <button
          className={styles.reset}
          aria-label="Reset area and radius"
          title="Reset area and radius"
          aria-disabled={!circle && !area}
          onClick={() => setFilter(everywhere)}
        >
          <RotateCcw size={18} />
        </button>
      </div>
      {view && (!!allPins.length || circle) ? (
        <AreaMap
          center={view}
          pin={circle?.center}
          radius={km}
          listings={items}
          currency={currency}
          onPick={pick}
          openListing={detail}
          highlight={highlight}
          onHighlight={onHighlight}
        />
      ) : (
        <div className={styles.placeholder}>
          <MapPin size={30} />
          <strong>No pinned homes yet</strong>
          <p>Search for a place to set a radius. Add a pin when saving a listing to see it here.</p>
        </div>
      )}
      <div className={styles.summary}>
        <p id="radius-note">
          {place && circle?.address && <strong className={styles.placeAddress}>{circle.address}</strong>}
          {circle && !allPins.length
            ? 'No pinned homes yet. Add a pin when saving a listing to see it here.'
            : !allPins.length
              ? 'Area filters include homes without a pin.'
              : !anchor
                ? 'No pin in this area. Choose another area or drop a pin.'
                : circle
                  ? circle.source === 'area'
                    ? 'Centered on the area’s shared pins. Distances are straight-line estimates.'
                    : 'Straight-line distance from the selected center.'
                  : 'Choose an area or move the slider to search nearby.'}
        </p>
        <button className={styles.done} onClick={close}>
          <List size={16} aria-hidden />
          Show {items.length} {items.length === 1 ? 'listing' : 'listings'}
        </button>
      </div>
    </aside>
  )
}
