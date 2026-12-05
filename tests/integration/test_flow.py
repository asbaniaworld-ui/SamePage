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
from unittest.mock import patch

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
        os.environ["SAMEPAGE_ENV_PATH"] = str(Path(cls.tmp.name) / ".env")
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
        self.assertIn("专栏广场", html)
        self.assertIn("如何提升身上能量", html)
        self.assertIn("article-01.html", html)
        self.assertIn("samepage-guide.js", html)
        article_page = urllib.request.urlopen(self.base + "/article-01.html", timeout=10)
        article_html = article_page.read().decode("utf-8")
        self.assertIn("samepage-panel.js", article_html)
        self.assertIn('class="brand" href="/"', article_html)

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
        self.assertIn("已按原话记下", chat["assistant"]["content"])
        self.assertIn("测试模型", chat["assistant"]["content"])
        self.assertNotEqual(chat["assistant"]["content"], "已记进这篇文章的随记了。")
        self.assertEqual(chat["model_provider"], "test-model")
        self.assertIn("S07", chat["decision"]["strategy"])
        self.assertEqual(chat["intent"][0], "记录需求")
        self.assertEqual(chat["decision"]["record_action"], "save")

        _, library, _ = self.request("GET", "/api/library", cookie=cookie_a)
        self.assertTrue(any(item["id"] == "article-live" for item in library["articles"]))
        note = next(item for item in library["notes"] if "灯" in item["text"])
        self.assertEqual(note["text"], "我喜欢他把灯留到很晚")
        self.assertEqual(note["article"], "article-live")

        _, empty, _ = self.request("GET", "/api/library", cookie=cookie_b)
        self.assertEqual(empty["notes"], [])
        self.assertEqual(empty["articles"], [])

        _, journal, _ = self.request("POST", "/api/journals", {
            "id": "journal-live", "title": "灯还亮着", "text": note["text"], "sources": [note["id"]], "date": note["date"],
        }, cookie_a)
        self.assertTrue(journal["ok"])
        _, journals, _ = self.request("GET", "/api/journals", cookie=cookie_b)
        self.assertEqual(journals["journals"], [])
        _, own_journals, _ = self.request("GET", "/api/journals", cookie=cookie_a)
        self.assertEqual(own_journals["journals"][0]["title"], "灯还亮着")
        self.assertEqual(own_journals["journals"][0]["sources"], [note["id"]])

        _, generated, _ = self.request("POST", "/api/journal/generate", {
            "notes": [{"id": note["id"], "text": note["text"]}],
            "conversations": [],
            "transcript": [{"id": "t1", "role": "user", "content": "我想把灯留下。"}],
        }, cookie_a)
        self.assertTrue(generated["title"].startswith("[测试模型]"))
        self.assertIn("我想把灯留下", generated["body"])
        _, journals_after_generate, _ = self.request("GET", "/api/journals", cookie=cookie_a)
        self.assertEqual(len(journals_after_generate["journals"]), 1)

        _, messages_before_daily, _ = self.request("GET", "/api/messages?content_id=article-live", cookie=cookie_a)
        _, stream, _ = self.request("POST", "/api/companion/chat", {
            "intent": "message",
            "notes": [{"text": note["text"]}],
            "history": [],
            "message": "再聊聊这句。",
        }, cookie_a)
        self.assertIn("测试模型", stream)
        self.assertIn("done", stream)
        _, messages_after_daily, _ = self.request("GET", "/api/messages?content_id=article-live", cookie=cookie_a)
        self.assertEqual(
            [item["content"] for item in messages_before_daily["messages"]],
            [item["content"] for item in messages_after_daily["messages"]],
        )
        self.assertNotIn("再聊聊这句。", [item["content"] for item in messages_after_daily["messages"]])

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

    def test_companion_chat_applies_turn_preference_without_saving_it(self):
        cookie, _ = self.session()
        _, result, _ = self.request("POST", "/api/chat", {
            "text": "这次详细一点", "session_id": "turn-preference",
            "context": {"title": "灯", "content_id": "article-1"},
        }, cookie)
        self.assertEqual(result["decision"]["reply_length"], "long")
        self.assertEqual(result["decision"]["preference_updates"]["scope"], "turn")
        _, state, _ = self.request("GET", "/api/state", cookie=cookie)
        self.assertEqual(state["preferences"]["reply_length"], "简短")

    def test_companion_chat_keeps_article_sessions_isolated(self):
        cookie, _ = self.session()
        for text, session, article in [
            ("我喜欢在雨天散步", "article-a-session", "article-a"),
            ("我更喜欢晴天", "article-b-session", "article-b"),
        ]:
            self.request("POST", "/api/chat", {
                "text": text, "session_id": session,
                "context": {"title": article, "content_id": article, "excerpt": article + " 摘要"},
            }, cookie)
        _, a_history, _ = self.request("GET", "/api/messages?content_id=article-a", cookie=cookie)
        _, b_history, _ = self.request("GET", "/api/messages?content_id=article-b", cookie=cookie)
        self.assertEqual([item["content"] for item in a_history["messages"] if item["role"] == "user"], ["我喜欢在雨天散步"])
        self.assertEqual([item["content"] for item in b_history["messages"] if item["role"] == "user"], ["我更喜欢晴天"])

    def test_reading_library_lists_every_opened_article_with_interaction_first(self):
        cookie, _ = self.session()
        for content_id in ("opened-only", "note-article", "chat-article"):
            self.request("POST", "/api/history", {
                "id": content_id, "content_id": content_id, "title": content_id,
                "url": "/article-01.html", "author": "测试作者",
            }, cookie)
        self.request("POST", "/api/notes", {"id": "note-for-library", "text": "留下的随记", "content_id": "note-article"}, cookie)
        self.request("POST", "/api/chat", {
            "text": "这篇文章让我想继续聊", "session_id": "library-chat", "context": {"title": "chat-article", "content_id": "chat-article"},
        }, cookie)
        _, library, _ = self.request("GET", "/api/library", cookie=cookie)
        articles = library["articles"]
        ids = [item["content_id"] for item in articles]
        self.assertCountEqual(ids, ["opened-only", "note-article", "chat-article"])
        self.assertLess(ids.index("note-article"), ids.index("opened-only"))
        self.assertLess(ids.index("chat-article"), ids.index("opened-only"))
        opened = next(item for item in articles if item["content_id"] == "opened-only")
        self.assertFalse(opened.get("interaction_at"))
        self.assertTrue(opened.get("date") and opened.get("time"))
        self.assertTrue(all(item.get("interaction_at") for item in articles if item["content_id"] != "opened-only"))

    def test_zhihu_search_endpoint_proxies_results(self):
        cookie, _ = self.session()
        expected = {"ok": True, "results": [{"title": "接口返回的文章", "author": "知乎作者", "excerpt": "真实接口结果正文摘要", "url": "https://www.zhihu.com/question/1"}]}
        with patch("backend.main.zhihu.search", return_value=expected) as search:
            _, result, _ = self.request("POST", "/api/zhihu/search", {"query": "阅读情绪", "count": 10}, cookie)
        self.assertEqual(result, {"query": "阅读情绪", **expected})
        search.assert_called_once_with("阅读情绪", 10)

    def test_chat_can_ground_a_reply_in_explicit_web_search_results(self):
        cookie, _ = self.session()
        expected = {"ok": True, "results": [{
            "title": "关于阅读情绪的讨论", "author": "知乎作者", "excerpt": "这是一段用于联调的检索摘要。",
            "url": "https://www.zhihu.com/question/1", "content_id": "1", "content_type": "Answer",
        }]}
        query = "阅读情绪为什么会受故事影响？"
        with patch("backend.agent.companion.zhihu.search", return_value=expected) as search, \
             patch("backend.agent.companion.llm.test_model", return_value=False), \
             patch("backend.agent.companion.llm.complete", return_value=("我参考了检索资料来回答。", "mock-deepseek")) as complete:
            _, result, _ = self.request("POST", "/api/chat", {
                "text": query, "web_search": True, "session_id": "web-search-chat",
                "context": {"title": "阅读中的情绪", "content_id": "web-search-article"},
            }, cookie)
        search.assert_called_once_with(query, 5)
        self.assertTrue(result["web_search"])
        self.assertTrue(result["search_zhihu"])
        self.assertEqual(result["zhihu_results"], expected["results"])
        self.assertEqual(result["tools"]["search_web"], "ok")
        model_system_prompt = complete.call_args.args[0][0]["content"]
        self.assertIn("用户主动开启了联网搜索", model_system_prompt)
        self.assertIn("这是一段用于联调的检索摘要", model_system_prompt)

    def test_cookie_cannot_rewrite_the_server_env(self):
        cookie, _ = self.session()
        fake_key = "sk-integration-secret-value"
        env_path = Path(os.environ["SAMEPAGE_ENV_PATH"])
        env_path.write_text("PORT=4180\n", encoding="utf-8")
        os.environ["SAMEPAGE_TEST_MODEL"] = "0"
        try:
            with self.assertRaises(urllib.error.HTTPError) as caught:
                self.request("POST", "/api/settings/model", {"api_key": fake_key}, cookie)
            self.assertEqual(caught.exception.code, 404)
            stored = env_path.read_text(encoding="utf-8")
            self.assertNotIn(fake_key, stored)
            self.assertNotIn("DEEPSEEK_API_KEY", stored)
            _, state, _ = self.request("GET", "/api/state", cookie=cookie)
            self.assertNotIn(fake_key, json.dumps(state))
        finally:
            os.environ["SAMEPAGE_TEST_MODEL"] = "1"
            os.environ.pop("DEEPSEEK_API_KEY", None)

    def test_short_record_commands_write_the_note_and_make_it_browsable(self):
        cookie, _ = self.session()
        for index, command in enumerate(("帮我记下来", "记一下", "帮我把这句话记下来")):
            content_id = f"short-record-{index}"
            self.request("POST", "/api/history", {
                "id": content_id, "content_id": content_id, "title": "短指令记随记验收", "url": "/article-01.html",
            }, cookie)
            session_id = f"short-record-session-{index}"
            self.request("POST", "/api/chat", {
                "text": "睡得越多，死得越快。", "session_id": session_id,
                "context": {"title": "短指令记随记验收", "content_id": content_id, "url": "/article-01.html"},
            }, cookie)
            _, result, _ = self.request("POST", "/api/chat", {
                "text": command, "session_id": session_id,
                "context": {"title": "短指令记随记验收", "content_id": content_id, "url": "/article-01.html"},
            }, cookie)
            self.assertTrue(result["save_note"], command)
            self.assertIn("已按原话记下", result["assistant"]["content"])
            self.assertIn("测试模型", result["assistant"]["content"])
            self.assertEqual(result["model_provider"], "test-model")
            self.assertNotEqual(result["assistant"]["content"], "已记进这篇文章的随记了。")
        _, library, _ = self.request("GET", "/api/library", cookie=cookie)
        self.assertEqual(len([item for item in library["notes"] if item["content_title"] == "短指令记随记验收"]), 3)
        self.assertEqual(len([item for item in library["articles"] if item["title"] == "短指令记随记验收"]), 3)

    def test_assistant_reply_can_be_saved_as_article_note(self):
        cookie, _ = self.session()
        content_id = "assistant-reply-note"
        assistant_reply = "这段话让我想到，休息也可以是一种认真生活。"
        self.request("POST", "/api/history", {
            "id": content_id, "content_id": content_id, "title": "书友回复随记", "url": "/article-01.html",
        }, cookie)
        _, saved, _ = self.request("POST", "/api/notes", {
            "text": assistant_reply, "source_message_id": "assistant-message-1",
            "content_id": content_id, "content_title": "书友回复随记", "content_url": "/article-01.html",
        }, cookie)
        self.assertTrue(saved["ok"])
        _, library, _ = self.request("GET", "/api/library", cookie=cookie)
        note = next(item for item in library["notes"] if item["text"] == assistant_reply)
        self.assertEqual(note["article"], content_id)
        article = next(item for item in library["articles"] if item["content_id"] == content_id)
        self.assertEqual(article["title"], "书友回复随记")

    def test_record_command_without_content_asks_instead_of_promising(self):
        cookie, _ = self.session()
        _, result, _ = self.request("POST", "/api/chat", {
            "text": "帮我记下来", "session_id": "record-empty",
            "context": {"title": "空白", "content_id": "record-empty", "selected_text": ""},
        }, cookie)
        self.assertFalse(result["save_note"])
        self.assertEqual(result["assistant"]["content"], "你想记下哪一句？选中原文，或把要保存的内容发给我。")
        self.assertEqual(result["model_provider"], "not_called")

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
