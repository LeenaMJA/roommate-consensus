import { householdRequest } from '../../../lib/server/household'
import { jsonPost, PublicError } from '../../../lib/server/http'
import { configuration, supabase } from '../../../lib/server/supabase'

export const POST = jsonPost(async (input) => {
  const config = configuration()
  if (!config) return householdRequest(input, null)

  const client = await supabase(config)
  return householdRequest(input, {
    async verifiedUserId() {
      const { data, error } = await client.auth.getUser()
      return error ? null : (data.user?.id ?? null)
    },
    async rpc(action, payload) {
      const { data, error } = await client.rpc('household_api', { action, payload })
      if (error) throw new PublicError(503, 'Could not access the database. Please try again.')
      return data
    },
  })
})
