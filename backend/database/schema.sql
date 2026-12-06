CREATE TABLE IF NOT EXISTS preferences(
  user_id TEXT PRIMARY KEY,
  tone TEXT,
  reply_length TEXT,
  follow_up_frequency TEXT,
  memory_permission INTEGER,
  reading_interests TEXT DEFAULT '',
  note_assist_permission INTEGER DEFAULT 0,
  demo_loaded INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS messages(
  id TEXT PRIMARY KEY,
  user_id TEXT,
  role TEXT,
  content TEXT,
  session_id TEXT,
  content_id TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS notes(
  note_id TEXT,
  user_id TEXT,
  content_id TEXT,
  source_message_ids TEXT,
  original_text TEXT,
  note_text TEXT,
  record_mode TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  memory_permission INTEGER,
  content_url TEXT DEFAULT '',
  content_title TEXT DEFAULT '',
  entry_date TEXT DEFAULT '',
  entry_time TEXT DEFAULT '',
  is_demo INTEGER DEFAULT 0,
  highlight_id TEXT DEFAULT '',
  anchor_offset INTEGER,
  PRIMARY KEY (user_id, note_id)
);
CREATE TABLE IF NOT EXISTS memories(
  id TEXT PRIMARY KEY,
  user_id TEXT,
  text TEXT,
  memory_permission INTEGER DEFAULT 1
);
CREATE TABLE IF NOT EXISTS decisions(
  id TEXT PRIMARY KEY,
  user_id TEXT,
  message_id TEXT,
  session_id TEXT,
  decision_json TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS reading_history(
  id TEXT,
  user_id TEXT,
  content_id TEXT,
  title TEXT,
  author TEXT,
  source_type TEXT,
  excerpt TEXT,
  url TEXT,
  opened_at TEXT,
  entry_date TEXT,
  entry_time TEXT,
  capture_mode TEXT,
  is_demo INTEGER DEFAULT 0,
  platform TEXT,
  PRIMARY KEY (user_id, id)
);
CREATE TABLE IF NOT EXISTS journals(
  journal_id TEXT,
  user_id TEXT,
  entry_date TEXT,
  entry_time TEXT,
  title TEXT,
  content TEXT,
  source_note_ids TEXT,
  source_refs TEXT,
  status TEXT,
  is_demo INTEGER DEFAULT 0,
  has_demo_sources INTEGER DEFAULT 0,
  memory_permission INTEGER DEFAULT 0,
  created_at TEXT,
  updated_at TEXT,
  PRIMARY KEY (user_id, journal_id)
);
CREATE TABLE IF NOT EXISTS journal_versions(
  id TEXT PRIMARY KEY,
  user_id TEXT,
  journal_id TEXT,
  version INTEGER,
  title TEXT,
  content TEXT,
  instruction TEXT,
  created_at TEXT
);
CREATE INDEX IF NOT EXISTS messages_by_session ON messages(user_id, session_id, created_at);
CREATE INDEX IF NOT EXISTS notes_by_user ON notes(user_id, created_at);
CREATE INDEX IF NOT EXISTS history_by_user ON reading_history(user_id, opened_at);
CREATE INDEX IF NOT EXISTS journals_by_user ON journals(user_id, entry_date);
