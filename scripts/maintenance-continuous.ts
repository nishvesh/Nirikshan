import 'dotenv/config'
import { authorizeContinuous, launchContinuous } from '../server/omega/launch.ts'

const abort = new AbortController()
process.once('SIGINT', () => abort.abort())
process.once('SIGTERM', () => abort.abort())
try {
  const args = process.argv.slice(2)
  authorizeContinuous(args)
  const { db } = await import('../server/db.ts')
  try {
    const result = await launchContinuous(db, args, abort.signal)
    console.log(JSON.stringify(result))
    if (result.status !== 'stopped') process.exitCode = 1
  } finally { db.close() }
} catch {
  console.error('Continuous maintenance blocked. Check authorization, target, credentials and session evidence.')
  process.exitCode = 1
}
