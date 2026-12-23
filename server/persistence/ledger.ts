import type Database from 'better-sqlite3'
import type { ZodType } from 'zod'

export type Role = 'scout' | 'repair' | 'guardian' | 'analyst'

// Additive migration: does not alter existing sessions or legacy dashboard tasks.
export function migrate(db: Database.Database) {
  db.transaction(() => {
    db.exec(`CREATE TABLE IF NOT EXISTS crew_migrations(version INTEGER PRIMARY KEY)`)
    if (db.prepare('SELECT 1 FROM crew_migrations WHERE version=1').get()) return
    db.exec(`
      CREATE TABLE crew_handoffs (
        run TEXT NOT NULL, role TEXT NOT NULL, payload TEXT NOT NULL, at TEXT NOT NULL,
        PRIMARY KEY(run,role)
      );
      CREATE TABLE crew_operations (
        id TEXT PRIMARY KEY, run TEXT NOT NULL, kind TEXT NOT NULL, started TEXT NOT NULL,
        receipt TEXT, finished TEXT
      );
      CREATE TABLE crew_events (
        id INTEGER PRIMARY KEY, run TEXT NOT NULL, at TEXT NOT NULL, kind TEXT NOT NULL,
        ref TEXT NOT NULL, UNIQUE(run,kind,ref)
      );
      INSERT INTO crew_migrations VALUES(1);
    `)
  }).immediate()
}

export function ledger(db: Database.Database, run: string) {
  migrate(db)
  const now = () => new Date().toISOString()
  function event(kind: string, ref: string) {
    db.prepare('INSERT INTO crew_events(run,at,kind,ref) VALUES(?,?,?,?) ON CONFLICT DO NOTHING')
      .run(run, now(), kind, ref)
  }
  function get<T>(role: Role, schema: ZodType<T>): T {
    const row = db.prepare('SELECT payload FROM crew_handoffs WHERE run=? AND role=?').get(run, role) as
      { payload: string } | undefined
    if (!row) throw new Error(`missing-handoff:${role}`)
    return schema.parse(JSON.parse(row.payload))
  }
  function has(role: Role) {
    return !!db.prepare('SELECT 1 FROM crew_handoffs WHERE run=? AND role=?').get(run, role)
  }
  function deliver(role: Role, payload: unknown) {
    db.transaction(() => {
      db.prepare('INSERT INTO crew_handoffs VALUES(?,?,?,?)').run(run, role, JSON.stringify(payload), now())
      event('handoff', role)
    }).immediate()
  }
  function started(id: string) {
    return !!db.prepare('SELECT 1 FROM crew_operations WHERE id=?').get(id)
  }
  async function operation<T>(kind: string, id: string, schema: ZodType<T>, perform: () => Promise<T>,
    reconcile: () => Promise<T | null>): Promise<T> {
    const claimed = db.transaction(() => {
      const inserted = db.prepare('INSERT INTO crew_operations(id,run,kind,started) VALUES(?,?,?,?) ON CONFLICT DO NOTHING')
        .run(id, run, kind, now()).changes
      if (inserted) event(`${kind}.intent`, id)
      return inserted === 1
    }).immediate()
    if (!claimed) {
      const row = db.prepare('SELECT receipt FROM crew_operations WHERE id=? AND kind=?').get(id, kind) as {receipt: string | null}
      if (row.receipt !== null) return schema.parse(JSON.parse(row.receipt))
    }
    // A lost response is not permission to do the work again. Require external evidence.
    const value = claimed ? await perform() : await reconcile()
    if (value === null) throw new Error('reconciliation-required')
    const receipt = schema.parse(value)
    db.transaction(() => {
      const update = db.prepare('UPDATE crew_operations SET receipt=?, finished=? WHERE id=? AND receipt IS NULL')
        .run(JSON.stringify(receipt), now(), id)
      if (update.changes !== 1) throw new Error('receipt-conflict')
      event(claimed ? `${kind}.receipt` : `${kind}.reconciled`, id)
    }).immediate()
    return receipt
  }
  function events() {
    return db.prepare('SELECT id,run,at,kind,ref FROM crew_events WHERE run=? ORDER BY id').all(run) as
      { id: number; run: string; at: string; kind: string; ref: string }[]
  }
  return { event, get, has, deliver, operation, started, events }
}
export type Ledger = ReturnType<typeof ledger>
