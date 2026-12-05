import os
import tempfile
import unittest
from pathlib import Path

from backend.config import env_file_path, update_env_value


class ConfigTest(unittest.TestCase):
    def test_runtime_key_update_preserves_other_env_entries(self):
        original_path = os.environ.get("SAMEPAGE_ENV_PATH")
        original_key = os.environ.get("DEEPSEEK_API_KEY")
        try:
            with tempfile.TemporaryDirectory() as directory:
                path = Path(directory) / ".env"
                path.write_text("# local settings\nPORT=4180\nDEEPSEEK_API_KEY=old-key\n", encoding="utf-8")
                os.environ["SAMEPAGE_ENV_PATH"] = str(path)

                update_env_value("DEEPSEEK_API_KEY", "sk-test-replacement")
                text = path.read_text(encoding="utf-8")
                self.assertEqual(env_file_path(), path)
                self.assertIn("# local settings", text)
                self.assertIn("PORT=4180", text)
                self.assertIn("DEEPSEEK_API_KEY=sk-test-replacement", text)
                self.assertNotIn("old-key", text)
                self.assertEqual(os.environ["DEEPSEEK_API_KEY"], "sk-test-replacement")

                update_env_value("DEEPSEEK_API_KEY", "")
                self.assertNotIn("DEEPSEEK_API_KEY", path.read_text(encoding="utf-8"))
                self.assertNotIn("DEEPSEEK_API_KEY", os.environ)
        finally:
            if original_path is None:
                os.environ.pop("SAMEPAGE_ENV_PATH", None)
            else:
                os.environ["SAMEPAGE_ENV_PATH"] = original_path
            if original_key is None:
                os.environ.pop("DEEPSEEK_API_KEY", None)
            else:
                os.environ["DEEPSEEK_API_KEY"] = original_key


if __name__ == "__main__":
    unittest.main()
