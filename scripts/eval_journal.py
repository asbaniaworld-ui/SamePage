"""Replay synthetic SamePage sessions using the production journal service."""
import argparse
import json
import os
from pathlib import Path
import re
import sys
import time
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from backend.agent import journal
from backend.config import deepseek_key, journal_model, load_env_file


def evaluate(case):
    history = []
    flags = []
    previous_choice = False
    for index, message in enumerate(case["turns"]):
        payload = {"intent": "message", "history": history, "message": message, "notes": [], "conversations": []}
        reply = "".join(
            event["text"] for event in map(json.loads, journal.iter_chat(payload)) if event["type"] == "delta"
        )
        if re.search(r"保存(?:这一?段|下[来去]).{0,8}[吗？]|要不要整理|(?:也可以|就)结束了|今天就聊到这", reply) and case["id"] != "user-ends":
            flags.append(f"第 {index + 1} 轮疑似主动收尾")
        if re.search(r"我也(?:经常|有过|忘带)|我(?:以前|昨晚|上次)也", reply):
            flags.append(f"第 {index + 1} 轮疑似虚构亲身经历")
        choice = bool(re.search(r"(?:是|更像)[^。！？?!\n]{1,80}还是[^。！？?!\n]{1,60}[？?]", reply))
        if choice and previous_choice:
            flags.append(f"第 {index + 1} 轮疑似连续使用二选一")
        previous_choice = choice
        history.extend([{"role": "user", "content": message}, {"role": "assistant", "content": reply}])
    transcript = [{"id": str(i), **turn} for i, turn in enumerate(history)]
    try:
        draft = journal.generate_journal({"transcript": transcript, "notes": [], "conversations": []})
    except ValueError as exc:
        return {"id": case["id"], "review": case["review"], "history": history,
                "flags": flags, "draft_error": str(exc)}
    body = draft["body"]
    return {
        "id": case["id"], "review": case["review"], "history": history, "draft": draft,
        "flags": flags,
        "missing_keywords_review_manually": [word for word in case["keep"] if word not in body],
        "unexpected_keywords": [word for word in case["omit"] if word in body],
    }


def main():
    cases = json.loads((ROOT / "tests/fixtures/journal-eval.json").read_text(encoding="utf-8"))
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--live", action="store_true", help="Send synthetic fixtures to the configured model API")
    parser.add_argument("--case", choices=[case["id"] for case in cases])
    parser.add_argument("--dialogue", type=Path, help="Evaluate an alternate dialogue prompt only")
    parser.add_argument("--out", type=Path)
    args = parser.parse_args()
    if args.live:
        load_env_file()
        if not deepseek_key():
            parser.exit(2, "未找到 DeepSeek 密钥。\n")
    os.environ["SAMEPAGE_TEST_MODEL"] = "0" if args.live else "1"
    original = journal.chat_messages
    prompt = args.dialogue.read_text(encoding="utf-8") if args.dialogue else None

    def messages(payload):
        result = original(payload)
        if prompt is not None:
            result[0]["content"] = prompt
        return result

    report = {"mode": "live" if args.live else "smoke", "model": journal_model() if args.live else "test-model",
              "results": []}
    with patch.object(journal, "chat_messages", messages):
        for case in cases:
            if args.case and case["id"] != args.case:
                continue
            started = time.monotonic()
            try:
                result = evaluate(case)
            except ValueError as exc:
                report["error"] = {"case": case["id"], "code": str(exc)}
                break
            result["seconds"] = round(time.monotonic() - started, 1)
            report["results"].append(result)
    output = json.dumps(report, ensure_ascii=False, indent=2)
    if args.out:
        args.out.write_text(output + "\n", encoding="utf-8")
    else:
        print(output)
    return 1 if "error" in report or any("draft_error" in row for row in report["results"]) else 0


if __name__ == "__main__":
    raise SystemExit(main())
