import Database from "better-sqlite3";
import path from "path";
import fs from "fs";

// Writable DB location. Defaults to ./data (local dev); on a hosted platform
// set DATA_DIR to a persistent-volume mount (e.g. /var/data on Render, /data
// on Fly) so proposals, audit, and learn state survive restarts.
const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), "data");
export const DB_PATH = path.join(DATA_DIR, "sdal.db");

function ensureDir() {
  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

// Cache connections across hot reloads in dev.
const g = globalThis as unknown as {
  __sdal_db?: Database.Database;
};

export function getDb(): Database.Database {
  if (!g.__sdal_db) {
    ensureDir();
    const db = new Database(DB_PATH);
    db.pragma("journal_mode = WAL");
    db.pragma("foreign_keys = ON");
    g.__sdal_db = db;
  }
  return g.__sdal_db;
}

// A fresh read-only connection for the run_sql analytics tool (§7 guards).
export function getReadOnlyDb(): Database.Database {
  ensureDir();
  const db = new Database(DB_PATH, { readonly: true, fileMustExist: true });
  db.pragma("query_only = ON");
  return db;
}

export function dbExists(): boolean {
  return fs.existsSync(DB_PATH);
}

// Canonical "now" for the demo, frozen at seed time (§5.2) so hour-based
// fields stay sensible regardless of when the demo is viewed.
export function getNow(db: Database.Database = getDb()): Date {
  try {
    const row = db
      .prepare("SELECT value FROM app_meta WHERE key = 'seed_now'")
      .get() as { value: string } | undefined;
    if (row) return new Date(row.value);
  } catch {
    // table may not exist before first seed
  }
  return new Date();
}
