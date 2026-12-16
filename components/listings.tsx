import { useState, useLayoutEffect, useRef } from 'react'
import {
  ArrowUpDown,
  Bath,
  BedDouble,
  BusFront,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Columns2,
  ExternalLink,
  Heart,
  HousePlus,
  LayoutGrid,
  List,
  Map as MapIcon,
  MapPin,
  MessageCircle,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import type { Board, Listing, Member } from '../lib/types'
import { emptyFilters, fitLabels, money, selectListings, type Filters } from '../lib/listings'
import { PlaceSearch, PlaceCredit } from './place-search'
import { AreaPanel } from './area-panel'
import { distanceKm, distanceLabel, everywhere, inArea, type AreaFilter, type Circle } from '../lib/geo'
import { Avatar, Modal, Photo } from './common'

export type Tab = 'Listings' | 'Favorites' | 'Choose' | 'Compare'
type ListingProps = {
  board: Board
  demo: boolean
  userId: string
  tab: Tab
  go: (t: Tab) => void
  add: () => void
  detail: (l: Listing, comments?: boolean) => void
  favorite: (l: Listing) => void
  selected: string[]
  select: (ids: string[]) => void
  focusAdded: boolean
  busy: boolean
}
const duration = (l: Listing) => (l.commute === null ? 'Unknown' : l.commute + ' min')
const furnished = (l: Listing) =>
  l.furnished === null ? 'Unknown' : l.furnished ? 'Furnished' : 'Unfurnished'
function roomPrices(l: Listing) {
  if (!l.rooms.length) return 'Unknown'
  const total = l.rooms.reduce((sum, cost) => sum + Math.round(cost * 100), 0)
  const prices = l.rooms.map((c) => money(c, l.currency)).join(' · ')
  return total < Math.round(l.rent * 100) ? prices + ' (partial)' : prices
}
const name = (members: Member[], id: string) => members.find((m) => m.id === id)?.name || 'Roommate'
function Byline({ listing: l, board: b }: { listing: Listing; board: Board }) {
  const index = b.members.findIndex((m) => m.id === l.authorId)
  return index >= 0 ? (
    <span className="byline">
      <Avatar member={b.members[index]} index={index} />
      <span className="sr-only">Added by </span>
      {b.members[index].name.split(' ')[0]}
    </span>
  ) : null
}
function FilterPanel({
  filters,
  currencies,
  apply,
  close,
}: {
  filters: Filters
  currencies: string[]
  apply: (f: Filters) => void
  close: () => void
}) {
  const [limit, setLimit] = useState(filters.maxRent)
  return (
    <Modal title="Filter listings" close={close} busy={false} error="">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const next = Object.fromEntries(new FormData(e.currentTarget)) as Filters
          if (next.maxRent && currencies.length === 1) next.currency = currencies[0]
          apply(next)
        }}
      >
        <div className="pair">
          <label>
            Max monthly rent
            <input
              data-autofocus
              name="maxRent"
              type="number"
              min=".01"
              step=".01"
              placeholder="Any"
              value={limit}
              onChange={(e) => setLimit(e.target.value)}
            />
          </label>
          <label>
            Currency
            <select
              name="currency"
              defaultValue={filters.currency}
              required={!!limit && currencies.length > 1}
              aria-describedby={limit && currencies.length > 1 ? 'currency-tip' : undefined}
            >
              <option value="">Any currency</option>
              {currencies.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label>
            Min beds
            <input
              name="minBeds"
              defaultValue={filters.minBeds}
              type="number"
              min="0"
              max="30"
              placeholder="Any"
            />
          </label>
          <label>
            Min baths
            <input
              name="minBaths"
              defaultValue={filters.minBaths}
              type="number"
              min="0"
              max="30"
              step=".5"
              placeholder="Any"
            />
          </label>
          <label>
            Max commute (min)
            <input
              name="maxCommute"
              type="number"
              min="0"
              max="1440"
              defaultValue={filters.maxCommute}
              placeholder="Any"
            />
          </label>
          <label>
            Furnishing
            <select name="furnished" defaultValue={filters.furnished}>
              <option value="">Any</option>
              <option value="true">Furnished</option>
              <option value="false">Unfurnished</option>
            </select>
          </label>
        </div>
        {limit && currencies.length > 1 && (
          <p id="currency-tip">Choose a currency for your rent limit. Prices aren’t converted.</p>
        )}
        <p>Homes missing a detail you filter by will be hidden.</p>
        <div className="split">
          <button className="link" type="button" onClick={() => apply(emptyFilters)}>
            Reset filters
          </button>
          <button className="primary">Apply filters</button>
        </div>
      </form>
    </Modal>
  )
}
const sorting = {
  newest: 'Newest first',
  rent: 'Lowest rent',
  commute: 'Shortest commute',
  popular: 'Most liked',
  distance: 'Nearest first',
}
const layouts = [
  ['grid', LayoutGrid],
  ['list', List],
] as const

function appliedFilters(filters: Filters) {
  const { minBeds, minBaths, maxRent, maxCommute, currency, furnished } = filters
  const names: Record<keyof Filters, string> = {
    minBeds: minBeds + '+ beds',
    minBaths: minBaths + '+ baths',
    maxRent: 'Up to ' + maxRent + ' ' + currency,
    currency,
    maxCommute: 'Up to ' + maxCommute + ' min',
    furnished: furnished === 'true' ? 'Furnished' : 'Unfurnished',
  }
  return (Object.keys(names) as (keyof Filters)[])
    .filter((key) => filters[key] && !(key === 'currency' && maxRent))
    .map((key) => ({ key, label: names[key] }))
}

export function Listings(props: ListingProps) {
  const { board, demo, userId, tab, go, add, detail, favorite, selected, select, busy, focusAdded } =
    props
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState<Filters>(emptyFilters)
  const [sort, setSort] = useState<keyof typeof sorting>('newest')
  const [layout, setLayout] = useState('grid')
  const [filtering, setFiltering] = useState(false)
  const [mapOpen, setMapOpen] = useState(false)
  const [areaFilter, setAreaFilter] = useState<AreaFilter>(everywhere)
  const [highlight, setHighlight] = useState('')
  const placeBox = useRef<HTMLInputElement>(null)
  const mapButton = useRef<HTMLButtonElement>(null)
  const { circle, area } = areaFilter
  const areaLabel = circle ? circle.km + ' km from ' + circle.label : area
  const currentSort = sort === 'distance' && !circle ? 'newest' : sort
  const candidates = selectListings(board.listings, search, filters, currentSort, tab === 'Favorites')
  const items = candidates.filter((l) => inArea(l, areaFilter))
  if (currentSort === 'distance' && circle) {
    // Radius filtering has already removed homes without a pin.
    items.sort((a, b) => distanceKm(circle.center, a.point!) - distanceKm(circle.center, b.point!))
  }
  const unpinned = (circle ? candidates : items).filter((l) => !l.point).length
  function changeArea(next: AreaFilter) {
    if (!next.circle && sort === 'distance') setSort('newest')
    setAreaFilter(next)
  }
  function closeMap() {
    setMapOpen(false)
    setHighlight('')
    mapButton.current?.focus()
  }
  const currencies = Array.from(new Set(board.listings.map((l) => l.currency)))
  const active = appliedFilters(filters)
  const filteringResults = !!(active.length || search.trim() || areaLabel)
  const picks = selected
    .map((id) => board.listings.find((l) => l.id === id))
    .filter((l): l is Listing => !!l)
  const heading = useRef<HTMLHeadingElement>(null)
  const searchBox = useRef<HTMLInputElement>(null)
  const cards = useRef<HTMLDivElement>(null)
  const tray = useRef<HTMLDivElement>(null)
  const priorTab = useRef<Tab | null>(null)
  const changedFavorite = useRef<number | null>(null)
  const maxed = picks.length === 3
  const count = items.length + ' ' + (items.length === 1 ? 'listing' : 'listings')
  const emptyBoard = !board.listings.length
  const emptyFavorites = tab === 'Favorites' && !board.listings.some((l) => l.favorites.length)
  const compareIntro = tab === 'Choose' && !emptyBoard
  const instruction =
    picks.length === 3
      ? 'Three selected. Remove a home to choose another.'
      : picks.length === 2
        ? 'Ready to compare. You can add one more home.'
        : picks.length === 1
          ? 'Select one more home to compare.'
          : 'Choose two or three homes to compare side by side.'

  useLayoutEffect(() => {
    // A tab switch replaces the old controls. Give the next view a useful start.
    if (tab !== 'Compare' && priorTab.current !== null) {
      if (tab === 'Listings') searchBox.current?.focus()
      else heading.current?.focus()
    } else if (focusAdded && priorTab.current === null) {
      cards.current?.querySelector<HTMLElement>('h3 button')?.focus()
    }
    priorTab.current = tab
  }, [tab, focusAdded])

  useLayoutEffect(() => {
    if (busy || changedFavorite.current === null) return
    const index = changedFavorite.current
    changedFavorite.current = null
    // Removing a solo vote may remove its card, or sorting may move it.
    if (document.activeElement !== document.body) return
    const hearts = cards.current?.querySelectorAll<HTMLButtonElement>('.heart')
    if (hearts?.length) hearts[Math.min(index, hearts.length - 1)].focus()
    else heading.current?.focus()
  }, [busy])

  function clear() {
    changeArea(everywhere)
    setFilters(emptyFilters)
    setSearch('')
    searchBox.current?.focus()
  }
  function removePick(index: number) {
    select(selected.filter((_, i) => i !== index))
    if (picks.length === 1) searchBox.current?.focus()
    else {
      const controls = tray.current?.querySelectorAll<HTMLButtonElement>('.pick')
      const neighbor = index + 1 < picks.length ? index + 1 : index - 1
      controls?.[neighbor]?.focus()
    }
  }
  useLayoutEffect(() => {
    // A newly shown tray can cover a checkbox that was already in focus.
    const focused = document.activeElement
    const top = tray.current?.getBoundingClientRect().top
    if (
      focused &&
      cards.current?.contains(focused) &&
      top !== undefined &&
      focused.getBoundingClientRect().bottom + 8 > top
    ) {
      focused.scrollIntoView({ block: 'center' })
    }
  }, [picks.length])
  const remove = (id: string) => selected.filter((other) => other !== id)
  if (tab === 'Compare' && picks.length >= 2)
    return <Comparison {...props} circle={circle} picks={picks} />
  return (
    <section aria-label={tab === 'Choose' ? 'Choose listings' : tab}>
      {tab === 'Listings' ? (
        <h2 className="sr-only">Listings</h2>
      ) : (
        <div className="section-intro">
          <h2 ref={heading} tabIndex={-1}>
            {tab === 'Choose' ? 'Choose listings' : 'Shared favorites'}
          </h2>
          {compareIntro && (
            <p>{board.listings.length === 1 ? 'Add a second listing to compare homes.' : instruction}</p>
          )}
          {tab === 'Favorites' && !emptyFavorites && (
            <p>Homes anyone in {board.household.name} has liked.</p>
          )}
        </div>
      )}
      <div className="toolbar" role="group" aria-label="Listing tools">
        <div className="place-field">
          <PlaceSearch
            inputRef={placeBox}
            near={board.listings.find((l) => l.point)?.point}
            selected={circle?.source === 'place' ? circle.label : undefined}
            clear={() => changeArea(everywhere)}
            choose={(place, online) => {
              changeArea({
                area: '',
                circle: {
                  center: { ...place.point },
                  km: circle?.km ?? 3,
                  label: place.name,
                  source: 'place',
                  address: place.address,
                  online,
                },
              })
              setMapOpen(true)
            }}
          />
        </div>
        <div className="searchbox">
          <Search size={19} />
          <span className="sr-only" id="search-tip">
            Search by listing name or neighborhood.
          </span>
          <input
            type="search"
            ref={searchBox}
            aria-label="Search listings"
            placeholder="Search listings"
            aria-describedby="search-tip"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <button
          ref={mapButton}
          className={'control map-toggle' + (mapOpen || areaLabel ? ' chosen' : '')}
          aria-expanded={mapOpen}
          aria-controls={mapOpen ? 'area-panel' : undefined}
          aria-label="Map and radius"
          onClick={() => (mapOpen ? closeMap() : setMapOpen(true))}
        >
          <MapIcon size={18} aria-hidden />
          <span>
            Map<span className="map-suffix"> &amp; radius</span>
          </span>
        </button>
        <button
          className={'control filter' + (active.length ? ' chosen' : '')}
          aria-haspopup="dialog"
          onClick={() => setFiltering(true)}
        >
          <SlidersHorizontal />
          <span className="filters-label">Filters</span>
          {!!active.length && <span className="count">{active.length}</span>}
        </button>
        <div className="stretch" />
        <div className="control sort">
          <ArrowUpDown />
          <span className="sort-label">{sorting[currentSort]}</span>
          <span className="compact-sort">
            {
              { newest: 'Newest', rent: 'Rent', commute: 'Time', popular: 'Likes', distance: 'Nearest' }[
                currentSort
              ]
            }
          </span>
          <ChevronDown size={15} />
          <select
            aria-label="Sort listings"
            value={currentSort}
            onChange={(e) => setSort(e.target.value as keyof typeof sorting)}
          >
            {Object.entries(sorting)
              .filter(([key]) => key !== 'distance' || !!circle)
              .map(([key, value]) => (
                <option key={key} value={key}>
                  {value}
                </option>
              ))}
          </select>
        </div>
        <div className="view-switch" role="group" aria-label="Listing layout">
          {layouts.map(([id, Icon]) => (
            <button
              key={id}
              onClick={() => {
                setLayout(id)
                if (mapOpen) {
                  setMapOpen(false)
                  setHighlight('')
                }
              }}
              aria-pressed={!mapOpen && id === layout}
              aria-label={id + ' view'}
            >
              <Icon size={18} />
            </button>
          ))}
        </div>
        <button className="primary add" aria-haspopup="dialog" onClick={add}>
          <Plus size={20} />
          Add listing
        </button>
      </div>
      {filtering && (
        <FilterPanel
          currencies={currencies}
          filters={filters}
          apply={(f) => {
            setFilters(f)
            setFiltering(false)
          }}
          close={() => setFiltering(false)}
        />
      )}
      <div className={filteringResults ? 'results' : 'sr-only'}>
        <span role="status" aria-atomic="true">
          {count}
          {filteringResults ? ' found' : ''}
        </span>
        {areaLabel && (
          <button
            className="filter-chip area-chip"
            aria-label={'Remove filter ' + areaLabel}
            onClick={() => {
              changeArea(everywhere)
              mapButton.current?.focus()
            }}
          >
            <MapPin size={14} />
            {areaLabel}
            <X size={14} />
          </button>
        )}
        {circle?.online && <PlaceCredit />}
        {active.map(({ key, label }) => (
          <button
            className="filter-chip"
            key={key}
            aria-label={'Remove filter ' + label}
            onClick={() => {
              setFilters({ ...filters, [key]: '', ...(key === 'maxRent' ? { currency: '' } : {}) })
              searchBox.current?.focus()
            }}
          >
            {label}
            <X size={14} />
          </button>
        ))}
        {filteringResults && (
          <button className="link" onClick={clear}>
            Clear all
            <X size={15} />
          </button>
        )}
      </div>
      {sort === 'rent' && currencies.length > 1 && (
        <p className="currency-note">Sorted by currency first. Prices aren’t converted.</p>
      )}
      <div className="sr-only" role="status" aria-atomic="true" id="selection-status">
        {picks.length
          ? picks.map((l) => l.title).join(', ') + '. ' + instruction
          : 'No listings selected for comparison.'}
      </div>
      {(circle || mapOpen) && unpinned > 0 && (
        <p className="currency-note" role="status">
          {unpinned} {unpinned === 1 ? 'listing has' : 'listings have'} no pin.
          {circle ? ' Hidden from radius results.' : ' Only pinned homes appear on the map.'}
        </p>
      )}
      <div className={mapOpen ? 'map-layout' : undefined}>
        {mapOpen && (
          <AreaPanel
            board={board}
            items={items}
            filter={areaFilter}
            setFilter={changeArea}
            close={closeMap}
            findPlace={() => placeBox.current?.focus()}
            detail={detail}
            highlight={highlight}
            onHighlight={setHighlight}
          />
        )}
        <div className="listing-results">
          <div ref={cards} className={'listings ' + (mapOpen ? 'list' : layout)}>
            {items.map((l, index) => {
              const liked = l.favorites.includes(userId)
              const checked = selected.includes(l.id)
              const limited = !checked && maxed
              return (
                <article
                  key={l.id}
                  className={'card' + (checked ? ' selected' : '')}
                  aria-labelledby={'listing-' + l.id}
                  data-highlight={mapOpen && highlight === l.id}
                  onMouseEnter={() => {
                    if (mapOpen) setHighlight(l.id)
                  }}
                  onMouseLeave={() => {
                    if (mapOpen) setHighlight('')
                  }}
                  onFocus={() => {
                    if (mapOpen) setHighlight(l.id)
                  }}
                  onBlur={() => {
                    if (mapOpen) setHighlight('')
                  }}
                >
                  <div className="image-box">
                    <div className="photo" aria-hidden="true">
                      <Photo listing={l} demo={demo} />
                    </div>
                    <button
                      className="heart"
                      aria-label={'Favorite ' + l.title}
                      aria-pressed={liked}
                      aria-disabled={busy}
                      onClick={() => {
                        if (busy) return
                        changedFavorite.current = index
                        favorite(l)
                      }}
                    >
                      <Heart size={20} fill={liked ? 'currentColor' : 'none'} />
                    </button>
                  </div>
                  <div className="card-info">
                    <div className="split card-top">
                      <h3 id={'listing-' + l.id}>
                        <button aria-haspopup="dialog" onClick={() => detail(l)}>
                          {l.title}
                        </button>
                      </h3>
                      <div className="price">
                        <strong>{money(l.rent, l.currency)}</strong>
                        <span>
                          {l.currency !== board.household.currency || currencies.length > 1
                            ? ' ' + l.currency
                            : ''}
                          /mo
                        </span>
                      </div>
                    </div>
                    <div className="address">
                      <MapPin size={15} />
                      <span>
                        {l.area}
                        {circle
                          ? ' · ' + distanceLabel(circle.center, l.point)
                          : mapOpen && !l.point
                            ? ' · No pin'
                            : ''}
                      </span>
                    </div>
                    <div className="stats">
                      <span>
                        <BedDouble />
                        {l.beds === null ? 'Beds unknown' : l.beds + (l.beds === 1 ? ' bed' : ' beds')}
                      </span>
                      <span>
                        <Bath />
                        {l.baths === null
                          ? 'Baths unknown'
                          : l.baths + (l.baths === 1 ? ' bath' : ' baths')}
                      </span>
                      <span title="Submitted commute estimate">
                        <BusFront />
                        {l.commute === null ? (
                          'Commute unknown'
                        ) : (
                          <>
                            <i className="sr-only">Estimated commute </i>
                            {duration(l)}
                          </>
                        )}
                      </span>
                    </div>
                    {l.fit !== 'off' && <span className={'fit ' + l.fit}>{fitLabels[l.fit]}</span>}
                    <div className="card-bottom split">
                      <label
                        className="tick"
                        title={limited ? 'Remove a selected listing to choose another' : undefined}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={limited}
                          aria-label={'Compare ' + l.title}
                          aria-describedby={limited ? 'selection-status' : undefined}
                          onChange={() => select(checked ? remove(l.id) : [...selected, l.id])}
                        />
                        Compare
                      </label>
                      {checked && picks.length >= 2 && (
                        <button className="skip-link card-skip" onClick={() => go('Compare')}>
                          Open comparison
                        </button>
                      )}
                      <div className="row">
                        <Byline listing={l} board={board} />
                        <button
                          aria-haspopup="dialog"
                          aria-label={'Comments on ' + l.title}
                          aria-describedby={'comments-' + l.id}
                          className="comment-count"
                          onClick={() => detail(l, true)}
                        >
                          <MessageCircle size={17} />
                          <span id={'comments-' + l.id}>
                            {l.comments.length}
                            <span className="sr-only">
                              {l.comments.length === 1 ? ' comment' : ' comments'}
                            </span>
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
          {!items.length && (
            <div className="empty">
              {emptyFavorites && !emptyBoard ? <Heart /> : filteringResults ? <Search /> : <HousePlus />}
              <h2>
                {emptyBoard
                  ? 'Add your first listing'
                  : emptyFavorites
                    ? 'No favorites yet'
                    : 'No matching listings'}
              </h2>
              <p>
                {emptyBoard
                  ? 'Paste a link and fill in what you know. Add two homes to start comparing.'
                  : emptyFavorites
                    ? 'Use the heart on any listing to save it for your household.'
                    : circle
                      ? 'Widen the radius or move the center to see more homes.'
                      : 'Try another name or neighborhood, or clear your search and filters.'}
                {filteringResults && !!picks.length && ' Your selections are still available.'}
              </p>
              <button
                className="control"
                onClick={
                  emptyBoard
                    ? add
                    : emptyFavorites
                      ? () => {
                          clear()
                          go('Listings')
                        }
                      : clear
                }
              >
                {emptyBoard
                  ? 'Add a listing'
                  : emptyFavorites
                    ? 'See listings'
                    : 'Reset search and filters'}
              </button>
            </div>
          )}
        </div>
      </div>
      {!!picks.length && (
        <div className="compare-tray" ref={tray} role="region" aria-label="Selected listings">
          <span className="pick-count">
            {maxed ? '3 of 3 selected' : picks.length + ' selected'}
            {maxed && <small>Remove one to swap</small>}
          </span>
          <div className="picks">
            {picks.map((l, i) => (
              <button
                key={l.id}
                className="pick"
                title={l.title}
                aria-label={'Remove ' + l.title + ' from comparison'}
                onClick={() => removePick(i)}
              >
                <span>{l.title}</span>
                <X size={15} />
              </button>
            ))}
          </div>
          {picks.length >= 2 ? (
            <button className="compare-go" onClick={() => go('Compare')}>
              <Columns2 size={17} />
              Compare now
            </button>
          ) : (
            <span className="pick-hint">
              {board.listings.length === 1 ? 'Add one more' : 'Select one more'}
            </span>
          )}
          <button
            className="icon-only"
            aria-label="Clear comparison"
            onClick={() => {
              select([])
              searchBox.current?.focus()
            }}
          >
            <X size={19} />
          </button>
        </div>
      )}
    </section>
  )
}

function facts(l: Listing) {
  return {
    'Monthly rent': money(l.rent, l.currency) + ' ' + l.currency,
    'Room costs': roomPrices(l),
    Beds: l.beds ?? 'Unknown',
    Baths: l.baths ?? 'Unknown',
    Furnishing: furnished(l),
    'Commute estimate': duration(l),
    'Group fit': fitLabels[l.fit],
  }
}

function Comparison({
  picks,
  board,
  select,
  demo,
  go,
  detail,
  circle,
}: ListingProps & { picks: Listing[]; circle?: Circle }) {
  const heading = useRef<HTMLHeadingElement>(null)
  const region = useRef<HTMLDivElement>(null)
  const [overflow, setOverflow] = useState(false)
  const [last, setLast] = useState(false)
  const [removed, setRemoved] = useState('')
  const nextFocus = useRef<number | null>(null)
  useLayoutEffect(() => {
    heading.current?.focus()
    window.scrollTo({ top: 0 })
  }, [])
  useLayoutEffect(() => {
    const el = region.current!
    // Native snapping handles swipes. Some viewport changes also reposition
    // the scroll area between columns. Restore the last complete pair at rest.
    let settle: number | undefined
    let atEnd = false
    function syncColumns() {
      window.clearTimeout(settle)
      const max = el.scrollWidth - el.clientWidth
      if (max < 2) return
      if (el.scrollLeft <= 1 || el.scrollLeft >= max - 1) {
        atEnd = el.scrollLeft >= max - 1
        setLast(atEnd)
      } else {
        settle = window.setTimeout(() => {
          el.scrollLeft = atEnd ? el.scrollWidth : 0
        }, 180)
      }
    }
    const measure = () => {
      setOverflow(el.scrollWidth > el.clientWidth + 1)
      el.scrollLeft = atEnd ? el.scrollWidth : 0
    }
    el.addEventListener('scroll', syncColumns)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    if (nextFocus.current !== null) {
      el.querySelectorAll<HTMLButtonElement>('thead .heart')[nextFocus.current]?.focus()
      nextFocus.current = null
    }
    return () => {
      observer.disconnect()
      window.clearTimeout(settle)
      el.removeEventListener('scroll', syncColumns)
    }
  }, [picks.length])

  function showEnd(end: boolean) {
    const el = region.current!
    el.scrollLeft = end ? el.scrollWidth : 0
  }
  const label = 'Compare ' + picks.length + ' listings'
  const rows = picks.map((l) => facts(l))
  return (
    <section aria-label="Comparison">
      <div className="split section-intro comparison-title">
        <h2 tabIndex={-1} ref={heading}>
          Compare listings
        </h2>
        <button className="control" onClick={() => go('Choose')}>
          Change selection
        </button>
      </div>
      <div className="sr-only" role="status">
        {removed && removed + ' removed. ' + picks.length + ' listings left.'}
      </div>
      {overflow && (
        <div className="compare-pager" role="group" aria-label="Visible columns">
          <button aria-label="Previous listing" aria-disabled={!last} onClick={() => showEnd(false)}>
            <ChevronLeft />
          </button>
          <span role="status">Showing {last ? '2–3' : '1–2'} of 3</span>
          <button aria-label="Next listing" aria-disabled={last} onClick={() => showEnd(true)}>
            <ChevronRight />
          </button>
          <span id="scroll-tip" className="sr-only">
            Scroll horizontally, or use the left and right arrow keys in the table.
          </span>
        </div>
      )}
      <div
        ref={region}
        tabIndex={overflow ? 0 : undefined}
        role="region"
        aria-label="Listing comparison"
        aria-describedby={overflow ? 'scroll-tip' : undefined}
        className={'table-scroll picks-' + picks.length}
        onKeyDown={(e) => {
          if (!overflow || !['ArrowLeft', 'ArrowRight'].includes(e.key) || e.target !== e.currentTarget)
            return
          e.preventDefault()
          showEnd(e.key === 'ArrowRight')
        }}
      >
        <table>
          <caption className="sr-only">{label}</caption>
          <thead>
            <tr>
              <th scope="col">Listing</th>
              {picks.map((l, i) => (
                <th
                  scope="col"
                  key={l.id}
                  aria-label={l.title + ', ' + l.area}
                  onFocus={() => {
                    if (overflow && i !== 1) showEnd(i === 2)
                  }}
                >
                  <div className="compare-photo">
                    <Photo listing={l} demo={demo} />
                    <button
                      className="heart"
                      aria-label={'Remove ' + l.title}
                      onClick={() => {
                        nextFocus.current = Math.min(i, picks.length - 2)
                        setRemoved(l.title)
                        select(picks.filter((other) => other.id !== l.id).map((other) => other.id))
                      }}
                    >
                      <X size={18} />
                    </button>
                  </div>
                  <button className="link" aria-haspopup="dialog" onClick={() => detail(l)}>
                    {l.title}
                  </button>
                  <small>{l.area}</small>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {circle && (
              <tr>
                <th scope="row">Distance</th>
                {picks.map((l) => (
                  <td key={l.id}>{distanceLabel(circle.center, l.point)}</td>
                ))}
              </tr>
            )}
            {(Object.keys(rows[0]) as (keyof ReturnType<typeof facts>)[]).map((key) => (
              <tr key={key}>
                <th scope="row">{key}</th>
                {picks.map((l, i) => (
                  <td key={l.id}>
                    {key === 'Group fit' && l.fit !== 'off' ? (
                      <span className={'fit ' + l.fit}>{rows[i][key]}</span>
                    ) : (
                      rows[i][key]
                    )}
                  </td>
                ))}
              </tr>
            ))}
            <tr>
              <th scope="row">Liked by</th>
              {picks.map((l) => (
                <td key={l.id}>
                  {l.favorites.map((id) => name(board.members, id)).join(', ') || 'No likes yet'}
                </td>
              ))}
            </tr>
            <tr>
              <th scope="row">Discussion</th>
              {picks.map((l, i) => (
                <td key={l.id}>
                  <button
                    className="link"
                    aria-haspopup="dialog"
                    onFocus={() => {
                      if (overflow && i !== 1) showEnd(i === 2)
                    }}
                    onClick={() => detail(l, true)}
                  >
                    <MessageCircle size={16} />
                    {l.comments.length} {l.comments.length === 1 ? 'comment' : 'comments'}
                    <span className="sr-only"> on {l.title}</span>
                  </button>
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <p className="caption">
        {circle && 'Straight-line distances from ' + circle.label + ' use shared listing pins. '}
        Commutes are estimates from the person who added each home. Prices stay in their original
        currency. Group fit requires everyone’s consent and complete information.{' '}
        {circle?.online && <PlaceCredit />}
      </p>
    </section>
  )
}
export function Details({
  listing: l,
  board,
  demo,
  focusComments,
  comment,
}: {
  listing: Listing
  board: Board
  demo: boolean
  focusComments: boolean
  comment: (body: string) => Promise<void>
}) {
  const [body, setBody] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const [posted, setPosted] = useState(false)
  useLayoutEffect(() => {
    // The parent re-enables the fieldset only after the write and board refresh.
    if (posted) input.current?.focus()
  }, [posted])
  return (
    <>
      <div className="detail-photo">
        <Photo listing={l} demo={demo} />
      </div>
      <div className="split detail-line">
        <span className="address">
          <MapPin size={16} />
          {l.area}
        </span>
        <Byline listing={l} board={board} />
      </div>
      <dl>
        {Object.entries(facts(l)).map(([key, val]) => (
          <div key={key}>
            <dt>{key}</dt>
            <dd>{val}</dd>
          </div>
        ))}
      </dl>
      <p>Liked by {l.favorites.map((id) => name(board.members, id)).join(', ') || 'no one yet'}</p>
      <a className="link source" href={l.url} target="_blank" rel="noreferrer noopener">
        Open listing link<span className="sr-only"> in a new tab</span>
        <ExternalLink size={15} />
      </a>
      <h3 className="subhead">Comments ({l.comments.length})</h3>
      <div className="sr-only" role="status">
        {posted ? 'Comment posted.' : ''}
      </div>
      <div className="comments">
        {!l.comments.length && <p>No comments yet. Start the discussion with your household.</p>}
        {l.comments.map((c) => {
          const i = board.members.findIndex((m) => m.id === c.authorId)
          return (
            <div className="comment" key={c.id}>
              {i >= 0 && <Avatar member={board.members[i]} index={i} />}
              <div>
                <strong>{name(board.members, c.authorId)}</strong>
                <p>{c.body}</p>
              </div>
            </div>
          )
        })}
      </div>
      <form
        className="row write"
        onSubmit={(e) => {
          e.preventDefault()
          if (body.trim())
            void comment(body)
              .then(() => {
                setBody('')
                setPosted(true)
              })
              .catch(() => {})
        }}
      >
        <input
          aria-label="New comment"
          data-autofocus={focusComments || undefined}
          ref={input}
          placeholder="Write a comment…"
          value={body}
          onChange={(e) => {
            setBody(e.target.value)
            setPosted(false)
          }}
          required
          maxLength={1000}
        />
        <button className="primary" disabled={!body.trim()}>
          <Check size={17} />
          Post
        </button>
      </form>
    </>
  )
}
