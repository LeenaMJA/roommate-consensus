import { useState, useEffect, type ReactNode } from 'react'
import {
  ArrowUpDown,
  Bath,
  BedDouble,
  BusFront,
  Check,
  ChevronDown,
  Columns2,
  ExternalLink,
  Heart,
  HousePlus,
  LayoutGrid,
  List,
  MapPin,
  MessageCircle,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import type { Board, Listing, Member } from '../lib/types'
import { emptyFilters, fitLabels, money, selectListings, type Filters } from '../lib/listings'
import { Avatar, Modal, Photo } from './common'

export type Tab = 'Listings' | 'Favorites' | 'Compare'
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
  toggle: (l: Listing) => void
  busy: boolean
}
const duration = (l: Listing) => (l.commute === null ? 'Unknown' : l.commute + ' min')
const furnished = (l: Listing) =>
  l.furnished === null ? 'Unknown' : l.furnished ? 'Furnished' : 'Unfurnished'
const roomPrices = (l: Listing) =>
  l.rooms.length ? l.rooms.map((c) => money(c, l.currency)).join(' · ') : 'Unknown'
const name = (members: Member[], id: string) => members.find((m) => m.id === id)?.name || 'Roommate'
function Byline({ listing: l, board: b }: { listing: Listing; board: Board }) {
  const index = b.members.findIndex((m) => m.id === l.authorId)
  return index >= 0 ? (
    <span className="byline">
      <Avatar member={b.members[index]} index={index} />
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
          <p>Choose a currency for your rent limit. Prices aren’t converted.</p>
        )}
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
export function Listings(props: ListingProps) {
  const { board, demo, userId, tab, go, add, detail, favorite, selected, toggle, busy } = props
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState<Filters>(emptyFilters)
  const [sort, setSort] = useState('newest')
  const [layout, setLayout] = useState('grid')
  const [filtering, setFiltering] = useState(false)
  const items = selectListings(board.listings, search, filters, sort, tab === 'Favorites')
  const currencies = Array.from(new Set(board.listings.map((l) => l.currency)))
  const filterCount = Object.values(filters).filter(Boolean).length
  const clear = () => {
    setFilters(emptyFilters)
    setSearch('')
  }
  const picks = selected
    .map((id) => board.listings.find((l) => l.id === id))
    .filter((l): l is Listing => !!l)
  if (tab === 'Compare' && picks.length >= 2) return <Comparison {...props} picks={picks} />
  return (
    <section aria-label={tab}>
      {tab === 'Favorites' && (
        <div className="section-intro">
          <h2>Shared favorites</h2>
          <p>Homes anyone in {board.household.name} has liked.</p>
        </div>
      )}
      {tab === 'Compare' && (
        <div className="section-intro">
          <h2>Compare listings</h2>
          <p>Check Compare on two or three homes to see them side by side.</p>
        </div>
      )}
      <div className="toolbar">
        <div className="searchbox">
          <Search size={19} />
          <input
            type="search"
            aria-label="Search listings"
            placeholder="Search listings..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <button
          className={'control filter' + (filterCount ? ' chosen' : '')}
          onClick={() => setFiltering(true)}
        >
          <SlidersHorizontal />
          Filters{filterCount || null}
        </button>
        <div className="stretch" />
        <div className="control sort">
          <ArrowUpDown />
          <span>
            {
              {
                newest: 'Newest first',
                rent: 'Lowest rent',
                commute: 'Shortest commute',
                popular: 'Most liked',
              }[sort]
            }
          </span>
          <ChevronDown size={15} />
          <select aria-label="Sort listings" value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="newest">Newest first</option>
            <option value="rent">Lowest rent</option>
            <option value="commute">Shortest commute</option>
            <option value="popular">Most liked</option>
          </select>
        </div>
        <div className="view-switch">
          {[
            ['grid', LayoutGrid],
            ['list', List],
          ].map(([id, Icon]) => (
            <button
              key={String(id)}
              onClick={() => setLayout(String(id))}
              aria-pressed={id === layout}
              aria-label={id + ' view'}
            >
              <Icon size={18} />
            </button>
          ))}
        </div>
        <button className="primary add" onClick={add}>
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
      {(!!filterCount || !!search) && (
        <div className="results split">
          <span>
            {items.length} {items.length === 1 ? 'result' : 'results'}
          </span>
          <button className="link" onClick={clear}>
            Clear all
            <X size={15} />
          </button>
        </div>
      )}
      <div className={'listings ' + layout}>
        {items.map((l) => {
          const liked = l.favorites.includes(userId)
          const checked = selected.includes(l.id)
          return (
            <article key={l.id} className={'card' + (checked ? ' selected' : '')}>
              <div className="image-box">
                <button className="photo" aria-label={'Open ' + l.title} onClick={() => detail(l)}>
                  <Photo listing={l} demo={demo} />
                </button>
                <button
                  className="heart"
                  aria-label={'Favorite ' + l.title}
                  aria-pressed={liked}
                  disabled={busy}
                  onClick={() => favorite(l)}
                >
                  <Heart size={20} fill={liked ? 'currentColor' : 'none'} />
                </button>
              </div>
              <div className="card-info">
                <div className="split card-top">
                  <h3>
                    <button onClick={() => detail(l)}>{l.title}</button>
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
                  {l.area}
                </div>
                <div className="stats">
                  <span>
                    <BedDouble />
                    {l.beds === null ? '—' : l.beds} {l.beds === 1 ? 'bed' : 'beds'}
                  </span>
                  <span>
                    <Bath />
                    {l.baths === null ? '—' : l.baths} {l.baths === 1 ? 'bath' : 'baths'}
                  </span>
                  <span title="Submitted commute estimate">
                    <BusFront />
                    {duration(l)}
                  </span>
                </div>
                {l.fit !== 'off' && <span className={'fit ' + l.fit}>{fitLabels[l.fit]}</span>}
                <div className="card-bottom split">
                  <label className="tick">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggle(l)}
                      disabled={!checked && selected.length >= 3}
                      aria-label={'Compare ' + l.title}
                    />
                    Compare
                  </label>
                  <div className="row">
                    <Byline listing={l} board={board} />
                    <button
                      aria-label={'Comments on ' + l.title}
                      className="comment-count"
                      onClick={() => detail(l, true)}
                    >
                      <MessageCircle size={17} />
                      {l.comments.length}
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
          {tab === 'Favorites' ? <Heart /> : <HousePlus />}
          <h2>
            {filterCount || search
              ? 'No results'
              : tab === 'Favorites'
                ? 'No favorites yet'
                : 'Add your first listing'}
          </h2>
          <p>
            {filterCount || search
              ? 'Try a different search or adjust your filters.'
              : tab === 'Favorites'
                ? 'Tap a heart to save a listing for your household.'
                : 'Paste a link and fill in what you know. Your roommates can compare it with you.'}
          </p>
          <button
            className="control"
            onClick={filterCount || search ? clear : tab === 'Favorites' ? () => go('Listings') : add}
          >
            {filterCount || search
              ? 'Reset search'
              : tab === 'Favorites'
                ? 'See listings'
                : 'Add a listing'}
          </button>
        </div>
      )}
      {!!picks.length && (
        <div className="compare-tray">
          <span>{picks.length} of 3 selected</span>
          <button onClick={() => go('Compare')} disabled={picks.length < 2}>
            <Columns2 size={17} />
            {picks.length < 2 ? 'Select one more' : 'Compare now'}
          </button>
          <button
            className="icon-only"
            aria-label="Clear comparison"
            onClick={() => picks.forEach(toggle)}
          >
            <X size={18} />
          </button>
        </div>
      )}
    </section>
  )
}

function facts(l: Listing): Record<string, ReactNode> {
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
function Comparison({ picks, board, toggle, demo, go, detail }: ListingProps & { picks: Listing[] }) {
  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [])
  return (
    <section>
      <div className="split section-intro">
        <h2>Compare listings</h2>
        <button className="control" onClick={() => go('Listings')}>
          Change selection
        </button>
      </div>
      <div tabIndex={0} className={'table-scroll picks-' + picks.length}>
        <table>
          <thead>
            <tr>
              <th scope="col">Listing</th>
              {picks.map((l) => (
                <th scope="col" key={l.id}>
                  <div className="compare-photo">
                    <Photo listing={l} demo={demo} />
                    <button className="heart" aria-label={'Remove ' + l.title} onClick={() => toggle(l)}>
                      <X size={18} />
                    </button>
                  </div>
                  <button className="link" onClick={() => detail(l)}>
                    {l.title}
                  </button>
                  <small>{l.area}</small>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Object.keys(facts(picks[0])).map((key) => (
              <tr key={key}>
                <th scope="row">{key}</th>
                {picks.map((l) => (
                  <td key={l.id}>{facts(l)[key]}</td>
                ))}
              </tr>
            ))}
            <tr>
              <th scope="row">Liked by</th>
              {picks.map((l) => (
                <td key={l.id}>{l.favorites.map((id) => name(board.members, id)).join(', ') || '—'}</td>
              ))}
            </tr>
            <tr>
              <th scope="row">Discussion</th>
              {picks.map((l) => (
                <td key={l.id}>
                  <button className="link" onClick={() => detail(l, true)}>
                    <MessageCircle size={16} />
                    {l.comments.length} {l.comments.length === 1 ? 'comment' : 'comments'}
                  </button>
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <p className="caption">
        Commutes are estimates from the person who added each home. Prices stay in their original
        currency. Group fit requires everyone’s consent and complete information.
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
        Open listing link
        <ExternalLink size={15} />
      </a>
      <h3 className="subhead">Comments ({l.comments.length})</h3>
      <div className="comments">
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
              .then(() => setBody(''))
              .catch(() => {})
        }}
      >
        <input
          aria-label="New comment"
          autoFocus={focusComments}
          placeholder="Write a comment…"
          value={body}
          onChange={(e) => setBody(e.target.value)}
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
