"""Load marked demo records into the current browser session."""
import json
import sys
from pathlib import Path
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from backend.config import load_env_file, port

if __name__ == "__main__":
    load_env_file()
    url = f"http://127.0.0.1:{port()}/api/demo/seed"
    request = Request(url, data=b"{}", headers={"Content-Type": "application/json"}, method="POST")
    with urlopen(request, timeout=10) as response:
        payload = json.load(response)
    print(f"demo notes: {len(payload.get('notes', []))} journals: {len(payload.get('journals', []))}")
