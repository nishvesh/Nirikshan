import 'dotenv/config'
import { authorizeTrial, launchTrial } from '../server/omega/launch.ts'

const abort = new AbortController()
process.once('SIGINT', () => abort.abort())
process.once('SIGTERM', () => abort.abort())
try {
  const args = process.argv.slice(2)
  authorizeTrial(args)
  const { db } = await import('../server/db.ts')
  try {
    const result = await launchTrial(db, args, abort.signal)
    console.log(JSON.stringify(result))
    if (result.status !== 'stopped') process.exitCode = 1
  } finally { db.close() }
} catch {
  console.error('Read-only trial blocked. Check trial authorization, lab target and reader credentials.')
  process.exitCode = 1
}
