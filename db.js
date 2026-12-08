const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

// DB_PATH=":memory:" gives a throw-away database (used by the automated tests)
const inMemory = process.env.DB_PATH === ':memory:';
const dbPath = inMemory ? ':memory:' : path.resolve(process.env.DB_PATH || path.join(__dirname, 'data', 'helpigo.db'));
if (!inMemory) fs.mkdirSync(path.dirname(dbPath), { recursive: true });

const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  role           TEXT NOT NULL CHECK (role IN ('customer','helper','admin')),
  name           TEXT NOT NULL,
  phone          TEXT NOT NULL UNIQUE,
  email          TEXT UNIQUE,
  area           TEXT,
  password_hash  TEXT NOT NULL,
  payment_method TEXT NOT NULL DEFAULT 'Cash',
  blocked        INTEGER NOT NULL DEFAULT 0,
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS helper_profiles (
  user_id    INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  travel     TEXT NOT NULL DEFAULT '[]',
  nid        TEXT NOT NULL,
  nid_front  TEXT,
  nid_back   TEXT,
  photo      TEXT,
  verified   INTEGER NOT NULL DEFAULT 0,
  available  INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS addresses (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label    TEXT NOT NULL,
  line     TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tasks (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id    INTEGER NOT NULL REFERENCES users(id),
  helper_id      INTEGER REFERENCES users(id),
  service        TEXT NOT NULL,
  pickup         TEXT NOT NULL,
  dropoff        TEXT NOT NULL,
  area           TEXT,
  km             REAL NOT NULL,
  vehicle        TEXT NOT NULL,
  notes          TEXT,
  urgent         INTEGER NOT NULL DEFAULT 0,
  status         TEXT NOT NULL DEFAULT 'posted'
                 CHECK (status IN ('posted','accepted','pickup','delivery','completed','cancelled')),
  shopping_est   INTEGER NOT NULL DEFAULT 0,
  shopping_actual INTEGER,
  service_fee    INTEGER NOT NULL,
  distance_fee   INTEGER NOT NULL,
  transport_est  INTEGER NOT NULL,
  transport_fee  INTEGER NOT NULL,
  platform_fee   INTEGER NOT NULL,
  helper_earning INTEGER NOT NULL,
  payment_method TEXT NOT NULL DEFAULT 'Cash',
  receipt        TEXT,
  receipt_name   TEXT,
  rating         INTEGER CHECK (rating BETWEEN 1 AND 5),
  review         TEXT,
  created_at     TEXT NOT NULL DEFAULT (datetime('now')),
  accepted_at    TEXT,
  completed_at   TEXT,
  cancelled_at   TEXT
);
CREATE INDEX IF NOT EXISTS idx_tasks_customer ON tasks(customer_id, status);
CREATE INDEX IF NOT EXISTS idx_tasks_helper   ON tasks(helper_id, status);
CREATE INDEX IF NOT EXISTS idx_tasks_open     ON tasks(status, created_at);

CREATE TABLE IF NOT EXISTS task_rejections (
  task_id   INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  helper_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (task_id, helper_id)
);

CREATE TABLE IF NOT EXISTS expenses (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id    INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  amount     INTEGER NOT NULL,
  note       TEXT,
  status     TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','declined')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS notifications (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title      TEXT NOT NULL,
  body       TEXT NOT NULL,
  is_read    INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`);

/* ---------- Migrations for databases created by an older version ---------- */
const hasColumn = (table, column) =>
  db.prepare(`PRAGMA table_info(${table})`).all().some(c => c.name === column);

if (!hasColumn('users', 'blocked')) {
  db.exec('ALTER TABLE users ADD COLUMN blocked INTEGER NOT NULL DEFAULT 0');
}

module.exports = db;
