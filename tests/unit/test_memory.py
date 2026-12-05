import os
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))


class MemoryBoundaryTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        os.environ["DATABASE_PATH"] = str(Path(self.tmp.name) / "memory.sqlite3")
        os.environ["APP_SESSION_SECRET"] = "test-secret"
        os.environ["SAMEPAGE_TEST_MODEL"] = "1"
        from backend.database.connection import init_db
        from backend.services import store
        init_db()
        self.store = store

    def tearDown(self):
        self.tmp.cleanup()

    def test_unauthorized_journal_stays_out_of_memory(self):
        user_id = "memory-user"
        self.store.ensure_user(user_id)
        note_id = self.store.save_note(user_id, "我喜欢他把灯留到很晚", content_title="灯")
        self.store.save_journal(user_id, {
            "id": "private-journal",
            "title": "私人",
            "text": "我喜欢他把灯留到很晚，这是不想被提起的日记",
            "memoryPermission": False,
        })
        found = self.store.related_notes(user_id, "我还是会想起灯留到很晚")
        self.assertTrue(any(item["source"] == "note" for item in found))
        self.assertFalse(any(item["source"] == "journal" for item in found))
        self.store.save_journal(user_id, {
            "id": "private-journal",
            "title": "私人",
            "text": "我喜欢他把灯留到很晚，这是不想被提起的日记",
            "memoryPermission": True,
        })
        allowed = self.store.related_notes(user_id, "我还是会想起灯留到很晚")
        self.assertTrue(any(item["source"] == "journal" for item in allowed))
        self.assertTrue(self.store.update_note_text(user_id, note_id, "只改展示句"))
        note = next(item for item in self.store.library(user_id)["notes"] if item["id"] == note_id)
        self.assertEqual(note["text"], "只改展示句")
        self.assertEqual(note["original_text"], "我喜欢他把灯留到很晚")

    def test_one_time_reply_preference_does_not_overwrite_saved_preference(self):
        from backend.agent.companion import apply_explicit_preferences
        user_id = "preference-user"
        self.store.ensure_user(user_id)
        prefs = self.store.preferences(user_id)
        turn, updates = apply_explicit_preferences(user_id, "这次回复短一点", prefs)
        self.assertEqual(turn["reply_length"], "简短")
        self.assertEqual(updates["scope"], "turn")
        self.assertEqual(self.store.preferences(user_id)["reply_length"], "简短")

        turn, updates = apply_explicit_preferences(user_id, "以后回复详细一点", self.store.preferences(user_id))
        self.assertEqual(updates["scope"], "saved")
        self.assertEqual(self.store.preferences(user_id)["reply_length"], "详细")

    def test_memory_consent_change_takes_effect_immediately(self):
        from backend.agent.companion import apply_explicit_preferences
        user_id = "consent-user"
        self.store.ensure_user(user_id)
        self.store.save_note(user_id, "我喜欢在下雨天独自散步。")
        turn, updates = apply_explicit_preferences(user_id, "关闭记忆", self.store.preferences(user_id))
        self.assertEqual(updates["scope"], "saved")
        self.assertEqual(turn["memory_permission"], 0)
        self.assertEqual(self.store.related_notes(user_id, "下雨天散步"), [])

    def test_related_authorized_note_and_diary_are_searchable(self):
        user_id = "history-search-user"
        self.store.ensure_user(user_id)
        self.store.save_note(user_id, "我喜欢在下雨天独自散步，雨声让我平静。")
        self.store.save_journal(user_id, {
            "id": "authorized-journal", "title": "雨天", "text": "下雨时我更愿意一个人走路。", "memoryPermission": True,
        })
        found = self.store.related_notes(user_id, "下雨的时候我想一个人散步")
        self.assertTrue(any(item["source"] == "note" for item in found))
        self.assertTrue(any(item["source"] == "journal" for item in found))

    def test_recent_messages_preserve_insert_order_when_timestamps_match(self):
        user_id = "ordered-session"
        self.store.ensure_user(user_id)
        first = self.store.add_message(user_id, "user", "第一句", "session", "article")
        second = self.store.add_message(user_id, "assistant", "第二句", "session", "article")
        third = self.store.add_message(user_id, "user", "第三句", "session", "article")
        recent = self.store.recent_messages(user_id, "session")
        self.assertEqual([item["id"] for item in recent], [first, second, third])

    def test_restore_brings_back_a_saved_version_without_touching_notes(self):
        user_id = "restore-user"
        self.store.ensure_user(user_id)
        note_id = self.store.save_note(user_id, "原话还在", content_title="灯")
        self.store.save_journal(user_id, {"id": "j-restore", "title": "第一稿", "text": "第一段还在。\n\n第二段要删。", "sources": [note_id]})
        self.store.update_journal(user_id, "j-restore", {"text": "第一段还在。"})
        restored = self.store.restore_journal_version(user_id, "j-restore", 1)
        self.assertIn("第二段要删", restored["text"])
        note = next(item for item in self.store.library(user_id)["notes"] if item["id"] == note_id)
        self.assertEqual(note["original_text"], "原话还在")

    def test_versions_keep_each_change_once(self):
        user_id = "version-user"
        self.store.ensure_user(user_id)
        self.store.save_journal(user_id, {"id": "j1", "title": "稿", "text": "原正文"})
        self.assertEqual(len(self.store.journal_versions(user_id, "j1")), 1)
        self.store.update_journal(user_id, "j1", {"text": "原正文"})
        self.assertEqual(len(self.store.journal_versions(user_id, "j1")), 1)
        self.store.update_journal(user_id, "j1", {"text": "改过的正文"})
        self.assertEqual(self.store.journal_versions(user_id, "j1")[0]["content"], "原正文")
        self.assertEqual(len(self.store.journal_versions(user_id, "j1")), 1)
        restored = self.store.restore_journal_version(user_id, "j1", 1)
        self.assertEqual(restored["text"], "原正文")
        versions = self.store.journal_versions(user_id, "j1")
        self.assertEqual(len(versions), 2)
        self.assertEqual(versions[1]["content"], "改过的正文")
        self.store.restore_journal_version(user_id, "j1", 1)
        self.assertEqual(len(self.store.journal_versions(user_id, "j1")), 2)
        note_count = len(self.store.library(user_id)["notes"])
        self.assertEqual(note_count, 0)


if __name__ == "__main__":
    unittest.main()
