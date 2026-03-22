import Database from 'better-sqlite3';
import { config } from './config';
import { logger } from './logger';
import fs from 'fs';
import path from 'path';

const dataDir = path.dirname(config.paths.dbFile);
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const db = new Database(config.paths.dbFile);

// Enable WAL mode for better concurrent read performance
db.pragma('journal_mode = WAL');

export function initDb(): void {
  db.exec(`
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
  const row = db.prepare('SELECT 1 FROM connections WHERE profile_url = ?').get(profileUrl);
  return !!row;
}

export function insertConnection(record: ConnectionRecord): void {
  db.prepare(`
    INSERT OR IGNORE INTO connections (profile_url, name, headline, had_note, message_sent)
    VALUES (?, ?, ?, ?, ?)
  `).run(
    record.profileUrl,
    record.name,
    record.headline,
    record.hadNote ? 1 : 0,
    record.messageSent ? 1 : 0
  );
}

export interface RunLog {
  acceptedCount: number;
  messagesSent: number;
  errors: string | null;
  sessionStatus: string;
}

export function insertRunLog(log: RunLog): void {
  db.prepare(`
    INSERT INTO run_logs (accepted_count, messages_sent, errors, session_status)
    VALUES (?, ?, ?, ?)
  `).run(log.acceptedCount, log.messagesSent, log.errors, log.sessionStatus);
}

export function getTodayAcceptedCount(): number {
  const row = db.prepare(`
    SELECT COALESCE(SUM(accepted_count), 0) as total
    FROM run_logs
    WHERE date(run_at) = date('now')
  `).get() as { total: number };
  return row.total;
}

export interface DailyStats {
  accepted: number;
  messagesSent: number;
  skippedWithNotes: number;
  totalConnections: number;
  errors: string[];
}

export function getDailyStats(): DailyStats {
  const runStats = db.prepare(`
    SELECT
      COALESCE(SUM(accepted_count), 0) as accepted,
      COALESCE(SUM(messages_sent), 0) as messages_sent
    FROM run_logs
    WHERE date(run_at) = date('now')
  `).get() as { accepted: number; messages_sent: number };

  const skipped = db.prepare(`
    SELECT COUNT(*) as count FROM connections
    WHERE had_note = 1 AND date(accepted_at) = date('now')
  `).get() as { count: number };

  const total = db.prepare('SELECT COUNT(*) as count FROM connections').get() as { count: number };

  const errorRows = db.prepare(`
    SELECT errors FROM run_logs
    WHERE date(run_at) = date('now') AND errors IS NOT NULL AND errors != ''
  `).all() as { errors: string }[];

  return {
    accepted: runStats.accepted,
    messagesSent: runStats.messages_sent,
    skippedWithNotes: skipped.count,
    totalConnections: total.count,
    errors: errorRows.map(r => r.errors),
  };
}

export function getRecentConnections(limit: number = 20): ConnectionRecord[] {
  const rows = db.prepare(`
    SELECT profile_url, name, headline, had_note, message_sent
    FROM connections ORDER BY accepted_at DESC LIMIT ?
  `).all(limit) as any[];

  return rows.map(r => ({
    profileUrl: r.profile_url,
    name: r.name,
    headline: r.headline,
    hadNote: !!r.had_note,
    messageSent: !!r.message_sent,
  }));
}

export function getStats() {
  return getDailyStats();
}
