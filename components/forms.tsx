import { useLayoutEffect, useRef, useState, type ComponentProps } from 'react'
import styles from './listing-form.module.css'
import {
  Check,
  ChevronDown,
  Copy,
  Link2,
  LockKeyhole,
  MapPin,
  Plus,
  Trash2,
  UserRoundPlus,
} from 'lucide-react'
import { Avatar, Currency } from './common'
import { PlaceCredit, PlaceSearch } from './place-search'
import { AreaMap } from './area-map'
import { useCityCenter } from './city-center'
import type { Board, Commands, ListingInput, Point, Preferences } from '../lib/types'
import { listingSchema, pointSchema, preferencesSchema } from '../lib/validation'

const value = (f: FormData, k: string) => String(f.get(k) ?? '').trim()
const number = (f: FormData, k: string) => (value(f, k) === '' ? null : Number(value(f, k)))

export function Create({ submit, demo }: { submit: (data: Commands['create']) => void; demo: boolean }) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        const form = new FormData(e.currentTarget)
        submit({
          name: value(form, 'name'),
          location: value(form, 'location'),
          currency: value(form, 'currency'),
          displayName: value(form, 'displayName'),
        })
      }}
    >
      <p>
        {demo
          ? 'Create a temporary demo household. Use fictional details.'
          : 'Choose a name your roommates will recognize. You can invite them after setup.'}
      </p>
      <label>
        Household name
        <input required name="name" maxLength={80} placeholder="e.g. Elm Street Crew" />
      </label>
      <label>
        Your display name
        <input required name="displayName" maxLength={40} placeholder="How roommates will see you" />
      </label>
      <div className="pair money-row">
        <label>
          Location
          <input required name="location" maxLength={80} placeholder="City or region" />
        </label>
        <Currency />
      </div>
      <button className="primary">Create household</button>
    </form>
  )
}

const listingErrors: Record<string, string> = {
  url: 'Enter a full http or https link without login details.',
  title: 'Enter a listing name.',
  area: 'Enter a neighborhood or district.',
  rent: 'Enter a positive rent up to 10,000,000 with at most two decimal places.',
  beds: 'Enter a whole number from 0 to 30.',
  baths: 'Enter 0 to 30 baths in half or whole steps.',
  commute: 'Enter a whole number of minutes from 0 to 1,440.',
  lat: 'Enter a latitude from −90 to 90, or clear the pin.',
  lng: 'Enter a longitude from −180 to 180, or clear the pin.',
}
const roomCostError = 'Enter a positive amount with at most two decimal places.'
const splitError = 'Room costs exceed the monthly rent. Check the rent and room amounts.'

function ListingField({
  label,
  error,
  name,
  ...props
}: ComponentProps<'input'> & { label: string; name: string; error?: string }) {
  const description = 'listing-error-' + name
  return (
    <div className={styles.field}>
      <label>
        {label}
        <input
          {...props}
          name={name}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? description : undefined}
        />
      </label>
      {error && (
        <p className={styles.issue} id={description}>
          {error}
        </p>
      )}
    </div>
  )
}

export function NewListing({
  board,
  currency,
  submit,
  example,
}: {
  board: Board
  currency: string
  submit: (data: ListingInput) => void
  example?: 'birch' | 'juniper'
}) {
  const [exampleSelected, setExampleSelected] = useState(false)
  const birch = example === 'birch'
  const sample = exampleSelected
    ? {
        url: 'https://homes.example/' + example,
        title: birch ? 'Birch Loft' : 'Juniper Flat',
        area: birch ? 'West End' : 'Old Town',
        rent: birch ? 2250 : 2100,
        beds: 2,
        baths: birch ? 1.5 : 1,
        commute: birch ? 15 : 25,
        furnished: birch ? 'yes' : 'no',
        rooms: birch ? [1100, 1150] : [1000, 1100],
      }
    : undefined
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [costs, setCosts] = useState<number[]>([])
  const placeBox = useRef<HTMLInputElement>(null)
  const [pinSource, setPinSource] = useState<{ name: string; online: boolean } | null>(null)
  const [pinOpen, setPinOpen] = useState(false)
  const city = useCityCenter(board.household.location)
  // A manual edit or Clear pin always takes precedence if city data arrives later.
  const [coordinates, setCoordinates] = useState<{ lat: string; lng: string } | null>(null)
  const { lat, lng } =
    coordinates ??
    (sample && city
      ? {
          lat: (city.lat + (birch ? -0.018 : 0.004)).toFixed(6),
          lng: (city.lng + (birch ? -0.012 : 0.003)).toFixed(6),
        }
      : { lat: '', lng: '' })
  // Keep incomplete pairs distinct from zero, which is a valid coordinate.
  const draft = lat || lng ? { lat: lat ? Number(lat) : null, lng: lng ? Number(lng) : null } : undefined
  const pin = pointSchema.safeParse(draft).data
  const center = pin ?? board.listings.find((listing) => listing.point)?.point ?? city
  const nextRoom = useRef(2)
  const form = useRef<HTMLFormElement>(null)
  const pendingFocus = useRef<string | null>(null)

  // Wait for new controls, error descriptions and any renumbered room labels.
  useLayoutEffect(() => {
    if (!pendingFocus.current) return
    const target = form.current?.querySelector<HTMLElement>(pendingFocus.current)
    pendingFocus.current = null
    target?.focus()
    target?.scrollIntoView({ block: 'nearest' })
  }, [costs, errors, exampleSelected, pinOpen, coordinates])

  function replacePin(point?: Point) {
    setPinSource(null)
    setCoordinates(
      point ? { lat: point.lat.toString(), lng: point.lng.toString() } : { lat: '', lng: '' },
    )
    clearError('lat')
    clearError('lng')
  }

  function clearError(name: string) {
    const affectsSplit = name === 'rent' || name.startsWith('room-')
    if (!errors[name] && !affectsSplit) return
    setErrors((previous) =>
      Object.fromEntries(
        Object.entries(previous).filter(
          ([field, error]) => field !== name && !(affectsSplit && error === splitError),
        ),
      ),
    )
  }

  return (
    <form
      ref={form}
      className={styles.listing}
      noValidate
      onChange={(e) => {
        if (e.target instanceof HTMLInputElement) clearError(e.target.name)
      }}
      onSubmit={(e) => {
        e.preventDefault()
        const f = new FormData(e.currentTarget)
        const filledRooms = costs.map((id) => 'room-' + id).filter((key) => value(f, key) !== '')
        const result = listingSchema.safeParse({
          title: value(f, 'title'),
          area: value(f, 'area'),
          ...(draft && { point: draft }),
          url: value(f, 'url'),
          rent: number(f, 'rent'),
          currency: value(f, 'currency'),
          beds: number(f, 'beds'),
          baths: number(f, 'baths'),
          furnished: f.get('furnished') === '' ? null : f.get('furnished') === 'yes',
          commute: number(f, 'commute'),
          rooms: filledRooms.map((key) => number(f, key)),
        })
        const issues: Record<string, string> = {}
        // Browsers serialize an unfinished number as an empty field.
        for (const input of e.currentTarget.querySelectorAll('input[type="number"]')) {
          if (input instanceof HTMLInputElement && input.validity.badInput) {
            issues[input.name] = listingErrors[input.name] || roomCostError
          }
        }
        if (!result.success) {
          for (const { path } of result.error.issues) {
            const field = String(path[0])
            if (field === 'point') issues[String(path[1])] = listingErrors[String(path[1])]
            else if (field === 'rooms') issues[filledRooms[Number(path[1])]] = roomCostError
            else if (path.length === 0 && filledRooms.length) issues[filledRooms[0]] ??= splitError
            else issues[field] = listingErrors[field] || 'Check the listing details.'
          }
        }
        if (issues.lat || issues.lng) setPinOpen(true)
        setErrors(issues)
        if (result.success && !Object.keys(issues).length) submit(result.data)
        else pendingFocus.current = '[aria-invalid="true"]'
      }}
    >
      {example && !sample && (
        <div className="split example">
          <span>Try a fictional listing</span>
          <button
            type="button"
            className="link"
            onClick={() => {
              pendingFocus.current = '[name="url"]'
              setPinSource(null)
              setExampleSelected(true)
              setCosts([0, 1])
              setErrors({})
            }}
          >
            Use example
          </button>
        </div>
      )}
      {Object.keys(errors).length > 0 && (
        <p role="alert" className={styles.issue}>
          Check the marked fields before saving.
        </p>
      )}
      <div className="stack" key={sample?.url || 'manual'}>
        <fieldset>
          <legend className={styles.legend}>Required details</legend>
          <div className={styles.required}>
            <ListingField
              data-autofocus
              label="Listing link"
              error={errors.url}
              defaultValue={sample?.url}
              type="url"
              name="url"
              required
              placeholder="https://…"
              maxLength={2048}
            />
            <ListingField
              label="Listing name"
              error={errors.title}
              defaultValue={sample?.title}
              name="title"
              maxLength={100}
              required
              placeholder="e.g. Oak Street Loft"
            />
            <ListingField
              label="Neighborhood"
              error={errors.area}
              defaultValue={sample?.area}
              name="area"
              maxLength={100}
              required
              placeholder="Area or district"
            />
            <ListingField
              label="Monthly rent"
              error={errors.rent}
              type="number"
              inputMode="decimal"
              min=".01"
              step=".01"
              max="10000000"
              required
              defaultValue={sample?.rent}
              name="rent"
              placeholder="Total for the home"
            />
            <Currency value={currency} />
          </div>
        </fieldset>
        <fieldset>
          <legend className={styles.legend}>Optional details</legend>
          <div className="pair">
            <ListingField
              label="Beds"
              error={errors.beds}
              type="number"
              inputMode="numeric"
              min="0"
              max="30"
              name="beds"
              defaultValue={sample?.beds}
              placeholder="Unknown"
            />
            <ListingField
              label="Baths"
              error={errors.baths}
              type="number"
              inputMode="decimal"
              min="0"
              max="30"
              step=".5"
              name="baths"
              defaultValue={sample?.baths}
              placeholder="Unknown"
            />
            <label>
              Furnished
              <select name="furnished" defaultValue={sample?.furnished}>
                <option value="">Unknown</option>
                <option value="yes">Yes</option>
                <option value="no">No</option>
              </select>
            </label>
            <ListingField
              label="Est. commute (min)"
              error={errors.commute}
              name="commute"
              defaultValue={sample?.commute}
              type="number"
              inputMode="numeric"
              min="0"
              max="1440"
              placeholder="Unknown"
            />
          </div>
        </fieldset>
        <div className={styles.pinBox}>
          <div className={styles.pinHeading}>
            <button
              type="button"
              className={styles.pinToggle}
              aria-expanded={pinOpen}
              aria-controls="listing-pin"
              aria-describedby="pin-visibility"
              onClick={() => setPinOpen(!pinOpen)}
            >
              <MapPin size={18} aria-hidden="true" />
              {draft ? 'Edit map pin' : 'Add map pin'}
              <ChevronDown size={16} aria-hidden="true" />
            </button>
            {draft && (
              <button
                type="button"
                className="link"
                onClick={() => {
                  pendingFocus.current = '[aria-controls="listing-pin"]'
                  replacePin()
                }}
              >
                Clear pin
              </button>
            )}
          </div>
          <p id="pin-visibility" role="status">
            {pin
              ? 'This pin will be visible to your household.'
              : 'Optional · Shared with your household'}
          </p>
          <div id="listing-pin" hidden={!pinOpen}>
            <p className={styles.pinHint}>
              Pick a place to set the pin. Saving shares the coordinates with your household.
            </p>
            {pinOpen && (
              <PlaceSearch
                inputRef={placeBox}
                near={center}
                selected={pinSource?.name}
                choose={(place, online) => {
                  replacePin(place.point)
                  setPinSource({ name: place.name, online })
                  pendingFocus.current = '[name="lat"]'
                }}
              />
            )}
            {pinSource?.online && <PlaceCredit />}
            <p className={styles.pinHint}>
              {center
                ? 'Adjust the pin on the map or enter coordinates.'
                : 'Enter both coordinates to show the map.'}{' '}
              You can paste a latitude, longitude pair into either field.
            </p>
            <div
              className="pair"
              onPaste={(e) => {
                const pair = e.clipboardData
                  .getData('text/plain')
                  .trim()
                  .split(/\s*,\s*|\s+/)
                if (pair.length !== 2 || !pair.every((part) => /^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(part)))
                  return
                e.preventDefault()
                replacePin({ lat: Number(pair[0]), lng: Number(pair[1]) })
              }}
            >
              {(['lat', 'lng'] as const).map((axis) => (
                <ListingField
                  key={axis}
                  label={axis === 'lat' ? 'Latitude' : 'Longitude'}
                  name={axis}
                  type="number"
                  step="any"
                  min={axis === 'lat' ? -90 : -180}
                  max={axis === 'lat' ? 90 : 180}
                  placeholder={axis === 'lat' ? '−90 to 90' : '−180 to 180'}
                  autoComplete="off"
                  error={errors[axis]}
                  value={axis === 'lat' ? lat : lng}
                  onChange={(e) => {
                    setPinSource(null)
                    setCoordinates({ lat, lng, [axis]: e.target.value })
                  }}
                />
              ))}
            </div>
            {pinOpen && center && (
              <div className={styles.map}>
                <AreaMap compact listings={[]} center={center} pin={pin} onPick={replacePin} />
              </div>
            )}
          </div>
        </div>
        <div
          className="room-list"
          role="group"
          aria-labelledby="rooms-heading"
          aria-describedby="rooms-hint"
        >
          <div className="split">
            <strong id="rooms-heading">Room costs</strong>
            <button
              type="button"
              name="add-room"
              className="link"
              disabled={costs.length >= 30}
              onClick={() => {
                const id = nextRoom.current++
                pendingFocus.current = '[name="room-' + id + '"]'
                setCosts([...costs, id])
              }}
            >
              <Plus size={17} aria-hidden="true" />
              Add room
            </button>
          </div>
          <p id="rooms-hint">
            Add known prices only. Group fit needs a full split that adds up to the rent.
          </p>
          {costs.map((key, i) => (
            <div className={styles.room} key={key}>
              <ListingField
                name={'room-' + key}
                label={'Room ' + (i + 1) + ' cost'}
                error={errors['room-' + key]}
                defaultValue={sample?.rooms[key]}
                type="number"
                inputMode="decimal"
                min=".01"
                step=".01"
                max="10000000"
              />
              <button
                type="button"
                aria-label={'Remove room ' + (i + 1)}
                onClick={() => {
                  const neighbor = costs[i + 1] ?? costs[i - 1]
                  pendingFocus.current =
                    neighbor === undefined ? '[name="add-room"]' : '[name="room-' + neighbor + '"]'
                  clearError('room-' + key)
                  setCosts(costs.filter((c) => c !== key))
                }}
              >
                <Trash2 size={17} aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      </div>
      <button className="primary">Save listing</button>
    </form>
  )
}

export function Prefs({
  board,
  demo,
  submit,
  clear,
}: {
  board: Board
  demo: boolean
  submit: (data: Preferences) => void
  clear: () => void
}) {
  const [warning, setWarning] = useState('')
  const [confirm, setConfirm] = useState(false)
  return (
    <form
      autoComplete="off"
      onSubmit={(e) => {
        e.preventDefault()
        const f = new FormData(e.currentTarget)
        const result = preferencesSchema.safeParse({
          cap: number(f, 'cap'),
          minBeds: number(f, 'minBeds'),
          minBaths: number(f, 'minBaths'),
          maxCommute: number(f, 'maxCommute'),
          furnished: f.has('furnished'),
          optIn: f.has('optIn'),
        })
        if (result.success) submit(result.data)
        else setWarning('Check your cap and must-haves.')
      }}
    >
      <div className="notice">
        <LockKeyhole size={19} />
        <p>
          {demo
            ? 'Use fictional values. Opting in simulates consent from the demo roommates and keeps your entries temporarily on this server.'
            : 'Your cap and must-haves stay private. Saving replaces your previous values. We never show them again.'}
        </p>
      </div>
      {board.preferencesSaved && (
        <p className="row">
          <Check size={17} />
          Preferences saved · Group fit {board.optedIn ? 'opted in' : 'off'}
        </p>
      )}
      <label>
        My monthly rent cap ({board.household.currency})
        <input
          name="cap"
          required
          placeholder="Your share of the rent"
          type="number"
          min=".01"
          max="10000000"
          step=".01"
        />
      </label>
      <div className="pair">
        <label>
          Minimum beds
          <input type="number" name="minBeds" min="0" max="30" defaultValue={0} required />
        </label>
        <label>
          Minimum baths
          <input type="number" name="minBaths" min="0" max="30" step=".5" defaultValue={0} required />
        </label>
      </div>
      <label>
        Max commute (min)
        <input type="number" name="maxCommute" min="0" max="1440" placeholder="No limit" />
      </label>
      <label className="tick">
        <input type="checkbox" name="furnished" />
        Must be furnished
      </label>
      <div className="opt-in">
        <label className="tick">
          <input type="checkbox" name="optIn" />
          Opt into group fit
        </label>
        <p>
          Everyone must opt in before we check your requirements against shared listing facts and room
          prices. Repeated comparisons may reveal private budgets or preferences, especially in small
          groups. A new member resets consent.
        </p>
      </div>
      {warning && (
        <p className="error" role="alert">
          {warning}
        </p>
      )}
      <button className="primary">{board.preferencesSaved ? 'Replace' : 'Save'} preferences</button>
      {board.preferencesSaved && (
        <button type="button" className="danger" onClick={() => (confirm ? clear() : setConfirm(true))}>
          {confirm ? 'Confirm removal' : 'Delete my preferences and opt out'}
        </button>
      )}
    </form>
  )
}
export function Members({
  board,
  demo,
  invite,
  revoke,
  simulate,
  userId,
}: {
  board: Board
  demo: boolean
  invite: () => Promise<string>
  revoke: (id: string) => void
  simulate: (payload: Commands['join']) => void
  userId: string
}) {
  const [link, setLink] = useState('')
  const [copied, setCopied] = useState(false)
  const [copyFailed, setCopyFailed] = useState(false)
  const owner = board.household.role === 'owner'
  const newInvite = async () => {
    const token = await invite()
    if (token) {
      setLink(token)
      setCopied(false)
      setCopyFailed(false)
    }
  }
  const url = link ? location.origin + '/#invite=' + link : ''
  return (
    <>
      <div className="stack">
        {board.members.map((m, i) => (
          <div className="split" key={m.id}>
            <span className="row">
              <Avatar member={m} index={i} />
              {m.name}
              {m.id === userId ? ' (you)' : ''}
            </span>
            <small>{m.role === 'owner' ? 'Owner' : 'Member'}</small>
          </div>
        ))}
      </div>
      {owner ? (
        <div className="stack invites">
          <h3>Invite a roommate</h3>
          <p>
            {demo
              ? 'Simulate a roommate joining in this browser. Demo invites can’t be shared.'
              : 'Share each link privately. Anyone with the link can sign in and join once within seven days. A new member resets group fit consent.'}
          </p>
          {!link && (
            <button className="primary" onClick={newInvite}>
              <Link2 size={18} />
              {demo ? 'Create demo invite' : 'Create invite link'}
            </button>
          )}
          {link &&
            (demo ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  simulate({
                    token: link,
                    displayName: value(new FormData(e.currentTarget), 'displayName'),
                  })
                }}
              >
                <label>
                  Fictional roommate name
                  <input name="displayName" placeholder="e.g. Sam" required maxLength={40} />
                </label>
                <button className="primary">
                  <UserRoundPlus size={17} />
                  Simulate joining
                </button>
              </form>
            ) : (
              <>
                <label>
                  Copy now. This link won’t be shown again.
                  <input value={url} readOnly onFocus={(e) => e.target.select()} />
                </label>
                <button
                  className="primary"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(url)
                      setCopied(true)
                    } catch {
                      setCopyFailed(true)
                    }
                  }}
                >
                  {copied ? <Check size={17} /> : <Copy size={17} />}
                  {copied ? 'Copied' : 'Copy invite link'}
                </button>
                {copyFailed && <p>Select the link and copy it manually.</p>}
                <button className="link" onClick={() => setLink('')}>
                  Done with this link
                </button>
              </>
            ))}
          {!!board.invites.length && <h3>Invites</h3>}
          {board.invites.map((i, index) => {
            const state = i.used
              ? 'Used'
              : i.revoked
                ? 'Revoked'
                : Date.parse(i.expiresAt) <= Date.now()
                  ? 'Expired'
                  : 'Active'
            return (
              <div key={i.id} className="split">
                <div>
                  Invite {board.invites.length - index} · {state}
                  <small>
                    {state === 'Active' && 'Expires ' + new Date(i.expiresAt).toLocaleString()}
                  </small>
                </div>
                {state === 'Active' && (
                  <button
                    className="danger"
                    onClick={() => {
                      setLink('')
                      revoke(i.id)
                    }}
                  >
                    Revoke
                  </button>
                )}
              </div>
            )
          })}
        </div>
      ) : (
        <p>Only the household owner can create and revoke invites.</p>
      )}
    </>
  )
}

export type AuthMode = 'signIn' | 'signUp'
export function Auth({
  mode,
  switchTo,
  submit,
  pending,
  configured,
}: {
  mode: AuthMode
  switchTo: (mode: AuthMode) => void
  submit: (email: string, password: string) => void
  pending: boolean
  configured: boolean
}) {
  const signup = mode === 'signUp'
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        const data = new FormData(e.currentTarget)
        submit(value(data, 'email'), String(data.get('password')))
      }}
    >
      <p>
        {pending
          ? 'You’ve been invited to a household. Sign in or create an account to join.'
          : signup
            ? 'Create a private household and start your own shortlist. Your demo stays separate.'
            : 'Sign in to see your private households.'}
      </p>
      {configured ? (
        <>
          <label>
            Email
            <input name="email" required type="email" autoComplete="email" maxLength={254} />
          </label>
          <label>
            Password
            <input
              name="password"
              type="password"
              required
              minLength={signup ? 8 : 1}
              maxLength={128}
              autoComplete={signup ? 'new-password' : 'current-password'}
              placeholder={signup ? 'At least 8 characters' : ''}
            />
          </label>
          <button className="primary">{signup ? 'Create account' : 'Sign in'}</button>
        </>
      ) : (
        <div className="notice">
          <LockKeyhole size={18} />
          <p>
            Accounts need Supabase configuration. You can explore the fictional demo here without an
            account.
          </p>
        </div>
      )}
      {configured && (
        <button type="button" className="link" onClick={() => switchTo(signup ? 'signIn' : 'signUp')}>
          {signup ? 'Already registered? Sign in' : 'New here? Create account'}
        </button>
      )}
    </form>
  )
}
export function Join({
  pending,
  submit,
}: {
  pending: string
  submit: (payload: Commands['join']) => void
}) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        const data = new FormData(e.currentTarget)
        submit({
          displayName: value(data, 'displayName'),
          token: pending || value(data, 'link').split('#invite=').at(-1) || '',
        })
      }}
    >
      <p>
        Join only if you trust the person who invited you. Members will see your display name, favorites
        and comments.
      </p>
      {!pending && (
        <label>
          Invite link
          <input
            name="link"
            placeholder="Paste your invitation"
            autoComplete="off"
            required
            maxLength={2100}
          />
        </label>
      )}
      <label>
        Your display name
        <input name="displayName" maxLength={40} required placeholder="How roommates will see you" />
      </label>
      <button className="primary">Join household</button>
    </form>
  )
}
