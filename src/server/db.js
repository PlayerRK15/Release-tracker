import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const dataDir = process.env.DATA_DIR || path.resolve(process.cwd(), "data");
const uploadDir = path.join(dataDir, "uploads");

fs.mkdirSync(uploadDir, { recursive: true });

const db = new DatabaseSync(path.join(dataDir, "release-tracker.db"));
db.exec("PRAGMA journal_mode = WAL;");
db.exec("PRAGMA foreign_keys = ON;");

db.exec(`
CREATE TABLE IF NOT EXISTS software (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  icon TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL DEFAULT '',
  archived INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS release (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  software_id INTEGER NOT NULL,
  version TEXT NOT NULL,
  released_at TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '[]',
  internal_notes TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'draft',
  published_at TEXT,
  created_by INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(software_id, version),
  FOREIGN KEY (software_id) REFERENCES software(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS artifact (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  release_id INTEGER NOT NULL,
  platform TEXT NOT NULL,
  arch TEXT NOT NULL DEFAULT 'universal',
  label TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL,
  size_bytes INTEGER,
  sha256 TEXT NOT NULL DEFAULT '',
  sort INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (release_id) REFERENCES release(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS publisher (
  userid INTEGER PRIMARY KEY,
  added_by INTEGER NOT NULL,
  added_at TEXT NOT NULL
);
`);

const releaseColumns = db.prepare("PRAGMA table_info(release)").all().map((col) => col.name);
if (!releaseColumns.includes("internal_notes")) {
  db.exec("ALTER TABLE release ADD COLUMN internal_notes TEXT NOT NULL DEFAULT '[]'");
}

export function nowIso() {
  return new Date().toISOString();
}

export function getDataDir() {
  return dataDir;
}

export function getUploadDir() {
  return uploadDir;
}

export function closeDb() {
  db.close();
}

export { db };
