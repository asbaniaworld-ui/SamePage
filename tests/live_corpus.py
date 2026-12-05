"""One-off real-model corpus. Not part of the default unit run."""
import json
import os
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
os.environ["DATABASE_PATH"] = str(Path(tempfile.mkdtemp(prefix="samepage-live-")) / "live.sqlite3")
os.environ["APP_SESSION_SECRET"] = "live-corpus"
os.environ.pop("SAMEPAGE_TEST_MODEL", None)

from backend.config import load_env_file
load_env_file()
if os.environ.get("SAMEPAGE_TEST_MODEL") == "1":
    raise SystemExit("test model is on; refuse to treat it as DeepSeek")

from backend.agent.companion import handle_chat
from backend.agent.journal import edit_journal, generate_journal
from backend.database.connection import init_db
from backend.services import llm, store

init_db()
USER = "live-corpus"


def chat(text, session, context=None):
    _status, payload = handle_chat(USER, {
        "text": text,
        "session_id": session,
        "context": context or {"title": "把一盏灯留给晚归的人", "author": "演示", "content_id": "demo-lamp", "excerpt": "老板总把门边那盏灯开到很晚。", "selected_text": "那盏灯开到很晚", "is_demo": True},
    })
    decision = payload.get("decision") or {}
    return {
        "text": text,
        "intent": decision.get("intent"),
        "intent_source": decision.get("intent_source"),
        "strategy": decision.get("strategy"),
        "save": payload.get("save_note"),
        "provider": payload.get("model_provider"),
        "reply": (payload.get("assistant") or {}).get("content", "")[:180],
        "preferences": decision.get("preference_updates"),
        "memory": [item.get("source") for item in payload.get("related_memories") or []],
    }


def main():
    if not llm.configured() or llm.test_model():
        raise SystemExit("DeepSeek is not configured for this process")
    context = {"title": "把一盏灯留给晚归的人", "author": "演示", "content_id": "demo-lamp", "excerpt": "老板总把门边那盏灯开到很晚。只把台阶照出浅浅的一块。", "selected_text": "那盏灯开到很晚", "is_demo": True}
    report = []
    report.append(chat("说不上来，看着这盏灯，又闷又松一点。", "s-feel", context))
    report.append(chat("我不太同意你的观点。", "s-feel", context))
    report.append(chat("我只是随口说说，不用分析我。", "s-feel", context))
    report.append(chat("我先继续看吧。", "s-feel", context))
    report.append(chat("先别帮我记。", "s-record", context))
    report.append(chat("我其实更在意他自己做决定。", "s-record", context))
    report.append(chat("帮我记一下刚才那个想法。", "s-record", context))
    report.append(chat("不要润色，帮我记一下：我喜欢他把灯留到很晚。", "s-original", context))
    report.append(chat("稍微整理一下，但不要改变我的意思：我喜欢他把灯留到很晚。", "s-light", context))
    report.append(chat("以后回复短一点，别追问。", "s-pref", context))
    saved = chat("我还是会想起灯留到很晚。", "s-memory", context)
    report.append(saved)
    store.save_journal(USER, {"id": "private-j", "title": "私人", "text": "我还是会想起灯留到很晚，但这篇不授权。", "memoryPermission": False})
    blocked = chat("再提一次灯留到很晚。", "s-memory", context)
    report.append({"check": "unauthorized_journal", "memory_sources": blocked["memory"], "reply": blocked["reply"]})
    note = next(item for item in store.library(USER)["notes"] if "灯留到很晚" in item["original_text"])
    try:
        draft = generate_journal({
            "notes": [{"id": note["id"], "text": note["original_text"], "source": {"title": "把一盏灯留给晚归的人", "summary": "灯开到很晚。"}}],
            "conversations": [],
            "transcript": [
                {"id": "u1", "role": "user", "content": "我喜欢他把灯留到很晚。"},
                {"id": "a1", "role": "assistant", "content": "也许这意味着他害怕黑暗。"},
                {"id": "u2", "role": "user", "content": "把第二段删掉。"},
                {"id": "u3", "role": "user", "content": "好"},
            ],
        })
        report.append({"check": "journal", "title": draft["title"], "body": draft["body"][:400]})
    except Exception as exc:
        report.append({"check": "journal", "error": str(exc)})
    try:
        edited = edit_journal({
            "title": "灯",
            "content": "我喜欢他把灯留到很晚。\n\n这件事就停在这里。",
            "instruction": "写得随意一点。",
            "notes": [{"id": note["id"], "text": note["original_text"]}],
        })
        report.append({"check": "style", "changed": edited.get("changed"), "action": edited.get("action"), "body": edited.get("body", "")[:400], "message": edited.get("message")})
    except Exception as exc:
        report.append({"check": "style", "error": str(exc)})
    notes = [{"id": item["id"], "original": item["original_text"], "shown": item["text"], "mode": item["record_mode"]} for item in store.library(USER)["notes"]]
    print(json.dumps({"turns": report, "notes": notes}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
