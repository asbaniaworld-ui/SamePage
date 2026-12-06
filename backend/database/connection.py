"""SQLite connection and idempotent schema setup."""
from pathlib import Path
import os
import secrets
import sqlite3

from backend.config import database_path, secret_path

SCHEMA_PATH = Path(__file__).with_name("schema.sql")


def init_db():
    path = database_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    with connect() as db:
        db.executescript(SCHEMA_PATH.read_text(encoding="utf-8"))
        _ensure_column(db, "preferences", "demo_loaded", "INTEGER DEFAULT 0")
        _ensure_column(db, "notes", "entry_date", "TEXT DEFAULT ''")
        _ensure_column(db, "notes", "entry_time", "TEXT DEFAULT ''")
        _ensure_column(db, "notes", "is_demo", "INTEGER DEFAULT 0")
        _ensure_column(db, "notes", "highlight_id", "TEXT DEFAULT ''")
        _ensure_column(db, "notes", "anchor_offset", "INTEGER")
        _ensure_column(db, "journals", "memory_permission", "INTEGER DEFAULT 0")
    if not os.getenv("APP_SESSION_SECRET") and not secret_path().exists():
        secret_path().write_text(secrets.token_urlsafe(48), encoding="utf-8")


class _Database:
    def __init__(self, db):
        self.db = db

    def __enter__(self):
        return self.db

    def __exit__(self, exc_type, exc, tb):
        try:
            if exc_type:
                self.db.rollback()
            else:
                self.db.commit()
        finally:
            self.db.close()


def connect():
    database_path().parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(database_path())
    db.row_factory = sqlite3.Row
    return _Database(db)


def _ensure_column(db, table, column, declaration):
    have = {row[1] for row in db.execute(f"PRAGMA table_info({table})")}
    if column not in have:
        db.execute(f"ALTER TABLE {table} ADD COLUMN {column} {declaration}")
