import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';

const DB_PATH = path.join(process.cwd(), 'data', 'field-command.db');

let db: Database.Database | null = null;

export function getDb(): Database.Database {
  if (db) return db;

  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  initSchema(db);
  runMigrations(db);
  return db;
}

function initSchema(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS jobs (
      id TEXT PRIMARY KEY,
      client_name TEXT NOT NULL,
      job_site_address TEXT NOT NULL,
      project_type TEXT NOT NULL,
      project_id TEXT NOT NULL,
      is_active INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS crew_members (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      labor_code TEXT NOT NULL DEFAULT 'GL',
      rate REAL,
      per_diem_eligible INTEGER DEFAULT 0,
      signature_data TEXT,
      phone TEXT,
      is_active INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS labor_codes (
      code TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      default_rate REAL NOT NULL DEFAULT 0,
      hierarchy INTEGER NOT NULL DEFAULT 99
    );

    CREATE TABLE IF NOT EXISTS lineup_entries (
      id TEXT PRIMARY KEY,
      job_id TEXT NOT NULL REFERENCES jobs(id),
      crew_member_id TEXT NOT NULL REFERENCES crew_members(id),
      date TEXT NOT NULL,
      checked_in INTEGER DEFAULT 0,
      clock_in TEXT,
      clock_out TEXT,
      supervisor_id TEXT REFERENCES crew_members(id),
      lunch_minutes INTEGER DEFAULT 30,
      per_diem INTEGER DEFAULT 0,
      override_on_time INTEGER DEFAULT 0,
      notes TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      UNIQUE(job_id, crew_member_id, date)
    );

    CREATE TABLE IF NOT EXISTS invoices (
      id TEXT PRIMARY KEY,
      job_id TEXT NOT NULL REFERENCES jobs(id),
      invoice_number TEXT NOT NULL,
      date_from TEXT NOT NULL,
      date_to TEXT NOT NULL,
      subtotal REAL NOT NULL DEFAULT 0,
      total REAL NOT NULL DEFAULT 0,
      notes TEXT,
      status TEXT DEFAULT 'draft',
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS invoice_line_items (
      id TEXT PRIMARY KEY,
      invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
      crew_member_id TEXT NOT NULL REFERENCES crew_members(id),
      description TEXT NOT NULL,
      regular_hours REAL DEFAULT 0,
      overtime_hours REAL DEFAULT 0,
      rate REAL NOT NULL DEFAULT 0,
      ot_rate REAL NOT NULL DEFAULT 0,
      per_diem_days INTEGER DEFAULT 0,
      per_diem_rate REAL DEFAULT 0,
      lunch_deductions REAL DEFAULT 0,
      line_total REAL NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS job_crew (
      id TEXT PRIMARY KEY,
      job_id TEXT NOT NULL REFERENCES jobs(id),
      crew_member_id TEXT NOT NULL REFERENCES crew_members(id),
      UNIQUE(job_id, crew_member_id)
    );

    CREATE TABLE IF NOT EXISTS crew_sheet_templates (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      file_path TEXT NOT NULL,
      field_mappings TEXT NOT NULL DEFAULT '{}',
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS daily_notes (
      id TEXT PRIMARY KEY,
      job_id TEXT NOT NULL REFERENCES jobs(id),
      date TEXT NOT NULL,
      content TEXT NOT NULL,
      author TEXT DEFAULT 'field',
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS transfer_requests (
      id TEXT PRIMARY KEY,
      job_id TEXT NOT NULL REFERENCES jobs(id),
      crew_member_id TEXT NOT NULL REFERENCES crew_members(id),
      from_supervisor_id TEXT NOT NULL REFERENCES crew_members(id),
      to_supervisor_id TEXT NOT NULL REFERENCES crew_members(id),
      requested_by TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT DEFAULT (datetime('now')),
      resolved_at TEXT
    );

    -- Seed labor codes if empty
    INSERT OR IGNORE INTO labor_codes (code, title, default_rate, hierarchy) VALUES
      ('SPM', 'Senior Project Manager', 95, 1),
      ('PM', 'Project Manager', 85, 2),
      ('APM', 'Assistant Project Manager', 70, 3),
      ('PA', 'Paperwork Admin', 55, 4),
      ('RS', 'Restoration Supervisor', 65, 5),
      ('MM', 'Moisture Mapper', 50, 6),
      ('SL', 'Skilled Labor', 55, 7),
      ('GL', 'General Labor', 40, 8);
  `);
}

function runMigrations(db: Database.Database) {
  // Add template_id column to jobs if it doesn't exist
  const jobCols = db.prepare("PRAGMA table_info(jobs)").all() as Array<{ name: string }>;
  if (!jobCols.find(c => c.name === 'template_id')) {
    db.exec('ALTER TABLE jobs ADD COLUMN template_id TEXT REFERENCES crew_sheet_templates(id)');
  }

  // Add supervisor_id column to job_crew if it doesn't exist
  const jcCols = db.prepare("PRAGMA table_info(job_crew)").all() as Array<{ name: string }>;
  if (!jcCols.find(c => c.name === 'supervisor_id')) {
    db.exec('ALTER TABLE job_crew ADD COLUMN supervisor_id TEXT REFERENCES crew_members(id)');
  }

  // Add per_diem_amount column to lineup_entries if it doesn't exist
  const leCols = db.prepare("PRAGMA table_info(lineup_entries)").all() as Array<{ name: string }>;
  if (!leCols.find(c => c.name === 'per_diem_amount')) {
    db.exec('ALTER TABLE lineup_entries ADD COLUMN per_diem_amount REAL DEFAULT NULL');
  }

  // Migrate per_diem=1 (old boolean) to per_diem=75 (dollar amount)
  // per_diem column now stores dollar amount: 0 = no per diem, >0 = daily rate
  const oldBooleanRows = db.prepare("SELECT COUNT(*) as cnt FROM lineup_entries WHERE per_diem = 1").get() as { cnt: number };
  if (oldBooleanRows.cnt > 0) {
    db.exec("UPDATE lineup_entries SET per_diem = 75 WHERE per_diem = 1");
  }
}
