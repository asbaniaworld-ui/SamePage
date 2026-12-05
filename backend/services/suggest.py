"""Suggest companion preferences from the reader's own Zhihu titles and local notes."""
import json
import subprocess

from backend.config import test_model
from backend.services import llm, store, zhihu

TONES = ("自然随意", "温和细腻", "直接简洁")
LENGTHS = ("简短", "适中", "详细")
FOLLOWS = ("较少", "适中", "较多")


def suggest_preferences(user_id):
    library = store.library(user_id)
    titles = [item.get("title") or "" for item in library["articles"][:8] if item.get("title")]
    notes = [item.get("text") or "" for item in library["notes"][:8] if item.get("text")]
    if test_model():
        return {
            "ok": True,
            "test_mode": True,
            "source": "test-model",
            "suggestion": _fallback(titles, notes),
            "message": "这是测试模型给出的偏好建议，不是 DeepSeek 的真实判断。",
        }
    if not llm.configured():
        return {"ok": False, "code": "model_not_configured", "message": "尚未配置模型，暂时不能生成偏好建议。"}
    zhihu_titles = _zhihu_titles()
    material = {
        "知乎创作标题": zhihu_titles[:8],
        "本机读过的标题": titles[:8],
        "本机随记摘录": [text[:80] for text in notes[:8]],
    }
    if not any(material.values()):
        return {"ok": False, "code": "no_reading_signal", "message": "还没有足够的阅读记录或知乎创作，暂时提不出偏好建议。"}
    raw, provider = llm.complete(
        [
            {"role": "system", "content": (
                "你根据读者自己的标题和随记，建议书友的交流偏好。"
                "只能使用给定材料里出现过的兴趣，不要编造读者没写过的经历。"
                "只返回 JSON，键为 tone、reply_length、follow_up_frequency、reading_interests、reason。"
                f"tone 只能是 {'、'.join(TONES)}。"
                f"reply_length 只能是 {'、'.join(LENGTHS)}。"
                f"follow_up_frequency 只能是 {'、'.join(FOLLOWS)}。"
                "reading_interests 用中文短句，不超过 40 字。reason 用一句话说明依据。"
            )},
            {"role": "user", "content": json.dumps(material, ensure_ascii=False)},
        ],
        temperature=0.2,
        max_tokens=300,
        response_format={"type": "json_object"},
    )
    suggestion = _parse(raw) if raw else None
    if not suggestion:
        return {"ok": False, "code": provider or "suggest_failed", "message": "偏好建议暂时没有生成，可以稍后再试。"}
    source = "zhihu+deepseek" if zhihu_titles else "deepseek"
    return {"ok": True, "test_mode": False, "source": source, "suggestion": suggestion, "message": suggestion["reason"]}


def _zhihu_titles():
    tool = zhihu.cli_path()
    if not tool.is_file():
        return []
    try:
        result = subprocess.run(
            [str(tool), "me", "contents", "--type", "all", "--limit", "8"],
            capture_output=True, timeout=25, check=False,
        )
    except (OSError, subprocess.TimeoutExpired):
        return []
    try:
        payload = json.loads((result.stdout or b"").decode("utf-8", errors="replace") or "{}")
    except json.JSONDecodeError:
        return []
    found = []

    def walk(node):
        if isinstance(node, dict):
            title = node.get("Title") or node.get("title")
            if isinstance(title, str) and title.strip():
                found.append(title.strip())
            for value in node.values():
                walk(value)
        elif isinstance(node, list):
            for item in node:
                walk(item)

    walk(payload)
    unique = []
    for title in found:
        if title not in unique:
            unique.append(title)
    return unique[:8]


def _parse(raw):
    try:
        data = json.loads(raw)
    except (TypeError, json.JSONDecodeError):
        return None
    if not isinstance(data, dict):
        return None
    tone = data.get("tone") if data.get("tone") in TONES else "自然随意"
    length = data.get("reply_length") if data.get("reply_length") in LENGTHS else "适中"
    follow = data.get("follow_up_frequency") if data.get("follow_up_frequency") in FOLLOWS else "较少"
    interests = str(data.get("reading_interests") or "").strip()[:80]
    reason = str(data.get("reason") or "").strip()[:120] or "根据你的阅读标题和随记整理。"
    if not interests:
        return None
    return {
        "tone": tone,
        "reply_length": length,
        "follow_up_frequency": follow,
        "reading_interests": interests,
        "reason": reason,
    }


def _fallback(titles, notes):
    interests = "、".join(titles[:3]) if titles else "阅读与随记"
    return {
        "tone": "自然随意",
        "reply_length": "简短" if notes else "适中",
        "follow_up_frequency": "较少",
        "reading_interests": interests[:80],
        "reason": "测试模型只根据本机标题做了占位建议。",
    }
