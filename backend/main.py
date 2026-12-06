"""One local process serves the desktop UI and both product APIs."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse
import hashlib
import hmac
import json
import mimetypes
import os
import secrets

from backend.agent.companion import handle_chat
from backend.agent.journal import CHAT_ERRORS, JOURNAL_ERRORS, edit_journal, generate_journal, iter_chat
from backend.config import host, port, root, secret_path, test_model, zhihu_secret
from backend.database.connection import init_db
from backend.services import llm, store, suggest, zhihu

STATIC = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".svg": "image/svg+xml",
}


def session_secret():
    configured = os.getenv("APP_SESSION_SECRET")
    if configured:
        return configured
    return secret_path().read_text(encoding="utf-8").strip()


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def current_user(self):
        if getattr(self, "_user_id", None):
            return self._user_id
        raw = ""
        for part in (self.headers.get("Cookie") or "").split(";"):
            name, _, value = part.strip().partition("=")
            if name == "samepage_session":
                raw = value
        sid, _, signature = raw.rpartition(".")
        expected = hmac.new(session_secret().encode(), sid.encode(), hashlib.sha256).hexdigest() if sid else ""
        if sid and hmac.compare_digest(signature, expected):
            self._user_id = sid
        else:
            sid = secrets.token_hex(24)
            signature = hmac.new(session_secret().encode(), sid.encode(), hashlib.sha256).hexdigest()
            self._user_id = sid
            self._new_cookie = f"samepage_session={sid}.{signature}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000"
        store.ensure_user(self._user_id)
        return self._user_id

    def send_json(self, payload, status=200):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        if getattr(self, "_new_cookie", None):
            self.send_header("Set-Cookie", self._new_cookie)
        self.end_headers()
        self.wfile.write(body)

    def read_json(self, limit=700000):
        length = int(self.headers.get("Content-Length") or 0)
        if length > limit:
            raise ValueError("large")
        raw = self.rfile.read(length) if length else b"{}"
        return json.loads(raw.decode("utf-8") or "{}")

    def do_GET(self):
        path = urlparse(self.path).path
        user_id = self.current_user()
        if path == "/health":
            self.send_json({"ok": True})
            return
        if path == "/api/state":
            prefs = store.preferences(user_id)
            self.send_json({
                "preferences": prefs,
                "model": {"configured": llm.configured(), "model": os.getenv("DEEPSEEK_MODEL", "deepseek-chat"), "test_mode": test_model()},
                "zhihu": {"configured": bool(zhihu_secret())},
            })
            return
        if path == "/api/library":
            self.send_json(store.library(user_id))
            return
        if path == "/api/notes":
            self.send_json({"notes": store.library(user_id)["notes"]})
            return
        if path == "/api/history":
            self.send_json({"articles": store.library(user_id)["articles"]})
            return
        if path == "/api/journals":
            self.send_json({"journals": store.library(user_id)["journals"]})
            return
        if path.startswith("/api/journals/") and path.endswith("/versions"):
            journal_id = path.strip("/").split("/")[-2]
            self.send_json({"versions": store.journal_versions(user_id, journal_id)})
            return
        if path == "/api/conversations":
            self.send_json(store.conversations(user_id))
            return
        if path.startswith("/api/messages"):
            content_id = ""
            query = urlparse(self.path).query
            for part in query.split("&"):
                key, _, value = part.partition("=")
                if key == "content_id":
                    content_id = value
            self.send_json({"messages": store.messages_for_content(user_id, content_id)})
            return
        self._static(path)

    def do_POST(self):
        path = urlparse(self.path).path
        user_id = self.current_user()
        try:
            data = self.read_json()
        except ValueError:
            self.send_json({"code": "request_too_large", "message": "这次请求太长。"}, 413)
            return
        except json.JSONDecodeError:
            self.send_json({"code": "invalid_request", "message": "请求格式有误。"}, 400)
            return
        if path == "/api/chat":
            status, payload = handle_chat(user_id, data)
            self.send_json(payload, status)
            return
        if path == "/api/notes":
            text = str(data.get("text") or "").strip()
            if not text:
                self.send_json({"error": "没有可保存的内容"}, 400)
                return
            record_mode = data.get("record_mode") or "original"
            highlight_id = str(data.get("highlight_id") or "").strip()
            anchor_offset = data.get("anchor_offset")
            note_id = store.save_note(
                user_id, text, content_id=str(data.get("article") or data.get("content_id") or ""),
                content_url=str(data.get("content_url") or data.get("url") or ""),
                content_title=str(data.get("content_title") or data.get("title") or ""),
                source_message_id=data.get("source_message_id"), record_mode=record_mode,
                note_id=data.get("id") or data.get("note_id"), is_demo=bool(data.get("isDemo") or data.get("is_demo")),
                entry_date=str(data.get("date") or ""), entry_time=str(data.get("time") or ""),
                highlight_id=highlight_id, anchor_offset=anchor_offset,
            )
            saved = store.library(user_id)["notes"]
            linked = next((item for item in saved if item["id"] == note_id), {})
            self.send_json({"ok": True, "note_id": note_id, "note_text": text, "highlight_id": linked.get("highlight_id") or "", "anchor_offset": linked.get("anchor_offset")})
            return
        if path == "/api/history":
            if not str(data.get("title") or "").strip():
                self.send_json({"error": "缺少阅读标题"}, 400)
                return
            history_id = store.upsert_history(user_id, data)
            self.send_json({"ok": True, "id": history_id})
            return
        if path == "/api/journals":
            content = str(data.get("text") or data.get("content") or "").strip()
            if not content:
                self.send_json({"error": "日记正文不能为空"}, 400)
                return
            journal_id = store.save_journal(user_id, data)
            self.send_json({"ok": True, "journal_id": journal_id})
            return
        if path == "/api/preferences/suggest":
            payload = suggest.suggest_preferences(user_id)
            self.send_json(payload, 200 if payload.get("ok") else 503)
            return
        if path == "/api/preferences":
            store.update_preferences(user_id, data)
            self.send_json({"ok": True})
            return
        if path == "/api/zhihu/search":
            query = str(data.get("query") or "").strip()
            if not query or len(query) > 500:
                self.send_json({"ok": False, "code": "INVALID_QUERY", "message": "请输入 1 到 500 个字符的搜索内容。"}, 400)
                return
            try:
                count = int(data.get("count", 5))
            except (TypeError, ValueError):
                count = 5
            result = zhihu.search(query, count)
            self.send_json({"query": query, **result}, 200 if result["ok"] else 503)
            return
        if path == "/api/companion/chat":
            self._stream_chat(data)
            return
        if path == "/api/journal/generate":
            try:
                draft = generate_journal(data)
            except ValueError as exc:
                status, code, message = JOURNAL_ERRORS.get(str(exc), JOURNAL_ERRORS["model_unavailable"])
                self.send_json({"code": code, "message": message}, status)
                return
            self.send_json(draft)
            return
        if path == "/api/journal/edit":
            try:
                edited = edit_journal(data)
            except ValueError as exc:
                status, code, message = JOURNAL_ERRORS.get(str(exc), JOURNAL_ERRORS["model_unavailable"])
                self.send_json({"code": code, "message": message}, status)
                return
            journal_id = str(data.get("journal_id") or "").strip()
            if journal_id and edited.get("changed"):
                edited["version"] = store.add_journal_version(
                    user_id, journal_id, str(data.get("title") or edited.get("title") or ""),
                    str(data.get("content") or ""), str(data.get("instruction") or ""),
                )
                edited["journal_updated"] = store.update_journal(user_id, journal_id, {"title": edited["title"], "text": edited["body"]})
            self.send_json(edited)
            return
        if path.startswith("/api/journals/") and path.endswith("/restore"):
            journal_id = path.strip("/").split("/")[-2]
            try:
                version = int(data.get("version"))
            except (TypeError, ValueError):
                self.send_json({"error": "缺少版本号"}, 400)
                return
            restored = store.restore_journal_version(user_id, journal_id, version)
            if not restored:
                self.send_json({"error": "没有找到这个版本"}, 404)
                return
            self.send_json({"ok": True, **restored})
            return
        if path == "/api/demo/seed":
            self.send_json(store.seed_demo(user_id))
            return
        self.send_json({"error": "not found"}, 404)

    def do_PATCH(self):
        path = urlparse(self.path).path
        user_id = self.current_user()
        if path.startswith("/api/notes/"):
            note_id = path.rsplit("/", 1)[-1]
            try:
                data = self.read_json()
            except (ValueError, json.JSONDecodeError):
                self.send_json({"error": "请求格式有误"}, 400)
                return
            text = str(data.get("text") or "").strip()
            if not text or not store.update_note_text(user_id, note_id, text):
                self.send_json({"error": "没有找到这条随记"}, 404)
                return
            self.send_json({"ok": True, "note_id": note_id, "note_text": text})
            return
        if path.startswith("/api/journals/") and path.count("/") == 3:
            journal_id = path.rsplit("/", 1)[-1]
            try:
                data = self.read_json()
            except (ValueError, json.JSONDecodeError):
                self.send_json({"error": "请求格式有误"}, 400)
                return
            if not store.update_journal(user_id, journal_id, data):
                self.send_json({"error": "没有找到这篇日记"}, 404)
                return
            self.send_json({"ok": True})
            return
        self.send_json({"error": "not found"}, 404)

    def do_DELETE(self):
        path = urlparse(self.path).path
        user_id = self.current_user()
        if path == "/api/demo":
            self.send_json(store.clear_demo(user_id))
            return
        if path.startswith("/api/highlights/"):
            result = store.delete_highlight_note(user_id, path.rsplit("/", 1)[-1])
            if result == "deleted":
                self.send_json({"ok": True, "deleted": True})
            elif result == "protected":
                self.send_json({"ok": False, "deleted": False, "message": "这不是高亮生成的摘录，已保留。"}, 409)
            else:
                self.send_json({"ok": False, "deleted": False, "message": "没有找到对应摘录。"}, 404)
            return
        if path.startswith("/api/notes/"):
            self.send_json({"ok": True, "deleted": store.delete_note(user_id, path.rsplit("/", 1)[-1])})
            return
        if path.startswith("/api/history/"):
            self.send_json({"ok": True, "deleted": store.delete_history(user_id, path.rsplit("/", 1)[-1])})
            return
        if path.startswith("/api/journals/"):
            self.send_json({"ok": True, "deleted": store.delete_journal(user_id, path.rsplit("/", 1)[-1])})
            return
        self.send_json({"error": "not found"}, 404)

    def _stream_chat(self, data):
        try:
            stream = iter_chat(data)
            first = next(stream)
        except StopIteration:
            self.send_json({"code": "model_unavailable", "message": "书友没有返回内容。"}, 502)
            return
        except ValueError as exc:
            status, code, message = CHAT_ERRORS.get(str(exc), CHAT_ERRORS["model_unavailable"])
            self.send_json({"code": code, "message": message}, status)
            return
        self.close_connection = True
        self.send_response(200)
        self.send_header("Content-Type", "application/x-ndjson; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Accel-Buffering", "no")
        if getattr(self, "_new_cookie", None):
            self.send_header("Set-Cookie", self._new_cookie)
        self.end_headers()

        def write_chunk(text):
            self.wfile.write(text.encode("utf-8") if isinstance(text, str) else text)
            self.wfile.flush()

        try:
            write_chunk(first)
            for chunk in stream:
                write_chunk(chunk)
        except ValueError as exc:
            _status, _code, message = CHAT_ERRORS.get(str(exc), CHAT_ERRORS["model_unavailable"])
            write_chunk(json.dumps({"type": "error", "message": message}, ensure_ascii=False) + "\n")
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            stream.close()
            return
        finally:
            stream.close()

    def _static(self, path):
        base = root()
        if path == "/":
            file = (base / "frontend" / "知乎专栏广场.html").resolve()
            allowed = (base / "frontend").resolve()
        elif path in ("/workspace", "/library"):
            file = (base / "frontend" / "index.html").resolve()
            allowed = (base / "frontend").resolve()
        elif path.startswith("/data/demo/"):
            file = (base / path.lstrip("/")).resolve()
            allowed = (base / "data" / "demo").resolve()
        else:
            file = (base / "frontend" / path.lstrip("/")).resolve()
            allowed = (base / "frontend").resolve()
        if not file.is_relative_to(allowed) or not file.is_file():
            self.send_json({"error": "not found"}, 404)
            return
        body = file.read_bytes()
        content_type = STATIC.get(file.suffix.lower(), mimetypes.guess_type(file.name)[0] or "application/octet-stream")
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        if getattr(self, "_new_cookie", None):
            self.send_header("Set-Cookie", self._new_cookie)
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, fmt, *args):
        return


def serve(bind_host=None, bind_port=None):
    init_db()
    server = ThreadingHTTPServer((bind_host or host(), 0 if bind_port == 0 else (bind_port if bind_port is not None else port())), Handler)
    return server


def main():
    server = serve()
    print(f"SamePage running at http://{server.server_address[0]}:{server.server_address[1]}/")
    server.serve_forever()


if __name__ == "__main__":
    main()
