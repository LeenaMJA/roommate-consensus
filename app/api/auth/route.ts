import { z } from 'zod'
import { jsonPost, PublicError } from '../../../lib/server/http'
import { requireConfig, supabase } from '../../../lib/server/supabase'

const email = z.email().max(254)
const authRequest = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('signIn'), email, password: z.string().min(1).max(128) }),
  z.strictObject({ action: z.literal('signUp'), email, password: z.string().min(8).max(128) }),
  z.strictObject({ action: z.literal('signOut') }),
])

export const POST = jsonPost(async (input) => {
  const request = authRequest.safeParse(input)
  if (!request.success) {
    throw new PublicError(
      400,
      'Enter a valid email and password. New passwords need 8 to 128 characters.',
    )
  }
  const config = requireConfig()
  const { auth } = await supabase(config)
  const data = request.data
  if (data.action === 'signOut') {
    const { error } = await auth.signOut({ scope: 'local' })
    if (error) throw new PublicError(503, 'Could not sign out. Please try again.')
    return { ok: true }
  }

  const credentials = { email: data.email, password: data.password }
  if (data.action === 'signIn') {
    const { error } = await auth.signInWithPassword(credentials)
    if (error)
      throw new PublicError(
        401,
        'Check your email and password, and confirm your email before signing in.',
      )
    return { ok: true }
  }
  const { data: account, error } = await auth.signUp({
    ...credentials,
    options: { emailRedirectTo: config.origin + '/auth/callback' },
  })
  if (error) throw new PublicError(400, 'Could not sign up. Check your details or try signing in.')
  return { ok: true, confirm: !account.session }
})
