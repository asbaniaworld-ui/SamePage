import os
import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
os.environ.setdefault("SAMEPAGE_TEST_MODEL", "1")

from backend.agent.companion import classify, decide, extract_note_source, faithful_light, plan_notes, reading_context
from backend.agent.journal import apply_edit, edit_journal, user_material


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

    def test_companion_strategy_decision_covers_intents_and_combinations(self):
        cases = [
            ("窗外好像起风了", "S01"),
            ("说不上来，好像哪里不太对", "S01"),
            ("读到这里有点难过", "S02"),
            ("我一方面替他开心，一方面又觉得心酸", "S02"),
            ("我不认同他的观点", "S03"),
            ("我不知道怎么形容", "S04"),
            ("不是这个意思，我只是觉得他勇敢", "S01"),
            ("我不想被分析，就随口说说", "S01"),
            ("我一直记得第一次看这本书", "S02"),
            ("这段在说什么", "S01"),
            ("知乎上大家怎么看", "S06"),
            ("帮我记一下：我想把这句话留下", "S07"),
            ("我先去忙了", "S08"),
        ]
        for message, strategy in cases:
            with self.subTest(message=message):
                intents = classify(message)
                plan = plan_notes(message)
                decision = decide(message, intents, {"reply_length": "简短", "follow_up_frequency": "较多"}, [], plan)
                if strategy == "S05":
                    self.assertIn("S05", decision["strategy"])
                else:
                    self.assertIn(strategy, decision["strategy"])
        # Multi-intent is intentional: emotional support and record action coexist.
        self.assertEqual(set(classify("我很感动，帮我记一下：这句话让我想起家")), {"分享感受", "记录需求"})

    def test_f_companion_quality_corpus_has_strategy_and_review_examples(self):
        corpus_path = Path(__file__).resolve().parents[1] / "companion_corpus.json"
        corpus = json.loads(corpus_path.read_text(encoding="utf-8"))
        self.assertEqual(len(corpus), 10)
        for case in corpus:
            with self.subTest(case=case["id"]):
                self.assertTrue(case["bad_response"])
                self.assertTrue(case["target_response"])
                self.assertTrue(case["strategy"])
                plan = plan_notes(case["input"])
                memories = [{"source": "note", "note_text": "授权随记"}] if "S05" in case["strategy"] else []
                decision = decide(case["input"], classify(case["input"]), {"reply_length": "简短", "follow_up_frequency": "较少"}, memories, plan)
                for strategy in case["strategy"]:
                    self.assertIn(strategy, decision["strategy"])

    def test_end_and_no_analysis_suppress_followups(self):
        preferences = {"reply_length": "简短", "follow_up_frequency": "较多"}
        end = "我先去忙了"
        decision = decide(end, classify(end), preferences, [], plan_notes(end))
        self.assertIn("S08", decision["strategy"])
        self.assertFalse(decision["ask_follow_up"])
        no_analysis = "随口说说，不用分析"
        decision = decide(no_analysis, classify(no_analysis), preferences, [], plan_notes(no_analysis))
        self.assertFalse(decision["ask_follow_up"])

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

    def test_record_scope_uses_user_words_and_refuses_the_command(self):
        previous = [
            {"id": "u1", "role": "user", "content": "第一句是灯。"},
            {"id": "a1", "role": "assistant", "content": "我听见了。"},
            {"id": "u2", "role": "user", "content": "第二句是决定。"},
            {"id": "u3", "role": "user", "content": "我其实更在意他自己做决定。"},
        ]
        last = plan_notes("帮我记一下最近一句。", previous)
        self.assertEqual(last["items"][0]["text"], "我其实更在意他自己做决定。")
        two = plan_notes("把我最近两句记下来。", previous)
        self.assertEqual([item["text"] for item in two["items"]], ["第二句是决定。", "我其实更在意他自己做决定。"])
        quoted = plan_notes("帮我记下「第二句是决定。」", previous)
        self.assertEqual(quoted["items"][0]["text"], "第二句是决定。")
        about = plan_notes("帮我记一下关于灯的那句。", previous)
        self.assertEqual(about["items"][0]["text"], "第一句是灯。")
        self.assertEqual(plan_notes("不要帮我记。", previous)["action"], "none")
        vague = plan_notes("帮我记一下。", previous)
        self.assertEqual(vague["action"], "save")
        self.assertEqual(vague["items"][0]["text"], previous[-1]["content"])

    def test_short_record_commands_save_recent_user_words_or_selection(self):
        previous = [{"id": "u1", "role": "user", "content": "睡得越多，死得越快。"}]
        for command in ("帮我记下来", "记一下", "帮我把这句话记下来", "请帮我把刚才说的那句话记下来"):
            with self.subTest(command=command):
                plan = plan_notes(command, previous)
                self.assertEqual(plan["action"], "save")
                self.assertEqual(plan["items"][0]["text"], previous[0]["content"])
        selected = plan_notes("帮我记下来", [], "被选中的文章原句。")
        self.assertEqual(selected["items"][0]["text"], "被选中的文章原句。")
        self.assertEqual(plan_notes("帮我记下来")["action"], "confirm")

    def test_real_feelings_stay_in_journal_material(self):
        spoken, excluded = user_material({"transcript": [
            {"role": "user", "content": "我想把烦恼删掉，但还是会想起那盏灯。"},
            {"role": "user", "content": "我不要被人这样定义。"},
            {"role": "assistant", "content": "这句话先放着。"},
            {"role": "user", "content": "把第二段删掉。"},
            {"role": "user", "content": "好"},
        ]})
        self.assertEqual(spoken, ["我想把烦恼删掉，但还是会想起那盏灯。", "我不要被人这样定义。"])
        self.assertEqual(excluded, ["把第二段删掉。"])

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
