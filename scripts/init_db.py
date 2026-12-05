"""Create the local database."""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from backend.config import load_env_file
from backend.database.connection import init_db

if __name__ == "__main__":
    load_env_file()
    init_db()
    print("database ready")
