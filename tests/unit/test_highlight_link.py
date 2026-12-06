import os
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))


class HighlightLinkTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        os.environ["DATABASE_PATH"] = str(Path(self.tmp.name) / "highlight.sqlite3")
        os.environ["APP_SESSION_SECRET"] = "test-secret"
        os.environ["SAMEPAGE_TEST_MODEL"] = "1"
        from backend.database.connection import init_db
        from backend.services import store
        init_db()
        self.store = store

    def tearDown(self):
        self.tmp.cleanup()

    def test_clear_highlight_deletes_only_the_linked_excerpt(self):
        user = "reader-a"
        other = "reader-b"
        self.store.ensure_user(user)
        self.store.ensure_user(other)
        highlight = self.store.save_note(
            user, "原地那一句", content_id="article-01", record_mode="highlight", anchor_offset=12,
        )
        manual = self.store.save_note(user, "这是我自己写的", content_id="article-01", record_mode="original")
        journal_text = self.store.save_note(user, "已经写进日记的想法", content_id="article-01", record_mode="light")
        other_highlight = self.store.save_note(
            other, "另一位读者的摘录", content_id="article-01", record_mode="highlight", anchor_offset=3,
        )
        saved = {item["id"]: item for item in self.store.library(user)["notes"]}
        self.assertTrue(saved[highlight]["highlight_id"])
        self.assertEqual(saved[highlight]["anchor_offset"], 12)
        self.assertEqual(saved[manual]["highlight_id"], "")
        self.assertEqual(self.store.delete_highlight_note(user, manual), "protected")
        self.assertEqual(self.store.delete_highlight_note(user, journal_text), "protected")
        self.assertEqual(self.store.delete_highlight_note(user, other_highlight), "missing")
        self.assertEqual(self.store.delete_highlight_note(user, highlight), "deleted")
        self.assertEqual(self.store.delete_highlight_note(user, highlight), "missing")
        remaining = {item["id"] for item in self.store.library(user)["notes"]}
        self.assertNotIn(highlight, remaining)
        self.assertIn(manual, remaining)
        self.assertIn(journal_text, remaining)
        self.assertIn(other_highlight, {item["id"] for item in self.store.library(other)["notes"]})


if __name__ == "__main__":
    unittest.main()
