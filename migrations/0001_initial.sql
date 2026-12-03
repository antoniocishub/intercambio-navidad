PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY CHECK (id=1), name TEXT NOT NULL, event_date TEXT, budget INTEGER, code_hash TEXT NOT NULL, drawn INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS participants (id TEXT PRIMARY KEY, event_id INTEGER NOT NULL DEFAULT 1 REFERENCES events(id), name TEXT NOT NULL, contact TEXT, wish TEXT, token_hash TEXT NOT NULL UNIQUE, assigned_id TEXT REFERENCES participants(id), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS idx_participants_event ON participants(event_id);
