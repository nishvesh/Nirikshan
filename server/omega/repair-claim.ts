import type Database from 'better-sqlite3'

export function assertSessionRepairClaim(claim: {epoch:string;task:string} | undefined, epoch: string, task: string) {
  if (!claim || claim.epoch !== epoch || claim.task !== task) throw new Error('continuous-repair-claim-mismatch')
}

export function claimSessionRepair(db: Database.Database, session: string, epoch: string, task: string) {
  db.exec(`CREATE TABLE IF NOT EXISTS session_repair_claims(
    session_id TEXT PRIMARY KEY, epoch TEXT NOT NULL, task TEXT NOT NULL)`)
  db.prepare('INSERT INTO session_repair_claims VALUES(?,?,?) ON CONFLICT DO NOTHING').run(session, epoch, task)
  const claim = db.prepare('SELECT epoch,task FROM session_repair_claims WHERE session_id=?').get(session) as
    {epoch:string;task:string} | undefined
  return claim?.epoch === epoch && claim.task === task
}
