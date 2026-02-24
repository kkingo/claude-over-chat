import Database from "better-sqlite3";
import { join } from "path";

let db;

export function initDb(dbPath) {
  db = new Database(dbPath || join(process.cwd(), "sessions.db"));
  db.pragma("journal_mode = WAL");
  db.exec(`
    CREATE TABLE IF NOT EXISTS sessions (
      user_id INTEGER PRIMARY KEY,
      session_id TEXT,
      work_dir TEXT NOT NULL DEFAULT '/root/ai-space',
      model TEXT,
      total_cost_usd REAL NOT NULL DEFAULT 0,
      total_input_tokens INTEGER NOT NULL DEFAULT 0,
      total_output_tokens INTEGER NOT NULL DEFAULT 0,
      total_turns INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL DEFAULT (unixepoch()),
      last_activity INTEGER NOT NULL DEFAULT (unixepoch())
    )
  `);
  return db;
}

export function getSession(userId) {
  return db
    .prepare("SELECT * FROM sessions WHERE user_id = ?")
    .get(userId);
}

export function saveSession(userId, sessionId, workDir) {
  db.prepare(`
    INSERT INTO sessions (user_id, session_id, work_dir)
    VALUES (?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      session_id = excluded.session_id,
      last_activity = unixepoch()
  `).run(userId, sessionId, workDir || "/root/ai-space");
}

export function updateSessionId(userId, sessionId) {
  db.prepare(`
    UPDATE sessions SET session_id = ?, last_activity = unixepoch()
    WHERE user_id = ?
  `).run(sessionId, userId);
}

export function updateWorkDir(userId, workDir) {
  db.prepare(`
    UPDATE sessions SET work_dir = ?, last_activity = unixepoch()
    WHERE user_id = ?
  `).run(workDir, userId);
}

export function updateModel(userId, model) {
  db.prepare(`
    UPDATE sessions SET model = ?, last_activity = unixepoch()
    WHERE user_id = ?
  `).run(model, userId);
}

export function addUsage(userId, { costUsd = 0, inputTokens = 0, outputTokens = 0, turns = 0 }) {
  db.prepare(`
    UPDATE sessions SET
      total_cost_usd = total_cost_usd + ?,
      total_input_tokens = total_input_tokens + ?,
      total_output_tokens = total_output_tokens + ?,
      total_turns = total_turns + ?,
      last_activity = unixepoch()
    WHERE user_id = ?
  `).run(costUsd, inputTokens, outputTokens, turns, userId);
}

export function resetSession(userId) {
  const session = getSession(userId);
  if (!session) return;
  db.prepare(`
    UPDATE sessions SET
      session_id = NULL,
      total_cost_usd = 0,
      total_input_tokens = 0,
      total_output_tokens = 0,
      total_turns = 0,
      last_activity = unixepoch()
    WHERE user_id = ?
  `).run(userId);
}

export function listRecentSessions() {
  return db
    .prepare("SELECT * FROM sessions ORDER BY last_activity DESC LIMIT 10")
    .all();
}
