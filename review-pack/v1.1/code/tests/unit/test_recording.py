import os
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
os.environ.setdefault("SAMEPAGE_TEST_MODEL", "1")

from backend.agent.companion import classify, extract_note_source, faithful_light, plan_notes, reading_context
from backend.agent.journal import apply_edit, edit_journal


class RecordingRulesTest(unittest.TestCase):
    def test_explicit_note_keeps_original_words(self):
        text, source = extract_note_source("帮我记一下：我喜欢他愿意为自己做决定。")
        self.assertEqual(text, "我喜欢他愿意为自己做决定")
        self.assertIsNone(source)

    def test_reference_uses_previous_user_message(self):
        previous = [{"id": "msg-previous", "role": "user", "content": "我羡慕他愿意为自己做决定。"}]
        text, source = extract_note_source("对对，帮我记一下吧。", previous)
        self.assertEqual(text, previous[0]["content"])
        self.assertEqual(source, "msg-previous")

    def test_negated_record_is_not_a_save_intent(self):
        self.assertNotIn("记录需求", classify("不要记一下"))
        self.assertNotIn("记录需求", classify("先别保存这句"))
        self.assertNotIn("记录需求", classify("先别帮我记"))

    def test_unknown_when_no_rule_matches(self):
        self.assertEqual(classify("窗外好像起风了"), ["unknown"])

    def test_pointer_uses_previous_sentence_and_negation_saves_nothing(self):
        previous = [
            {"id": "u1", "role": "user", "content": "我喜欢他把灯留到很晚。"},
            {"id": "a1", "role": "assistant", "content": "灯还留着。"},
            {"id": "u2", "role": "user", "content": "我其实更在意他自己做决定。"},
        ]
        plan = plan_notes("帮我记一下刚才那个想法。", previous)
        self.assertEqual(plan["action"], "save")
        self.assertEqual(plan["items"][0]["text"], "我其实更在意他自己做决定。")
        self.assertEqual(plan_notes("这段不用帮我记。", previous)["action"], "none")
        self.assertEqual(plan_notes("不要润色，帮我记一下：我喜欢他把灯留到很晚。")["items"][0]["mode"], "original")

    def test_two_user_points_and_light_fallback(self):
        previous = [
            {"id": "u1", "role": "user", "content": "第一句是灯。"},
            {"id": "u2", "role": "user", "content": "第二句是决定。"},
        ]
        plan = plan_notes("把刚才说的两个观点记下来。", previous)
        self.assertEqual([item["text"] for item in plan["items"]], ["第一句是灯。", "第二句是决定。"])
        only_user = plan_notes("只记我说的，不要记你的观点。", previous)
        self.assertEqual(only_user["items"][0]["text"], "第二句是决定。")
        self.assertEqual(faithful_light("我喜欢灯。", "我喜欢灯。另外他很孤独。"), "我喜欢灯。")
        light = plan_notes("稍微整理一下，但不要改变我的意思：我喜欢他把灯留到很晚。")
        self.assertEqual(light["items"][0]["text"], "我喜欢他把灯留到很晚")
        self.assertEqual(light["items"][0]["mode"], "light")
        self.assertEqual(faithful_light("我喜欢灯。", "我喜欢灯"), "我喜欢灯")

    def test_journal_edit_changes_only_the_named_paragraph(self):
        body, action = apply_edit("第一段还在。\n\n第二段要删。\n\n第三段留下。", "把第二段删掉。")
        self.assertEqual(action, "deleted")
        self.assertNotIn("第二段要删", body)
        self.assertIn("第一段还在", body)
        self.assertIn("第三段留下", body)
        added, added_action = apply_edit(body, "最后加一句我今天读书时的感受。")
        self.assertEqual(added_action, "appended")
        self.assertTrue(added.endswith("我今天读书时的感受。"))
        asked = edit_journal({"content": added, "instruction": "这一段不是我想表达的意思。", "title": "灯"})
        self.assertFalse(asked["changed"])
        self.assertEqual(asked["body"], added)
        self.assertIn("哪一段", asked["message"])

    def test_selected_text_is_not_replaced_by_excerpt(self):
        context = reading_context({"selected_text": "只这一句", "excerpt": "整段摘要"})
        self.assertEqual(context["selected_text"], "只这一句")
        self.assertEqual(context["quote"], "只这一句")
        self.assertEqual(context["excerpt"], "整段摘要")


if __name__ == "__main__":
    unittest.main()
