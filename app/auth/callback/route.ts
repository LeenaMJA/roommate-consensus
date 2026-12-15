import { responseHeaders } from '../../../lib/server/http'
import { requireConfig, supabase } from '../../../lib/server/supabase'

export async function GET(request: Request) {
  // PKCE exchange requires the verifier cookie from the browser that signed up.
  // No auth provider messages, code or user-supplied redirect are forwarded.
  let verified = false
  try {
    const code = new URL(request.url).searchParams.get('code')
    if (code && code.length <= 512) {
      const { auth } = await supabase(requireConfig())
      const { data, error } = await auth.exchangeCodeForSession(code)
      verified = !error && !!data.session
    }
  } catch {
    verified = false
  }
  return new Response(null, {
    status: 303,
    headers: { ...responseHeaders, Location: verified ? '/' : '/?auth=error' },
  })
}
