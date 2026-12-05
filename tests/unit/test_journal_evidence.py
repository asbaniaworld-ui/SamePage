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
