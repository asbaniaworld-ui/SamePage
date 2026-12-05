import json
import os
import socket
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))


class IntegratedFlowTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        os.environ["DATABASE_PATH"] = str(Path(cls.tmp.name) / "samepage.sqlite3")
        os.environ["APP_SESSION_SECRET"] = "test-secret"
        os.environ["SAMEPAGE_TEST_MODEL"] = "1"
        os.environ["DEEPSEEK_API_KEY"] = ""
        os.environ["ZHIHU_ACCESS_SECRET"] = ""
        os.environ["SAMEPAGE_SAMPLE_DATA"] = "0"
        from backend.main import serve
        cls.server = serve("127.0.0.1", 0)
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.base = f"http://127.0.0.1:{cls.server.server_address[1]}"

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join(timeout=3)
        cls.tmp.cleanup()

    def request(self, method, path, data=None, cookie=""):
        headers = {}
        body = None
        if data is not None:
            body = json.dumps(data, ensure_ascii=False).encode("utf-8")
            headers["Content-Type"] = "application/json"
        if cookie:
            headers["Cookie"] = cookie
        request = urllib.request.Request(self.base + path, data=body, headers=headers, method=method)
        with urllib.request.urlopen(request, timeout=10) as response:
            raw = response.read().decode("utf-8")
            cookie_out = response.headers.get("Set-Cookie", "")
            parsed = raw
            if path != "/api/companion/chat" and (raw.startswith("{") or raw.startswith("[")):
                parsed = json.loads(raw)
            return response.status, parsed, cookie_out

    def session(self):
        status, payload, cookie = self.request("GET", "/api/state")
        self.assertEqual(status, 200)
        token = cookie.split(";", 1)[0]
        return token, payload

    def test_reading_chat_note_journal_and_isolation(self):
        page = urllib.request.urlopen(self.base + "/", timeout=10)
        html = page.read().decode("utf-8")
        self.assertIn("即聊即记", html)
        self.assertIn("浏览库", html)
        self.assertIn("日记库", html)

        cookie_a, state = self.session()
        self.assertTrue(state["model"]["test_mode"])
        self.assertFalse(state["zhihu"]["configured"])
        cookie_b, _ = self.session()

        _, history, _ = self.request("POST", "/api/history", {
            "id": "article-live", "content_id": "article-live", "title": "一盏灯", "author": "演示",
            "excerpt": "留一小块看得见的地方。", "platform": "demo", "isDemo": False,
        }, cookie_a)
        self.assertTrue(history["ok"])

        _, chat, _ = self.request("POST", "/api/chat", {
            "text": "帮我记一下：我喜欢他把灯留到很晚。",
            "session_id": "session-live",
            "context": {"title": "一盏灯", "content_id": "article-live", "excerpt": "留一小块看得见的地方。", "selected_text": "看得见的地方", "is_demo": False},
        }, cookie_a)
        self.assertTrue(chat["save_note"])
        self.assertIn("测试模型", chat["assistant"]["content"])
        self.assertIn("已按原话记下", chat["assistant"]["content"])
        self.assertIn("S07", chat["decision"]["strategy"])
        self.assertEqual(chat["intent"][0], "记录需求")
        self.assertEqual(chat["decision"]["record_action"], "save")

        _, library, _ = self.request("GET", "/api/library", cookie=cookie_a)
        self.assertTrue(any(item["id"] == "article-live" for item in library["articles"]))
        note = next(item for item in library["notes"] if "灯" in item["text"])
        self.assertEqual(note["text"], "我喜欢他把灯留到很晚")
        self.assertEqual(note["article"], "article-live")

        _, conversations, _ = self.request("GET", "/api/conversations", cookie=cookie_a)
        conversation = next(item for item in conversations["conversations"] if item["sessionId"] == "session-live")
        self.assertEqual(conversation["source"]["id"], "article-live")
        self.assertEqual([item["role"] for item in conversation["messages"]], ["user", "assistant"])
        self.assertTrue(all(item["createdAt"] for item in conversation["messages"]))
        _, other_conversations, _ = self.request("GET", "/api/conversations", cookie=cookie_b)
        self.assertEqual(other_conversations["conversations"], [])

        _, empty, _ = self.request("GET", "/api/library", cookie=cookie_b)
        self.assertEqual(empty["notes"], [])
        self.assertEqual(empty["articles"], [])

        journal_conversation = {
            "type": "journal-conversation", "sessionId": "journal-session-live",
            "messages": [{"role": "user", "content": "我想把灯亮着的那一刻写下来。"},
                         {"role": "assistant", "content": "那一刻什么最让你记得？"}],
        }
        _, journal, _ = self.request("POST", "/api/journals", {
            "id": "journal-live", "title": "灯还亮着", "text": note["text"], "sources": [note["id"]], "date": note["date"],
            "sourceRefs": [journal_conversation],
        }, cookie_a)
        self.assertTrue(journal["ok"])
        _, journals, _ = self.request("GET", "/api/journals", cookie=cookie_b)
        self.assertEqual(journals["journals"], [])
        _, own_journals, _ = self.request("GET", "/api/journals", cookie=cookie_a)
        self.assertEqual(own_journals["journals"][0]["title"], "灯还亮着")
        self.assertEqual(own_journals["journals"][0]["sourceRefs"], [journal_conversation])
        self.assertEqual(own_journals["journals"][0]["sources"], [note["id"]])

        _, generated, _ = self.request("POST", "/api/journal/generate", {
            "notes": [{"id": note["id"], "text": note["text"]}],
            "conversations": [],
            "transcript": [{"id": "t1", "role": "user", "content": "我想把灯留下。"}],
        }, cookie_a)
        self.assertTrue(generated["title"].startswith("[测试模型]"))
        self.assertIn("我想把灯留下", generated["body"])

        for selected in (
            {"notes": [{"id": note["id"], "text": note["text"]}], "conversations": []},
            {"notes": [], "conversations": [conversation]},
        ):
            _, direct, _ = self.request("POST", "/api/journal/generate", {
                **selected, "transcript": [],
            }, cookie_a)
            self.assertIn("灯", direct["body"])

        _, stream, _ = self.request("POST", "/api/companion/chat", {
            "intent": "message",
            "notes": [{"text": note["text"]}],
            "history": [],
            "message": "再聊聊这句。",
        }, cookie_a)
        self.assertIn("测试模型", stream)
        self.assertIn("done", stream)

        self.request("DELETE", "/api/notes/" + note["id"], cookie=cookie_a)
        _, after_delete, _ = self.request("GET", "/api/notes", cookie=cookie_a)
        self.assertFalse(any(item["id"] == note["id"] for item in after_delete["notes"]))
        _, journal_after, _ = self.request("GET", "/api/journals", cookie=cookie_a)
        self.assertEqual(journal_after["journals"][0]["text"], note["text"])

        _, refused, _ = self.request("POST", "/api/chat", {
            "text": "这段不用帮我记。",
            "session_id": "session-live",
            "context": {"title": "一盏灯", "content_id": "article-live"},
        }, cookie_a)
        self.assertFalse(refused["save_note"])
        self.assertEqual(refused["decision"]["record_action"], "none")

        _, edited, _ = self.request("POST", "/api/journal/edit", {
            "journal_id": "journal-live",
            "title": "灯还亮着",
            "content": "第一段还在。\n\n第二段要删。\n\n第三段留下。",
            "instruction": "把第二段删掉。",
            "notes": [{"id": note["id"], "text": note["text"]}],
        }, cookie_a)
        self.assertNotIn("第二段要删", edited["body"])
        self.assertNotIn("删掉", edited["body"])
        self.assertEqual(edited["version"], 2)
        _, journals_after_edit, _ = self.request("GET", "/api/journals", cookie=cookie_a)
        self.assertEqual(journals_after_edit["journals"][0]["text"], edited["body"])
        _, notes_after_edit, _ = self.request("GET", "/api/notes", cookie=cookie_a)
        self.assertFalse(any(item["id"] == note["id"] for item in notes_after_edit["notes"]))
        _, restored, _ = self.request("POST", "/api/journals/journal-live/restore", {"version": edited["version"]}, cookie_a)
        self.assertIn("第二段要删", restored["text"])
        _, notes_after_restore, _ = self.request("GET", "/api/notes", cookie=cookie_a)
        self.assertFalse(any(item["id"] == note["id"] for item in notes_after_restore["notes"]))

    def test_chat_sends_the_first_line_before_the_rest(self):
        os.environ["SAMEPAGE_STREAM_PAUSE"] = "1"
        try:
            cookie, _ = self.session()
            host, port = self.server.server_address
            payload = json.dumps({
                "intent": "message", "notes": [], "history": [], "message": "你好",
            }, ensure_ascii=False).encode("utf-8")
            header = (
                f"POST /api/companion/chat HTTP/1.1\r\nHost: {host}:{port}\r\n"
                "Content-Type: application/json\r\n"
                f"Content-Length: {len(payload)}\r\nCookie: {cookie}\r\nConnection: close\r\n\r\n"
            ).encode("ascii")
            sock = socket.create_connection((host, port), timeout=5)
            sock.settimeout(2)
            try:
                sock.sendall(header + payload)
                received = b""
                while b"\n" not in received.split(b"\r\n\r\n", 1)[-1]:
                    piece = sock.recv(4096)
                    self.assertTrue(piece)
                    received += piece
                body = received.split(b"\r\n\r\n", 1)[-1]
                self.assertIn("我在".encode(), body)
                self.assertNotIn("慢慢说".encode(), body)
                rest = b""
                while True:
                    try:
                        piece = sock.recv(4096)
                    except socket.timeout:
                        break
                    if not piece:
                        break
                    rest += piece
                self.assertIn("慢慢说".encode(), rest)
                self.assertNotIn(b"Content-Length", received.split(b"\r\n\r\n", 1)[0])
            finally:
                sock.close()
        finally:
            os.environ.pop("SAMEPAGE_STREAM_PAUSE", None)

    def test_bad_chat_payload_names_the_error(self):
        cookie, _ = self.session()
        with self.assertRaises(urllib.error.HTTPError) as caught:
            self.request("POST", "/api/companion/chat", {"intent": "message"}, cookie)
        self.assertEqual(caught.exception.code, 400)
        self.assertIn("对话内容格式有误", caught.exception.read().decode("utf-8"))

    def test_new_server_keeps_records_and_demo_can_be_cleared(self):
        cookie, _ = self.session()
        self.request("POST", "/api/notes", {"id": "note-real", "text": "这是我自己的话", "article": "article-live"}, cookie)
        self.request("POST", "/api/demo/seed", {}, cookie)
        _, seeded, _ = self.request("GET", "/api/library", cookie=cookie)
        self.assertTrue(any(item["isDemo"] for item in seeded["notes"]))
        self.assertTrue(any(item["id"] == "note-real" for item in seeded["notes"]))
        from backend.main import serve
        restarted = serve("127.0.0.1", 0)
        thread = threading.Thread(target=restarted.serve_forever, daemon=True)
        thread.start()
        original = self.base
        self.base = f"http://127.0.0.1:{restarted.server_address[1]}"
        try:
            _, kept, _ = self.request("GET", "/api/library", cookie=cookie)
            self.assertTrue(any(item["id"] == "note-real" for item in kept["notes"]))
            _, cleared, _ = self.request("DELETE", "/api/demo", cookie=cookie)
            self.assertTrue(any(item["id"] == "note-real" for item in cleared["notes"]))
            self.assertFalse(any(item["isDemo"] for item in cleared["notes"]))
        finally:
            self.base = original
            restarted.shutdown()
            restarted.server_close()
            thread.join(timeout=3)


if __name__ == "__main__":
    unittest.main()
