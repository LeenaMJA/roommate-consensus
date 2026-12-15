// Optional local integration check. Requires free loopback ports and no other
// instance of next dev in this directory. Uses no live project or email.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { chromium, request } from '@playwright/test'
import { createDatabase, rpc } from './db-fixture.mjs'

const host = '127.0.0.1'
const origin = 'http://' + host + ':3636'
const key = 'sb_publishable_fixture'
const password = 'simulated-test-password'
const owner = { id: randomUUID(), email: 'owner@roommate.example' }
const member = { id: randomUUID(), email: 'member@roommate.example' }
const uiOwner = { id: randomUUID(), email: 'host@roommate.example' }
const uiMember = { id: randomUUID(), email: 'guest@roommate.example' }

// Stand in for GoTrue and PostgREST. The application's Supabase clients,
// PKCE verifier, session cookies, route handlers and SQL are all exercised.
function fixture(db) {
  const sessions = new Map()
  let challenge
  let pending
  return createServer(async (req, res) => {
    const url = new URL(req.url, origin)
    const json = (data) =>
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(data))
    const issue = (user) => {
      const access_token = randomUUID()
      sessions.set('Bearer ' + access_token, user)
      return json({
        access_token,
        user,
        token_type: 'bearer',
        expires_in: 3600,
        refresh_token: randomUUID(),
      })
    }
    try {
      assert.equal(req.headers.apikey, key)
      let text = ''
      for await (const chunk of req) text += chunk
      const body = text && JSON.parse(text)
      if (url.pathname === '/auth/v1/signup') {
        assert.equal(url.searchParams.get('redirect_to'), origin + '/auth/callback')
        pending = [owner, uiOwner].find((person) => person.email === body.email)
        assert.ok(pending)
        assert.equal(body.password, password)
        challenge = body.code_challenge
        return json(pending)
      }
      if (url.pathname === '/auth/v1/token') {
        if (url.searchParams.get('grant_type') === 'pkce') {
          assert.equal(body.auth_code, 'simulated')
          assert.equal(createHash('sha256').update(body.code_verifier).digest('base64url'), challenge)
          assert.ok(pending)
          const confirmed = pending
          pending = null
          return issue(confirmed)
        }
        assert.equal(url.searchParams.get('grant_type'), 'password')
        const guest = [member, uiMember].find((person) => person.email === body.email)
        assert.ok(guest)
        assert.equal(body.password, password)
        return issue(guest)
      }
      const user = sessions.get(req.headers.authorization)
      assert.ok(user)
      if (url.pathname === '/auth/v1/user') return json(user)
      if (url.pathname === '/auth/v1/logout') {
        sessions.delete(req.headers.authorization)
        return res.writeHead(204).end()
      }
      assert.equal(url.pathname, '/rest/v1/rpc/household_api')
      return json(await rpc(db, user.id, body.action, body.payload))
    } catch {
      res.writeHead(400).end('{}')
    }
  })
}

// SMOKE_BROWSER=1 also checks the actual forms and invite URL in separate
// browser contexts. Only the confirmation email itself is bypassed here.
async function browserFlow() {
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || undefined })
  const button = (scope, name) => scope.getByRole('button', { name, exact: true })
  const visitor = async () => {
    const context = await browser.newContext({ baseURL: origin })
    await context.route('**/*', (route) =>
      new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
    )
    const page = await context.newPage()
    page.setDefaultTimeout(12000)
    return { page, dialog: page.getByRole('dialog') }
  }
  try {
    const host = await visitor()
    const guest = await visitor()
    await host.page.goto('/')
    await button(host.page, 'Sign up').click()
    await host.dialog.getByLabel('Email').fill(uiOwner.email)
    await host.dialog.getByLabel('Password').fill(password)
    await button(host.dialog, 'Create account').click()
    await host.page.getByRole('dialog', { name: 'Check your email' }).waitFor()
    await host.page.goto('/auth/callback?code=simulated')
    await button(host.page, 'Create household').click()
    await host.dialog.getByLabel('Household name').fill('Lantern House')
    await host.dialog.getByLabel('Your display name').fill('Juniper')
    await host.dialog.getByLabel('Location').fill('Storyvale')
    await host.dialog.getByLabel(/^Currency/).selectOption('EUR')
    await button(host.dialog, 'Create household').click()
    await host.page.getByText('Lantern House', { exact: true }).waitFor()
    await button(host.page, 'Invite').click()
    await button(host.dialog, 'Create invite link').click()
    const link = await host.dialog.getByLabel(/^Copy now/).inputValue()
    assert.equal(new URL(link).origin, origin)
    assert.ok(/^#invite=[a-f0-9]{64}$/.test(new URL(link).hash))
    await button(host.dialog, 'Close').click()

    await guest.page.goto(link)
    await guest.dialog.getByText(/invited to a household/).waitFor()
    assert.equal(guest.page.url(), origin + '/')
    await guest.dialog.getByLabel('Email').fill(uiMember.email)
    await guest.dialog.getByLabel('Password').fill(password)
    await button(guest.dialog, 'Sign in').click()
    await guest.dialog.getByLabel('Your display name').fill('Hazel')
    await button(guest.dialog, 'Join household').click()
    await guest.page.getByText('Lantern House', { exact: true }).waitFor()
    await button(guest.page, 'Members').click()
    await guest.dialog.getByText(/Juniper$/).waitFor()
    await guest.dialog.getByText(/Hazel \(you\)$/).waitFor()
    assert.equal(await button(guest.dialog, 'Create invite link').count(), 0)
    await button(guest.dialog, 'Close').click()

    await host.page.reload()
    await button(host.page, 'Invite').click()
    await host.dialog.getByText(/Hazel$/).waitFor()
    await host.dialog.getByText(/Invite 1 · Used/).waitFor()
    await button(host.dialog, 'Close').click()
    for (const { page, dialog } of [host, guest]) {
      await button(page, 'Account').click()
      await button(dialog, 'Sign out').click()
      await button(page, 'Sign in').waitFor()
      await page.reload()
      await button(page, 'Sign in').waitFor()
      assert.equal(await page.getByText('Lantern House', { exact: true }).count(), 0)
    }
    return new URL(link).hash.slice('#invite='.length)
  } finally {
    await browser.close()
  }
}

test(
  'local Next + simulated Supabase HTTP + PostgreSQL household flow',
  { timeout: 90000 },
  async (t) => {
    const db = await createDatabase([owner.id, member.id, uiOwner.id, uiMember.id])
    t.after(async () => db.close())
    const stub = fixture(db)
    stub.listen(0, host)
    await once(stub, 'listening')
    t.after(() => {
      stub.close()
      stub.closeAllConnections()
    })
    const next = spawn(
      process.execPath,
      ['node_modules/next/dist/bin/next', 'dev', '-p', '3636', '-H', host],
      {
        env: {
          ...process.env,
          NEXT_TELEMETRY_DISABLED: '1',
          APP_ORIGIN: origin,
          SUPABASE_URL: 'http://' + host + ':' + stub.address().port,
          SUPABASE_PUBLISHABLE_KEY: key,
        },
      },
    )
    t.after(() => {
      next.kill('SIGTERM')
    })
    let logs = ''
    next.stderr.on('data', (chunk) => {
      logs += chunk
    })
    await new Promise((resolve, reject) => {
      next.once('exit', () => reject(new Error('Could not start next dev on localhost:3636')))
      next.stdout.on('data', (chunk) => {
        logs += chunk
        if (/ready in/i.test(logs)) resolve()
      })
    })
    const client = async () => {
      const http = await request.newContext({ baseURL: origin, extraHTTPHeaders: { origin } })
      t.after(() => http.dispose())
      async function post(path, data, status = 200) {
        const reply = await http.post('/api/' + path, { data })
        assert.equal(reply.status(), status, path + ' ' + data.action + ' status ' + reply.status())
        assert.match(reply.headers()['cache-control'], /no-store/)
        return reply.json()
      }
      return {
        http,
        auth: (data) => post('auth', data),
        app: (action, payload = {}, status) => post('household', { action, payload }, status),
      }
    }
    const a = await client()
    const b = await client()
    const signedOut = { userId: null, households: [] }
    assert.deepEqual(await a.app('session'), signedOut)
    assert.deepEqual(await a.auth({ action: 'signUp', email: owner.email, password }), {
      ok: true,
      confirm: true,
    })
    const callback = await a.http.get('/auth/callback?code=simulated', { maxRedirects: 0 })
    assert.equal(callback.headers().location, '/')
    assert.ok(
      (await a.http.storageState()).cookies.some(
        (cookie) => cookie.httpOnly && cookie.sameSite === 'Lax',
      ),
    )
    assert.equal((await a.app('session')).userId, owner.id)
    const group = await a.app('create', {
      name: 'Fiction',
      displayName: 'Blue',
      currency: 'GBP',
      location: 'Fog',
    })
    const revoked = await a.app('invite', group)
    const {
      invites: [invite],
    } = await a.app('board', group)
    await a.app('revoke', { ...group, inviteId: invite.id })
    const { token } = await a.app('invite', group)
    const join = { token, displayName: 'Moss' }
    await b.app('join', join, 401)
    assert.deepEqual(await b.auth({ action: 'signIn', email: member.email, password }), { ok: true })
    await b.app('board', group, 403)
    await b.app('join', { token: revoked.token, displayName: 'Moss' }, 400)
    assert.deepEqual(await b.app('join', join), group)
    await b.app('join', join, 400)
    await b.app('invite', group, 403)
    const preferences = {
      cap: 1179.21,
      furnished: true,
      minBeds: 2,
      minBaths: 1,
      maxCommute: 35,
      optIn: true,
    }
    await a.app('preferences', { ...group, preferences })
    await b.app('add', {
      ...group,
      listing: {
        title: 'Sunny',
        url: 'https://flats.example/a',
        area: 'South',
        point: { lat: 52.25, lng: -1.01 },
        rent: 2200,
        currency: 'GBP',
        beds: 2,
        baths: 1,
        furnished: true,
        commute: 32,
        rooms: [1100, 1100],
      },
    })
    const board = await b.app('board', group)
    assert.equal(board.members.length, 2)
    assert.equal(board.listings[0].fit, 'off')
    assert.equal(JSON.stringify(board).includes(String(preferences.cap)), false)
    await b.app('preferences', { ...group, preferences })
    const target = { ...group, listingId: board.listings[0].id }
    await b.app('comment', { ...target, body: 'Near the lake?' })
    await b.app('favorite', { ...target, favorite: true })
    const {
      listings: [shared],
    } = await a.app('board', group)
    assert.equal(shared.fit, 'match')
    assert.deepEqual(shared.point, { lat: 52.25, lng: -1.01 })
    assert.deepEqual(shared.favorites, [member.id])
    assert.equal(shared.comments[0].body, 'Near the lake?')
    await b.auth({ action: 'signOut' })
    assert.deepEqual(await b.app('session'), signedOut)
    if (process.env.SMOKE_BROWSER === '1') {
      await t.test(
        'browser signup, confirmation, private household, invite, join and sign-out',
        async () => {
          const inviteToken = await browserFlow()
          assert.ok(!logs.includes(inviteToken))
        },
      )
    }
    assert.ok(
      !logs.includes(String(preferences.cap)) && !logs.includes(password) && !logs.includes(token),
    )
  },
)
