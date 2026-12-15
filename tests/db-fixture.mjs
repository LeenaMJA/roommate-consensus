import { readFile, readdir } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

// Run the real migration under PostgreSQL with just the Supabase identity
// primitives stubbed. All normal requests execute as the authenticated role.
const migrations = new URL('../supabase/migrations/', import.meta.url)

export async function createDatabase(userIds) {
  const db = new PGlite()
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    grant usage on schema auth to authenticated, anon;
  `)
  for (const id of userIds) {
    await db.query('insert into auth.users (id) values ($1)', [id])
  }
  for (const file of (await readdir(migrations)).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(await readFile(new URL(file, migrations), 'utf8'))
  }
  return db
}

export async function rpc(db, user, action, payload = {}) {
  return db.transaction(async (tx) => {
    await tx.exec('set local role authenticated')
    await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [user ?? ''])
    const { rows } = await tx.query('select public.household_api($1, $2::jsonb) as result', [
      action,
      JSON.stringify(payload),
    ])
    return rows[0].result
  })
}
