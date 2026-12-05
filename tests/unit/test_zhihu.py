import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from backend.services.zhihu import _normalize


class ZhihuResponseTest(unittest.TestCase):
    def test_official_api_items_keep_summary_and_citation_link(self):
        result = _normalize({
            "Code": 0,
            "Data": {"Items": [{
                "Title": "阅读的意义", "AuthorName": "作者", "ContentText": "摘要内容",
                "Url": "https://www.zhihu.com/question/1/answer/2?utm_source=test",
                "ContentID": "2", "ContentType": "Answer",
            }]},
        }, 3)
        self.assertTrue(result["ok"])
        self.assertEqual(result["results"][0], {
            "title": "阅读的意义", "author": "作者", "excerpt": "摘要内容",
            "url": "https://www.zhihu.com/question/1/answer/2?utm_source=test",
            "content_id": "2", "content_type": "Answer",
        })

    def test_quota_error_is_never_misreported_as_search_success(self):
        result = _normalize({"Code": 30002, "Message": "quota exceeded", "Data": []}, 3)
        self.assertFalse(result["ok"])
        self.assertEqual(result["code"], "QUOTA_EXCEEDED")


if __name__ == "__main__":
    unittest.main()
