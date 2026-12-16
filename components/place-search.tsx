import { useEffect, useLayoutEffect, useId, useRef, useState, type RefObject } from 'react'
import { ArrowUpRight, GraduationCap, MapPin, Search, X } from 'lucide-react'
import { localPlaces } from '../lib/place-search'
import { photonOrigin } from '../lib/photon-origin'
import { searchPhoton, type Place } from '../lib/photon'
import type { Point } from '../lib/types'
import styles from './place-search.module.css'

type Props = {
  inputRef: RefObject<HTMLInputElement | null>
  near?: Point
  selected?: string
  clear?: () => void
  choose: (place: Place, online: boolean) => void
}

export function PlaceCredit() {
  return (
    <a
      className={styles.credit}
      href="https://www.openstreetmap.org/copyright"
      target="_blank"
      rel="noopener noreferrer"
    >
      © OpenStreetMap contributors<span className="sr-only"> (new tab)</span>
    </a>
  )
}

export function PlaceSearch({ inputRef, near, selected, clear, choose }: Props) {
  const id = useId()
  const onlineButton = useRef<HTMLButtonElement>(null)
  const request = useRef<AbortController | null>(null)
  const [draft, setDraft] = useState<string | null>(null)
  const [active, setActive] = useState(-1)
  const [remote, setRemote] = useState<Place[] | null>(null)
  const [state, setState] = useState<'idle' | 'loading' | 'failed'>('idle')
  const open = draft !== null
  const query = draft?.trim() || ''
  const busy = state === 'loading'
  const options = !open || busy ? [] : (remote ?? localPlaces(query, near))
  const canSearch = !!photonOrigin && query.length >= 3
  const selectedOption = options[active]
  const status = busy
    ? 'Searching online…'
    : state === 'failed'
      ? 'Online search is unavailable. Try again or place a pin on the map.'
      : remote !== null && !options.length
        ? 'No places found. Include the city or try a campus name.'
        : !query && !options.length
          ? 'Enter a campus name or a street address with its city.'
          : !options.length && !photonOrigin
            ? 'No local suggestions. Use a map pin instead.'
            : !options.length && !canSearch
              ? 'Type at least 3 characters to search online.'
              : !options.length
                ? 'No local suggestions. Try searching online with the city included.'
                : ''

  useLayoutEffect(() => {
    const field = inputRef.current
    if (!open || !field) return
    // In the listing dialog the field can open just above the bottom edge.
    const bottom = field.closest('dialog')?.getBoundingClientRect().bottom ?? window.innerHeight
    if (bottom - field.getBoundingClientRect().bottom < 340) field.scrollIntoView({ block: 'start' })
  }, [open, inputRef])
  useEffect(() => () => request.current?.abort(), [])
  useEffect(() => {
    if (selectedOption) document.getElementById(id + '-' + active)?.scrollIntoView({ block: 'nearest' })
  }, [id, active, selectedOption])

  function edit(value: string | null) {
    request.current?.abort()
    request.current = null
    setDraft(value)
    setActive(-1)
    setRemote(null)
    setState('idle')
  }
  function pick(place: Place) {
    edit(null)
    choose(place, remote !== null)
  }
  async function search() {
    if (!canSearch || request.current) return
    const controller = new AbortController()
    request.current = controller
    setActive(-1)
    setState('loading')
    const timer = window.setTimeout(() => controller.abort(), 10000)
    // Keep keyboard navigation on the input as new options arrive.
    inputRef.current?.focus({ preventScroll: true })
    try {
      const places = await searchPhoton(query, controller.signal)
      if (request.current !== controller) return
      setRemote(places)
      setActive(-1)
      setState('idle')
    } catch {
      if (request.current === controller) setState('failed')
    } finally {
      window.clearTimeout(timer)
      if (request.current === controller) request.current = null
    }
  }

  return (
    <div
      className={styles.container}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) edit(null)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.preventDefault()
          e.stopPropagation()
          inputRef.current?.focus()
          edit(null)
        }
      }}
    >
      <div className={styles.field}>
        <MapPin size={19} aria-hidden />
        <input
          ref={inputRef}
          aria-label="Address or university"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={open ? id : undefined}
          aria-activedescendant={selectedOption ? id + '-' + active : undefined}
          aria-describedby={id + '-tip'}
          autoComplete="off"
          autoCapitalize="words"
          spellCheck={false}
          type="text"
          enterKeyHint="search"
          maxLength={180}
          placeholder="Address or university"
          value={draft ?? selected ?? ''}
          onFocus={() => {
            if (!open) edit('')
          }}
          onClick={() => {
            if (!open) edit('')
          }}
          onChange={(e) => edit(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              if (!open) return edit('')
              if (!options.length) return
              const step = e.key === 'ArrowDown' ? 1 : -1
              setActive(
                active < 0
                  ? step === 1
                    ? 0
                    : options.length - 1
                  : (active + step + options.length) % options.length,
              )
            }
            if (e.key !== 'Enter') return
            e.preventDefault()
            if (!open) return edit('')
            if (selectedOption) return pick(selectedOption)
            if (query && options.length === 1) return pick(options[0])
            if (options.length) setActive(0)
            else onlineButton.current?.focus()
          }}
        />
        <span className="sr-only" id={id + '-tip'}>
          Use arrow keys to review places and Enter to choose.{' '}
          {photonOrigin && 'Only Search online sends your text.'}
        </span>
        {(draft || (selected && clear)) && (
          <button
            type="button"
            className={styles.clear}
            aria-label={draft ? 'Clear place text' : 'Clear search center'}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              if (!draft) clear?.()
              inputRef.current?.focus()
              edit(draft ? '' : null)
            }}
          >
            <X size={16} />
          </button>
        )}
      </div>
      {open && (
        <div className={styles.dropdown}>
          {status && <div className={styles.status}>{status}</div>}
          {!!options.length && (
            <strong className={styles.heading}>
              {remote ? 'Online results' : query ? 'Local suggestions' : 'Nearby places'}
            </strong>
          )}
          <div id={id} role="listbox" aria-label="Places" aria-busy={busy} className={styles.options}>
            {options.map((place, i) => (
              <div
                role="option"
                id={id + '-' + i}
                key={i}
                aria-selected={i === active}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(place)}
              >
                <span className={styles.symbol}>
                  {/university|université|college/i.test(place.name) ? (
                    <GraduationCap size={20} aria-hidden />
                  ) : (
                    <MapPin size={18} aria-hidden />
                  )}
                </span>
                <span>
                  <strong>{place.name}</strong>
                  {place.address && <small>{place.address}</small>}
                </span>
              </div>
            ))}
          </div>
          {remote !== null && <PlaceCredit />}
          {canSearch && remote === null && (
            <div className={styles.online}>
              <span id={id + '-notice'}>
                {new URL(photonOrigin).hostname} receives your search text, IP address and site origin
                when you choose Search online.
              </span>
              <button
                type="button"
                ref={onlineButton}
                aria-describedby={id + '-notice'}
                aria-disabled={busy}
                onMouseDown={(e) => e.preventDefault()}
                onClick={search}
              >
                <Search size={16} aria-hidden />
                Search online
                <ArrowUpRight size={15} aria-hidden />
              </button>
            </div>
          )}
          {!canSearch && !!options.length && (
            <div className={styles.hint}>Type a street address with its city or a campus name.</div>
          )}
        </div>
      )}
      <div role="status" aria-atomic="true" className="sr-only">
        {open &&
          (status || options.length + (options.length === 1 ? ' place found.' : ' places found.'))}
      </div>
    </div>
  )
}
