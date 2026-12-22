import Database from 'better-sqlite3'
import fs from 'node:fs'
import path from 'node:path'

const dbPath = process.env.DATABASE_PATH || './data/nirikshan.db'
fs.mkdirSync(path.dirname(dbPath), { recursive: true })

export const db = new Database(dbPath)
db.pragma('journal_mode = WAL')
db.pragma('foreign_keys = ON')

db.exec(`
  CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    repository TEXT,
    status TEXT NOT NULL,
    started_at TEXT NOT NULL,
    ended_at TEXT,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    agent_id TEXT NOT NULL,
    title TEXT NOT NULL,
    status TEXT NOT NULL,
    checkpoint TEXT,
    attempts INTEGER NOT NULL DEFAULT 0,
    output TEXT,
    error TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY(session_id) REFERENCES sessions(id)
  );
  CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id TEXT,
    agent_id TEXT,
    type TEXT NOT NULL,
    message TEXT NOT NULL,
    metadata TEXT,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS issues (
    id TEXT PRIMARY KEY,
    repository TEXT,
    file_path TEXT,
    line_number INTEGER,
    description TEXT NOT NULL,
    severity TEXT NOT NULL,
    risk TEXT NOT NULL,
    repairable INTEGER NOT NULL,
    source TEXT NOT NULL,
    status TEXT NOT NULL,
    evidence TEXT,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS monitoring (
    session_id TEXT PRIMARY KEY REFERENCES sessions(id),
    started_at TEXT NOT NULL,
    project TEXT NOT NULL,
    stop_requested INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS scan_evidence (
    session_id TEXT NOT NULL REFERENCES sessions(id),
    ref TEXT NOT NULL,
    at TEXT NOT NULL,
    payload TEXT NOT NULL,
    PRIMARY KEY(session_id,ref)
  );
  CREATE TABLE IF NOT EXISTS gate_reviews (
    session_id TEXT NOT NULL REFERENCES sessions(id),
    ref TEXT NOT NULL,
    epoch TEXT NOT NULL,
    at TEXT NOT NULL,
    payload TEXT NOT NULL,
    PRIMARY KEY(session_id,ref,epoch),
    FOREIGN KEY(session_id,ref) REFERENCES scan_evidence(session_id,ref)
  );
  CREATE TABLE IF NOT EXISTS scans (
    session_id TEXT NOT NULL REFERENCES sessions(id),
    epoch TEXT NOT NULL,
    base TEXT NOT NULL,
    cycle_id TEXT UNIQUE,
    completed_at TEXT,
    PRIMARY KEY(session_id,epoch)
  );
  CREATE TABLE IF NOT EXISTS pull_requests (
    id TEXT PRIMARY KEY,
    session_id TEXT,
    repository TEXT,
    branch TEXT,
    title TEXT,
    url TEXT,
    status TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
`)
