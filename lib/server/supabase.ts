import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { PublicError } from './http'

function publicKey(key: string) {
  if (key.startsWith('sb_publishable_')) return true
  // Guard against a legacy service-role key pasted into the anon key field.
  // This is a configuration check only. Supabase verifies the actual tokens.
  try {
    const payload = Buffer.from(key.split('.')[1], 'base64url').toString('utf8')
    return JSON.parse(payload)?.role === 'anon'
  } catch {
    return false
  }
}

export function configuration() {
  const { SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: key, APP_ORIGIN: app } = process.env
  if (!url || !key || !app || !publicKey(key)) return null
  const origin = new URL(app).origin
  if (origin !== app.replace(/\/$/, '')) return null
  return { url, key, origin }
}

export function requireConfig() {
  const config = configuration()
  if (!config) {
    throw new PublicError(503, 'Accounts need Supabase configuration. You can still try the demo.')
  }
  return config
}

// One client per request. Auth and refreshes happen only in writable route handlers.
export async function supabase(config: ReturnType<typeof requireConfig>) {
  const jar = await cookies()
  return createServerClient(config.url, config.key, {
    global: { fetch: (url, init) => fetch(url, { ...init, cache: 'no-store' }) },
    cookieOptions: {
      httpOnly: true,
      secure: config.origin.startsWith('https:'),
      sameSite: 'lax',
      path: '/',
    },
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (changes) => {
        for (const { name, value, options } of changes) jar.set(name, value, options)
      },
    },
  })
}
