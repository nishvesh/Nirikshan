import 'dotenv/config'
import { authorizeOnce, launchOnce } from '../server/omega/launch.ts'

const abort = new AbortController()
process.once('SIGINT', () => abort.abort())
process.once('SIGTERM', () => abort.abort())
try {
  const args = process.argv.slice(2)
  authorizeOnce(args)
  const { db } = await import('../server/db.ts')
  try {
    const outcome = await launchOnce(db, args, abort.signal)
    console.log(JSON.stringify(outcome))
    if (outcome.status !== 'completed') process.exitCode = 1
  } finally { db.close() }
} catch {
  console.error('One-shot maintenance blocked. Check authorization, target, credentials and session evidence.')
  process.exitCode = 1
}
