"""Runtime configuration. Secrets come from the environment or a local .env file."""
from pathlib import Path
import os

ROOT = Path(__file__).resolve().parents[1]


def load_env_file(path=None):
    file = Path(path) if path else ROOT / ".env"
    if not file.is_file():
        return
    for line in file.read_text(encoding="utf-8").splitlines():
        text = line.strip()
        if not text or text.startswith("#") or "=" not in text:
            continue
        key, value = text.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


def root():
    return Path(os.getenv("SAMEPAGE_ROOT", str(ROOT)))


def database_path():
    return Path(os.getenv("DATABASE_PATH", str(root() / "data" / "runtime" / "samepage.sqlite3")))


def secret_path():
    return database_path().parent / ".session-secret"


def host():
    return os.getenv("HOST", "127.0.0.1")


def port():
    return int(os.getenv("PORT", "4180"))


def test_model():
    return os.getenv("SAMEPAGE_TEST_MODEL") == "1"


def deepseek_key():
    return (os.getenv("DEEPSEEK_API_KEY") or "").strip()


def deepseek_model():
    return os.getenv("DEEPSEEK_MODEL", "deepseek-chat")


def journal_model():
    return os.getenv("DEEPSEEK_JOURNAL_MODEL", "deepseek-flash")


def deepseek_base():
    return os.getenv("DEEPSEEK_BASE_URL", "https://api.deepseek.com").rstrip("/")


def zhihu_secret():
    return (os.getenv("ZHIHU_ACCESS_SECRET") or "").strip()
