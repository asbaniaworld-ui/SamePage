import unittest
from unittest.mock import patch

from backend.agent import journal


class JournalEvidenceTest(unittest.TestCase):
    def test_bare_quotes_require_a_unique_user_source(self):
        payload = {"conversations": [], "transcript": [
            {"role": "user", "content": "昨晚忘带钥匙。"},
            {"role": "assistant", "content": "邻居帮你开了门。"},
            {"role": "user", "content": "这次忘带钥匙让我有点懊恼。"},
        ]}
        extracted = {
            "time": ["昨晚"],
            "events": ["邻居帮你开了门", "忘带钥匙", {"id": 1, "quote": "昨晚忘带钥匙"}],
            "reflections": ["有点懊恼"],
        }
        with patch.object(journal, "complete_journal_json", return_value=extracted):
            self.assertEqual(journal.extract_journal_material(payload), {
                "time": ["昨晚"], "events": ["昨晚忘带钥匙"], "reflections": ["有点懊恼"],
            })

    def test_generate_refuses_without_credentials(self):
        payload = {
            "notes": [{"id": "n1", "text": "灯还亮着"}],
            "conversations": [],
            "transcript": [],
        }
        with patch.object(journal, "test_model", return_value=False), \
             patch.object(journal.llm, "configured", return_value=False):
            with self.assertRaises(ValueError) as caught:
                journal.generate_journal(payload)
        self.assertEqual(str(caught.exception), "credential_unavailable")

    def test_generate_refuses_when_nothing_is_verified(self):
        payload = {
            "notes": [],
            "conversations": [],
            "transcript": [{"id": "t1", "role": "user", "content": "你好"}],
        }
        with patch.object(journal, "test_model", return_value=False), \
             patch.object(journal.llm, "configured", return_value=True), \
             patch.object(journal, "extract_journal_material", return_value={"time": [], "events": [], "reflections": []}), \
             patch.object(journal, "complete_journal_json") as complete:
            with self.assertRaises(ValueError) as caught:
                journal.generate_journal(payload)
        self.assertEqual(str(caught.exception), "no_journal_material")
        complete.assert_not_called()
