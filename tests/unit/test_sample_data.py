"""The bundled chat and journal sample must be importable and safe to publish."""
import json
import os
import re
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

FIXTURE = ROOT / "data" / "demo" / "shared-library.json"


class SampleDataTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.old = {key: os.environ.get(key) for key in ("DATABASE_PATH", "SAMEPAGE_SAMPLE_DATA")}
        os.environ["DATABASE_PATH"] = str(Path(self.tmp.name) / "samepage.sqlite3")
        os.environ.pop("SAMEPAGE_SAMPLE_DATA", None)
        from backend.database.connection import init_db
        init_db()

    def tearDown(self):
        for key, value in self.old.items():
            if value is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = value
        self.tmp.cleanup()

    def test_fixture_has_no_private_identifiers(self):
        text = FIXTURE.read_text(encoding="utf-8")
        self.assertIsNone(re.search(r"\b[0-9a-f]{64}\b", text))
        self.assertNotIn("sk-", text)
        self.assertNotIn("DEEPSEEK_API_KEY", text)
        self.assertNotIn("ZHIHU_ACCESS_SECRET", text)
        self.assertNotIn('"user_id"', text)

    def test_new_account_gets_chat_and_journals_once(self):
        from backend.services import store
        library = store.library("sample-user")
        self.assertEqual(len(library["journals"]), 4)
        self.assertEqual(len([item for item in library["articles"] if item["isDemo"]]), 1)
        self.assertTrue(all(item["isDemo"] for item in library["journals"]))
        conversation = store.conversations("sample-user")["conversations"]
        self.assertEqual(len(conversation), 7)
        self.assertTrue(all(item["isDemo"] for item in conversation))
        self.assertTrue(all(item["messages"] for item in conversation))

        store.library("sample-user")
        self.assertEqual(len(store.library("sample-user")["journals"]), 4)

    def test_switch_off_leaves_a_new_account_empty(self):
        os.environ["SAMEPAGE_SAMPLE_DATA"] = "0"
        from backend.services import store
        library = store.library("empty-user")
        self.assertEqual(library["journals"], [])
        self.assertEqual(library["articles"], [])
        self.assertEqual(store.conversations("empty-user")["conversations"], [])

    def test_clearing_demo_rows_also_hides_the_bundled_conversations(self):
        from backend.services import store
        self.assertEqual(len(store.conversations("reset-user")["conversations"]), 7)
        store.save_note("reset-user", "这是我自己写的")
        cleared = store.clear_demo("reset-user")
        self.assertEqual(cleared["journals"], [])
        self.assertEqual([item["text"] for item in cleared["notes"]], ["这是我自己写的"])
        self.assertEqual(store.conversations("reset-user")["conversations"], [])
        self.assertEqual(store.library("reset-user")["journals"], [])

    def test_existing_records_are_not_mixed_with_samples(self):
        from backend.services import store
        os.environ["SAMEPAGE_SAMPLE_DATA"] = "0"
        store.ensure_user("own-user")
        store.save_note("own-user", "这是我自己的话")
        os.environ.pop("SAMEPAGE_SAMPLE_DATA", None)
        library = store.library("own-user")
        self.assertEqual([item["text"] for item in library["notes"]], ["这是我自己的话"])
        self.assertEqual(library["journals"], [])


if __name__ == "__main__":
    unittest.main()
