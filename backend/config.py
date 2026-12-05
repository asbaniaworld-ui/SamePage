"""Runtime configuration. Secrets come from the environment or a local .env file."""
from pathlib import Path
import os

ROOT = Path(__file__).resolve().parents[1]


def env_file_path(path=None):
    """Return the local env file used for runtime-editable credentials."""
    return Path(path) if path else Path(os.getenv("SAMEPAGE_ENV_PATH", str(ROOT / ".env")))


def load_env_file(path=None):
    file = env_file_path(path)
    if not file.is_file():
        return
    for line in file.read_text(encoding="utf-8").splitlines():
        text = line.strip()
        if not text or text.startswith("#") or "=" not in text:
            continue
        key, value = text.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


def update_env_value(key, value, path=None):
    """Update one .env entry without exposing or replacing unrelated settings."""
    if not key or any(char in key for char in "=\r\n"):
        raise ValueError("invalid environment key")
    value = str(value or "").strip()
    if any(char in value for char in "\r\n"):
        raise ValueError("invalid environment value")

    file = env_file_path(path)
    lines = file.read_text(encoding="utf-8").splitlines() if file.is_file() else []
    replacement = f"{key}={value}"
    updated = []
    found = False
    for line in lines:
        text = line.strip()
        if text and not text.startswith("#") and "=" in text and text.split("=", 1)[0].strip() == key:
            if not found and value:
                updated.append(replacement)
            found = True
            continue
        updated.append(line)
    if value and not found:
        updated.append(replacement)

    file.parent.mkdir(parents=True, exist_ok=True)
    file.write_text(("\n".join(updated).rstrip("\n") + "\n") if updated else "", encoding="utf-8")
    if value:
        os.environ[key] = value
    else:
        os.environ.pop(key, None)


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
