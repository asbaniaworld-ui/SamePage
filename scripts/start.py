"""Start the local SamePage server."""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from backend.config import load_env_file
from backend.main import main

if __name__ == "__main__":
    load_env_file()
    main()
