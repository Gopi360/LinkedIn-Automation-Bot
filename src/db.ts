import initSqlJs, { type Database as SqlJsDatabase } from 'sql.js';
import { config } from './config';
import { logger } from './logger';
import fs from 'fs';
import path from 'path';

const dataDir = path.dirname(config.paths.dbFile);
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

let db: SqlJsDatabase;

function saveDb(): void {
  const data = db.export();
  fs.writeFileSync(config.paths.dbFile, Buffer.from(data));
}

// Must be called before any DB operation
export async function initDb(): Promise<void> {
  const SQL = await initSqlJs();

  if (fs.existsSync(config.paths.dbFile)) {
    const buffer = fs.readFileSync(config.paths.dbFile);
    db = new SQL.Database(buffer);
  } else {
    db = new SQL.Database();
  }

  db.run(`
    CREATE TABLE IF NOT EXISTS connections (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      profile_url TEXT UNIQUE,
      name TEXT,
      headline TEXT,
      had_note INTEGER DEFAULT 0,
      message_sent INTEGER DEFAULT 0,
      accepted_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS run_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      run_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      accepted_count INTEGER DEFAULT 0,
      messages_sent INTEGER DEFAULT 0,
      errors TEXT,
      session_status TEXT
    );
  `);
  saveDb();
  logger.info('Database initialized');
}

export interface ConnectionRecord {
  profileUrl: string;
  name: string | null;
  headline: string | null;
  hadNote: boolean;
  messageSent: boolean;
}

export function isAlreadyProcessed(profileUrl: string): boolean {
  const stmt = db.prepare('SELECT 1 FROM connections WHERE profile_url = ?');
  stmt.bind([profileUrl]);
  const hasRow = stmt.step();
  stmt.free();
  return hasRow;
}

export function insertConnection(record: ConnectionRecord): void {
  db.run(
    `INSERT OR IGNORE INTO connections (profile_url, name, headline, had_note, message_sent)
     VALUES (?, ?, ?, ?, ?)`,
    [
      record.profileUrl,
      record.name,
      record.headline,
      record.hadNote ? 1 : 0,
      record.messageSent ? 1 : 0,
    ]
  );
  saveDb();
}

export interface RunLog {
  acceptedCount: number;
  messagesSent: number;
  errors: string | null;
  sessionStatus: string;
}

export function insertRunLog(log: RunLog): void {
  db.run(
    `INSERT INTO run_logs (accepted_count, messages_sent, errors, session_status)
     VALUES (?, ?, ?, ?)`,
    [log.acceptedCount, log.messagesSent, log.errors, log.sessionStatus]
  );
  saveDb();
}

export function getTodayAcceptedCount(): number {
  const stmt = db.prepare(`
    SELECT COALESCE(SUM(accepted_count), 0) as total
    FROM run_logs
    WHERE date(run_at) = date('now')
  `);
  stmt.step();
  const row = stmt.getAsObject();
  stmt.free();
  return (row.total as number) || 0;
}

export interface DailyStats {
  accepted: number;
  messagesSent: number;
  skippedWithNotes: number;
  totalConnections: number;
  errors: string[];
}

export function getDailyStats(): DailyStats {
  const runStmt = db.prepare(`
    SELECT
      COALESCE(SUM(accepted_count), 0) as accepted,
      COALESCE(SUM(messages_sent), 0) as messages_sent
    FROM run_logs
    WHERE date(run_at) = date('now')
  `);
  runStmt.step();
  const runStats = runStmt.getAsObject() as { accepted: number; messages_sent: number };
  runStmt.free();

  const skipStmt = db.prepare(`
    SELECT COUNT(*) as count FROM connections
    WHERE had_note = 1 AND date(accepted_at) = date('now')
  `);
  skipStmt.step();
  const skipped = skipStmt.getAsObject() as { count: number };
  skipStmt.free();

  const totalStmt = db.prepare('SELECT COUNT(*) as count FROM connections');
  totalStmt.step();
  const total = totalStmt.getAsObject() as { count: number };
  totalStmt.free();

  const errorStmt = db.prepare(`
    SELECT errors FROM run_logs
    WHERE date(run_at) = date('now') AND errors IS NOT NULL AND errors != ''
  `);
  const errors: string[] = [];
  while (errorStmt.step()) {
    const row = errorStmt.getAsObject() as { errors: string };
    errors.push(row.errors);
  }
  errorStmt.free();

  return {
    accepted: runStats.accepted || 0,
    messagesSent: runStats.messages_sent || 0,
    skippedWithNotes: skipped.count || 0,
    totalConnections: total.count || 0,
    errors,
  };
}

export function getRecentConnections(limit: number = 20): ConnectionRecord[] {
  const stmt = db.prepare(`
    SELECT profile_url, name, headline, had_note, message_sent
    FROM connections ORDER BY accepted_at DESC LIMIT ?
  `);
  stmt.bind([limit]);
  const rows: ConnectionRecord[] = [];
  while (stmt.step()) {
    const r = stmt.getAsObject() as any;
    rows.push({
      profileUrl: r.profile_url,
      name: r.name,
      headline: r.headline,
      hadNote: !!r.had_note,
      messageSent: !!r.message_sent,
    });
  }
  stmt.free();
  return rows;
}

export function getStats() {
  return getDailyStats();
}
