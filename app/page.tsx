import { connection } from 'next/server'
import { configuration } from '../lib/server/supabase'
import Workspace from './workspace'
export default async function Page() {
  await connection()
  return <Workspace configured={!!configuration()} />
}
