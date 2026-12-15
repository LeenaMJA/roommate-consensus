import { cookies, headers } from 'next/headers'
import { DemoStore, idleSeconds } from '../../../lib/demo-server'
import { demoBoard } from '../../../lib/seed'
import { jsonPost } from '../../../lib/server/http'

const store = new DemoStore(demoBoard)
const cookie = 'roommate-demo'

export const POST = jsonPost(async (input) => {
  const jar = await cookies()
  const { key, result } = store.run(jar.get(cookie)?.value, input)
  jar.set(cookie, key, {
    path: '/api/demo',
    httpOnly: true,
    secure: (await headers()).get('origin')?.startsWith('https:') ?? false,
    sameSite: 'strict',
    maxAge: idleSeconds,
  })
  return result
})
