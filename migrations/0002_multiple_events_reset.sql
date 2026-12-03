-- ADVERTENCIA: elimina todos los datos de prueba actuales.
-- Ejecutar solo porque se acordó iniciar con D1 limpia.
PRAGMA foreign_keys = OFF;
DROP TABLE IF EXISTS participants;
DROP TABLE IF EXISTS events;
PRAGMA foreign_keys = ON;
CREATE TABLE events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  event_date TEXT,
  budget INTEGER NOT NULL DEFAULT 0,
  code_hash TEXT NOT NULL,
  drawn INTEGER NOT NULL DEFAULT 0 CHECK (drawn IN (0,1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE participants (
  id TEXT PRIMARY KEY,
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  contact TEXT,
  wish TEXT,
  token_hash TEXT NOT NULL UNIQUE,
  assigned_id TEXT REFERENCES participants(id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_participants_event ON participants(event_id);
