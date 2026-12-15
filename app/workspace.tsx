'use client'
import Image from 'next/image'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  Check,
  ChevronDown,
  Columns2,
  Heart,
  House,
  LayoutGrid,
  LogOut,
  MapPin,
  Plus,
  RotateCcw,
  Settings2,
  UserRoundPlus,
  Users,
  X,
} from 'lucide-react'
import type { Board, Commands, Listing, Session } from '../lib/types'
import { command, post, SessionExpired } from '../lib/client'
import { Avatar, Avatars, Cover, Modal } from '../components/common'
import { Listings, Details, type Tab } from '../components/listings'
import { Auth, Create, Join, Members, NewListing, Prefs } from '../components/forms'
const titles = {
  signIn: 'Sign in',
  signUp: 'Create account',
  confirm: 'Check your email',
  switch: 'Your households',
  create: 'Create household',
  join: 'Join household',
  members: 'Household members',
  preferences: 'Private preferences',
  add: 'Add listing',
  detail: 'Listing',
  reset: 'Reset demo?',
  about: 'Demo household',
}
type Panel = keyof typeof titles
const tabs = [
  { tab: 'Listings', Icon: LayoutGrid },
  { tab: 'Favorites', Icon: Heart },
  { tab: 'Compare', Icon: Columns2 },
] as const
type State = { session: Session; board: Board | null; demo: boolean }

export default function Workspace({ configured }: { configured: boolean }) {
  const [state, setState] = useState<State | null>(null)
  const [tab, setTab] = useState<Tab>('Listings')
  const [panel, setPanel] = useState<Panel | null>(null)
  const [focused, setFocused] = useState({ id: '', comments: false })
  const [revision, setRevision] = useState(0)
  const [selected, setSelected] = useState<string[]>([])
  const [pending, setPending] = useState('')
  const [stale, setStale] = useState('')
  const alert = useRef<HTMLDivElement>(null)
  const [error, setError] = useState('')
  const [toast, setToast] = useState('')
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const started = useRef(false)
  const authChannel = useRef<BroadcastChannel | null>(null)
  const board = state?.board
  const session = state?.session
  const userId = session?.userId || ''
  const demo = state?.demo ?? true
  const h = board?.household
  const current = board?.listings.find((l) => l.id === focused.id)
  useLayoutEffect(() => {
    if (!panel && (error || stale)) alert.current?.focus()
  }, [panel, error, stale])
  function open(next: Panel | null) {
    setError('')
    setPanel(next)
  }
  function go(next: Tab) {
    open(null)
    setTab(next === 'Compare' && selected.length < 2 ? 'Choose' : next)
    window.scrollTo({ top: 0 })
  }
  function forgetInvite() {
    setPending('')
    sessionStorage.removeItem('pending-invite')
  }
  function close() {
    if (panel === 'join' || panel === 'signUp' || panel === 'signIn') forgetInvite()
    open(null)
  }
  async function run<T>(task: () => Promise<T>): Promise<T | undefined> {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setError('')
    try {
      return await task()
    } catch (err) {
      if (err instanceof SessionExpired) {
        setPanel(null)
        setState(null)
        setSelected([])
        setStale('')
      }
      setError(err instanceof Error ? err.message : 'Please try again.')
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  async function load(preferred?: string, offerJoin = false) {
    const real = configured ? await command(false, 'session', {}) : null
    const demo = !real?.userId
    const session = !demo && real ? real : await command(true, 'session', {})
    const key = demo ? 'demo-home' : 'active-home'
    const id = preferred || sessionStorage.getItem(key)
    const householdId = (session.households.find((item) => item.id === id) || session.households[0])?.id
    const board = householdId ? await command(demo, 'board', { householdId }) : null
    if (board) sessionStorage.setItem(key, board.household.id)
    setState({ session, board, demo })
    setStale('')
    setRevision(0)
    setSelected([])
    go('Listings')
    if (offerJoin && sessionStorage.getItem('pending-invite')) open(demo ? 'signIn' : 'join')
  }
  useEffect(() => {
    if (started.current) return
    started.current = true
    const invite = location.hash.match(/^#invite=([a-f0-9]{64})$/)?.[1]
    const authError = new URLSearchParams(location.search).get('auth') === 'error'
    const invalid = !!location.hash.startsWith('#invite=') && !invite
    if (invalid) forgetInvite()
    if (invite) sessionStorage.setItem('pending-invite', invite)
    setPending(sessionStorage.getItem('pending-invite') || '')
    if (invite || invalid || authError) history.replaceState(null, '', '/')
    void run(async () => {
      await load(undefined, true)
      if (authError)
        setError('Could not confirm this link. Try signing in or reopen the email in the same browser.')
      if (invalid) setError('That invitation link is incomplete. Ask the owner for a new one.')
    })
  }, [])
  useEffect(() => {
    if (!toast) return
    const token = setTimeout(() => setToast(''), 3200)
    return () => clearTimeout(token)
  }, [toast])
  // Handle links pasted into an existing tab and clear any cached view on sign-out.
  useEffect(() => {
    function checkHash() {
      if (location.hash.startsWith('#invite=')) location.reload()
    }
    function restore(e: PageTransitionEvent) {
      if (e.persisted) location.reload()
    }
    const channel =
      typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('roommate-auth')
    authChannel.current = channel
    if (channel) channel.onmessage = () => location.reload()
    window.addEventListener('hashchange', checkHash)
    window.addEventListener('pageshow', restore)
    return () => {
      window.removeEventListener('hashchange', checkHash)
      window.removeEventListener('pageshow', restore)
      channel?.close()
    }
  }, [])
  useLayoutEffect(() => {
    if (tab === 'Compare' && selected.length < 2) setTab('Choose')
  }, [tab, selected.length])
  const scope = { householdId: h?.id || '' }
  async function refresh() {
    const updated = await command(demo, 'board', scope)
    // Selections may change while a favorite or refresh request is in flight.
    setSelected((ids) => ids.filter((id) => updated.listings.some((item) => item.id === id)))
    setState((prev) => (prev ? { ...prev, board: updated } : null))
    setStale('')
  }
  async function mutate<
    A extends 'preferences' | 'clearPreferences' | 'add' | 'favorite' | 'comment' | 'revoke',
  >(action: A, payload: Commands[A], next?: () => void) {
    return run(async () => {
      await command(demo, action, payload)
      try {
        await refresh()
      } catch (err) {
        if (err instanceof SessionExpired) throw err
        // The write is committed. Never offer to repeat it or show old fit verdicts.
        const confirmation = {
          add: 'Listing saved.',
          favorite: 'Favorite updated.',
          comment: 'Comment posted.',
          preferences: 'Preferences saved.',
          clearPreferences: 'Preferences removed.',
          revoke: 'Invite revoked.',
        }
        setPanel(null)
        setStale(confirmation[action])
        return true
      }
      next?.()
      return true
    })
  }
  const favorite = (listing: Listing) =>
    void mutate('favorite', {
      ...scope,
      listingId: listing.id,
      favorite: !listing.favorites.includes(userId),
    })
  const join = (payload: Commands['join']) =>
    void run(async () => {
      const result = await command(demo, 'join', payload)
      if (!demo) forgetInvite()
      await load(result.householdId)
      setToast(demo ? 'Demo roommate joined' : 'Household joined')
    })
  const auth = panel === 'signIn' || panel === 'signUp' ? panel : null
  const signup = () => open('signUp')
  const viewer = board?.members.findIndex((m) => m.id === userId) ?? -1
  function signedOut() {
    void run(async () => {
      await post('auth', { action: 'signOut' })
      authChannel.current?.postMessage('signed-out')
      sessionStorage.removeItem('active-home')
      forgetInvite()
      setState(null)
      go('Listings')
      await load()
    })
  }
  return (
    <>
      <a href="#main" className="skip-link">
        Skip to main content
      </a>
      <header>
        <div className="wrap header-inner">
          <a className="brand" href="/">
            <Image src="/icon.svg" width={38} height={38} unoptimized alt="" />
            Roommate Consensus
          </a>
          {board && !stale && (
            <nav aria-label="Main">
              {tabs.map(({ tab: t, Icon }) => (
                <button
                  key={t}
                  onClick={() => go(t)}
                  aria-current={
                    (tab === t || (t === 'Compare' && tab === 'Choose')) && panel !== 'preferences'
                      ? 'page'
                      : undefined
                  }
                >
                  <Icon />
                  {t}
                  {t === 'Compare' && !!selected.length && (
                    <span className="count" aria-hidden="true">
                      {selected.length}
                    </span>
                  )}
                </button>
              ))}
              <button
                onClick={() => open('preferences')}
                aria-current={panel === 'preferences' ? 'page' : undefined}
              >
                <Settings2 />
                Preferences
              </button>
            </nav>
          )}
          <div className="account row">
            {state && demo ? (
              <>
                <button onClick={() => open('signIn')}>Sign in</button>
                <button className="primary" onClick={signup}>
                  Sign up
                </button>
              </>
            ) : state ? (
              <button className="row" onClick={() => open('switch')}>
                {board && viewer >= 0 ? (
                  <Avatar member={board.members[viewer]} index={viewer} />
                ) : (
                  <House size={19} />
                )}
                Account
                <ChevronDown size={15} />
              </button>
            ) : null}
          </div>
        </div>
      </header>
      <main className="wrap" id="main" tabIndex={-1}>
        {!panel && (error || stale) && (
          <div className="error board-error" role="alert" ref={alert} tabIndex={-1}>
            <div>
              {stale ? (
                <strong>{stale} We couldn’t reload the board.</strong>
              ) : (
                !state && <strong>We couldn’t load your household.</strong>
              )}
              {error && <p>{error}</p>}
              {stale && <p>Refresh to see the latest listings. Your change won’t be submitted again.</p>}
            </div>
            <button
              className="control"
              disabled={busy}
              onClick={() => {
                void run(async () => {
                  if (board) await refresh()
                  else await load(undefined, true)
                  document.getElementById('main')?.focus()
                })
              }}
            >
              {busy ? 'Loading…' : board ? 'Retry refresh' : 'Try again'}
            </button>
          </div>
        )}
        {!state && !error && <div className="loading" aria-label="Loading household" role="status" />}
        {board && h && !stale && (
          <>
            <section className="hero">
              <Cover />
              <div className="hero-copy">
                <div className="headline">
                  <h1 aria-label={h.name}>
                    <button
                      aria-label="Switch household"
                      title="Switch or create a household"
                      onClick={() => open('switch')}
                    >
                      <span>{h.name}</span>
                      <ChevronDown size={24} />
                    </button>
                  </h1>
                  {demo && (
                    <button className="badge" onClick={() => open('about')}>
                      Demo
                    </button>
                  )}
                </div>
                <div className="hero-meta">
                  <div className="location">
                    <MapPin size={17} />
                    <span>{h.location}</span> <i /> {h.currency}
                  </div>
                  <div className="people">
                    <button aria-label="Household members" onClick={() => open('members')}>
                      <Avatars members={board.members} />
                    </button>
                    <button className="invite" onClick={() => open('members')}>
                      {h.role === 'owner' ? (
                        <>
                          <UserRoundPlus size={16} />
                          Invite
                        </>
                      ) : (
                        <>
                          <Users size={16} />
                          Members
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </section>
            <Listings
              key={h.id + revision}
              focusAdded={revision > 0}
              board={board}
              demo={demo}
              userId={userId}
              tab={tab}
              go={go}
              busy={busy}
              add={() => open('add')}
              favorite={favorite}
              selected={selected}
              select={setSelected}
              detail={(l, comments = false) => {
                setFocused({ id: l.id, comments })
                open('detail')
              }}
            />
            <footer className="split">
              <span>{demo ? 'Fictional demo · Temporary changes' : 'Private household'}</span>
              <div className="row">
                <button
                  className="link"
                  aria-disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await refresh()
                      setToast('Listings updated')
                    })
                  }
                >
                  <RotateCcw size={15} />
                  Refresh
                </button>
                <button className="link" onClick={() => open('create')}>
                  <Plus size={16} />
                  Create household
                </button>
              </div>
            </footer>
          </>
        )}
        {state && !board && (
          <div className="onboarding">
            <Cover />
            <h1>Who’s moving in?</h1>
            <p>
              Create a private household to save and compare listings together, or join with your
              roommate’s link.
            </p>
            <button className="primary" onClick={() => open('create')}>
              Create household
              <ArrowRight size={17} />
            </button>
            <button className="control" onClick={() => open('join')}>
              Join with a link
            </button>
          </div>
        )}
      </main>
      {toast && !panel && (
        <div className="toast" role="status">
          <Check size={18} />
          {toast}
          <button aria-label="Dismiss" onClick={() => setToast('')}>
            <X size={17} />
          </button>
        </div>
      )}
      {panel && (
        <Modal
          key={panel}
          title={panel === 'detail' ? current?.title || 'Listing' : titles[panel]}
          busy={busy}
          error={error}
          close={close}
          wide={panel === 'add' || panel === 'detail'}
        >
          {auth && (
            <>
              <Auth
                mode={auth}
                configured={configured}
                pending={!!pending}
                switchTo={open}
                submit={(email, password) =>
                  void run(async () => {
                    const result = await post<{ confirm?: boolean }>('auth', {
                      action: auth,
                      email,
                      password,
                    })
                    if (result.confirm) {
                      open('confirm')
                      return
                    }
                    authChannel.current?.postMessage('signed-in')
                    await load(undefined, true)
                  })
                }
              />
              {!configured && (
                <button className="primary full" onClick={close}>
                  Try demo
                </button>
              )}
            </>
          )}
          {panel === 'confirm' && (
            <div className="stack">
              <p>
                Open the confirmation link in this browser. If it opens a new tab, come back here and
                continue to use your invitation.
              </p>
              <button className="primary" onClick={() => void run(() => load(undefined, true))}>
                Continue after confirming
              </button>
            </div>
          )}
          {panel === 'about' && (
            <div className="stack">
              <p>
                Explore a fictional household. Changes are temporary and stay separate from real
                accounts. Use made-up details while you try it out.
              </p>
              <button className="primary" onClick={() => open('create')}>
                Create demo household
              </button>
              <button className="control" onClick={() => open('reset')}>
                Reset demo
              </button>
            </div>
          )}
          {panel === 'reset' && (
            <div className="stack">
              <p>This removes all demo changes in this browser and restores the original listings.</p>
              <button
                className="primary"
                onClick={() =>
                  void run(async () => {
                    await post('demo', { action: 'reset', payload: {} })
                    await load()
                  })
                }
              >
                Reset demo
              </button>
            </div>
          )}
          {panel === 'switch' && (
            <div className="stack switches">
              {session?.households.map((home) => (
                <button
                  className="split control"
                  key={home.id}
                  onClick={() => void run(() => load(home.id))}
                >
                  <span>
                    {home.name}
                    <small>
                      {home.location} · {home.currency}
                    </small>
                  </span>
                  {h?.id === home.id && <Check size={19} />}
                </button>
              ))}
              <button className="primary" onClick={() => open('create')}>
                <Plus size={18} />
                Create household
              </button>
              {!demo ? (
                <>
                  <button className="control" onClick={() => open('join')}>
                    Join with a link
                  </button>
                  <button className="link" onClick={signedOut}>
                    <LogOut size={17} />
                    Sign out
                  </button>
                </>
              ) : (
                <button className="link" onClick={() => open('reset')}>
                  Reset demo
                </button>
              )}
            </div>
          )}
          {panel === 'create' && (
            <Create
              demo={demo}
              submit={(payload) =>
                void run(async () => {
                  const { householdId } = await command(demo, 'create', payload)
                  await load(householdId)
                })
              }
            />
          )}
          {panel === 'join' && <Join pending={pending} submit={join} />}
          {board && h && (
            <>
              {panel === 'members' && (
                <Members
                  userId={userId}
                  board={board}
                  demo={demo}
                  simulate={join}
                  invite={async () =>
                    (await run(async () => {
                      const { token } = await command(demo, 'invite', scope)
                      await refresh()
                      return token
                    })) || ''
                  }
                  revoke={(inviteId) => void mutate('revoke', { ...scope, inviteId })}
                />
              )}
              {panel === 'preferences' && (
                <Prefs
                  board={board}
                  demo={demo}
                  submit={(preferences) =>
                    void mutate('preferences', { ...scope, preferences }, () => {
                      close()
                      setToast(demo ? 'Demo preferences updated' : 'Preferences saved privately')
                    })
                  }
                  clear={() =>
                    void mutate('clearPreferences', scope, () => {
                      close()
                      setToast('Preferences removed')
                    })
                  }
                />
              )}
              {panel === 'add' && (
                <NewListing
                  board={board}
                  example={demo ? (board.listings.length % 2 === 0 ? 'juniper' : 'birch') : undefined}
                  currency={h.currency}
                  submit={(listing) =>
                    void mutate('add', { ...scope, listing }, () => {
                      setRevision((old) => old + 1)
                      go('Listings')
                      setToast('Listing added')
                    })
                  }
                />
              )}
              {panel === 'detail' && current && (
                <Details
                  board={board}
                  listing={current}
                  demo={demo}
                  focusComments={focused.comments}
                  comment={async (body) => {
                    if (!(await mutate('comment', { ...scope, listingId: current.id, body })))
                      throw new Error('Unable to post')
                  }}
                />
              )}
            </>
          )}
        </Modal>
      )}
    </>
  )
}
