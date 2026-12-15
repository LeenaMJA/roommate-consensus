import { useState } from 'react'
import { Check, Copy, Link2, LockKeyhole, Plus, Trash2, UserRoundPlus } from 'lucide-react'
import { Avatar, Currency } from './common'
import type { Board, Commands, ListingInput, Preferences } from '../lib/types'
import { listingSchema, preferencesSchema } from '../lib/validation'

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

export function NewListing({
  currency,
  submit,
  example,
}: {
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
  const [warning, setWarning] = useState('')
  const [costs, setCosts] = useState<number[]>([])
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        const f = new FormData(e.currentTarget)
        const rooms = f
          .getAll('room')
          .filter((v) => v !== '')
          .map(Number)
        const listing = {
          title: value(f, 'title'),
          area: value(f, 'area'),
          url: value(f, 'url'),
          rent: number(f, 'rent'),
          currency: value(f, 'currency'),
          beds: number(f, 'beds'),
          baths: number(f, 'baths'),
          furnished: f.get('furnished') === '' ? null : f.get('furnished') === 'yes',
          commute: number(f, 'commute'),
          rooms,
        }
        const result = listingSchema.safeParse(listing)
        if (result.success) {
          setWarning('')
          submit(result.data)
        } else if (result.error.issues.some((i) => i.path[0] === 'url'))
          setWarning('Use an http or https listing link without login details.')
        else if (
          rooms.reduce((a, b) => a + Math.round(100 * b), 0) > Math.round((listing.rent || 0) * 100)
        )
          setWarning('Room costs can’t exceed the total rent.')
        else setWarning('Check your listing details. Include a name, area and positive rent.')
      }}
    >
      {example && !sample && (
        <div className="split example">
          <span>Try a fictional listing</span>
          <button
            type="button"
            className="link"
            onClick={() => {
              setExampleSelected(true)
              setCosts([1, 2])
              setWarning('')
            }}
          >
            Use example
          </button>
        </div>
      )}
      <div className="stack" key={sample?.url || 'manual'}>
        <label>
          Listing link
          <input
            defaultValue={sample?.url}
            type="url"
            name="url"
            required
            placeholder="https://…"
            maxLength={2048}
          />
        </label>
        <div className="pair">
          <label>
            Listing name
            <input
              defaultValue={sample?.title}
              name="title"
              maxLength={100}
              required
              placeholder="e.g. Oak Street Loft"
            />
          </label>
          <label>
            Neighborhood
            <input
              defaultValue={sample?.area}
              name="area"
              maxLength={100}
              required
              placeholder="Area or district"
            />
          </label>
          <label>
            Monthly rent
            <input
              type="number"
              min=".01"
              step=".01"
              max="10000000"
              required
              defaultValue={sample?.rent}
              name="rent"
              placeholder="Total for the home"
            />
          </label>
          <Currency value={currency} />
        </div>
        <p className="note">Leave any unknown details blank.</p>
        <div className="pair">
          <label>
            Beds
            <input
              type="number"
              min="0"
              max="30"
              name="beds"
              defaultValue={sample?.beds}
              placeholder="Unknown"
            />
          </label>
          <label>
            Baths
            <input
              type="number"
              min="0"
              max="30"
              step=".5"
              name="baths"
              defaultValue={sample?.baths}
              placeholder="Unknown"
            />
          </label>
          <label>
            Furnished
            <select name="furnished" defaultValue={sample?.furnished}>
              <option value="">Unknown</option>
              <option value="yes">Yes</option>
              <option value="no">No</option>
            </select>
          </label>
          <label>
            Est. commute (min)
            <input
              name="commute"
              defaultValue={sample?.commute}
              type="number"
              min="0"
              max="1440"
              placeholder="Your estimate"
            />
          </label>
        </div>
        <div className="room-list">
          <div className="split">
            <strong>Room costs</strong>
            <button
              type="button"
              className="link"
              disabled={costs.length >= 30}
              onClick={() => setCosts([...costs, (costs.at(-1) ?? 0) + 1])}
            >
              <Plus size={17} />
              Add room
            </button>
          </div>
          {costs.map((key, i) => (
            <div className="row" key={key}>
              <input
                name="room"
                defaultValue={sample?.rooms[key - 1]}
                aria-label={'Room ' + (i + 1) + ' cost'}
                placeholder={'Room ' + (i + 1)}
                type="number"
                min=".01"
                step=".01"
                max="10000000"
              />
              <button
                type="button"
                aria-label={'Remove room ' + (i + 1)}
                onClick={() => setCosts(costs.filter((c) => c !== key))}
              >
                <Trash2 size={17} />
              </button>
            </div>
          ))}
        </div>
      </div>
      {warning && (
        <p className="error" role="alert">
          {warning}
        </p>
      )}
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
