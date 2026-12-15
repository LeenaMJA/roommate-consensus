import type { Action, Commands, Result } from './types'

export async function post<T>(path: string, body: object): Promise<T> {
  let response: Response
  try {
    response = await fetch('/api/' + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      cache: 'no-store',
    })
  } catch {
    throw new Error('Could not connect. Check your connection and try again.')
  }
  const data = await response.json().catch(() => null)
  if (!response.ok || !data) throw new Error(data?.error || 'Something went wrong. Please try again.')
  return data
}
export function command<A extends Action>(demo: boolean, action: A, payload: Commands[A]) {
  return post<Result<A>>(demo ? 'demo' : 'household', { action, payload })
}
