"""DeepSeek chat completion. A test mode stands in only when explicitly enabled."""
import json
import os
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from backend.config import deepseek_base, deepseek_key, deepseek_model, test_model


def configured():
    return bool(deepseek_key()) or test_model()


def complete(messages, *, model=None, temperature=0.7, max_tokens=700, timeout=45, response_format=None):
    if test_model():
        return "[测试模型] 这是本地联调回复，不是 DeepSeek 的真实生成。", "test-model"
    key = deepseek_key()
    if not key:
        return None, "model_not_configured"
    payload = {
        "model": model or deepseek_model(),
        "messages": messages,
        "temperature": temperature,
        "max_tokens": max_tokens,
    }
    if response_format:
        payload["response_format"] = response_format
        payload["thinking"] = {"type": "disabled"}
    return _post(payload, key, timeout)


def stream_deltas(messages, *, model, timeout=45):
    """Yield visible text pieces from a DeepSeek SSE stream."""
    key = deepseek_key()
    if not key:
        raise RuntimeError("model_not_configured")
    payload = json.dumps({
        "model": model,
        "messages": messages,
        "stream": True,
        "thinking": {"type": "disabled"},
    }, ensure_ascii=False).encode("utf-8")
    request = Request(
        deepseek_base() + "/chat/completions",
        data=payload,
        headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
        method="POST",
    )
    try:
        response = urlopen(request, timeout=timeout)
    except HTTPError as exc:
        raise RuntimeError(_http_error(exc)) from exc
    except (TimeoutError, URLError, OSError) as exc:
        raise RuntimeError("model_unavailable") from exc
    buffer = ""
    try:
        while True:
            chunk = response.read(2048)
            if not chunk:
                break
            buffer += chunk.decode("utf-8", errors="replace")
            while "\n" in buffer:
                line, buffer = buffer.split("\n", 1)
                line = line.strip()
                if not line.startswith("data:"):
                    continue
                data = line[5:].strip()
                if data == "[DONE]":
                    return
                try:
                    event = json.loads(data)
                except json.JSONDecodeError:
                    continue
                choices = event.get("choices") or []
                if not choices:
                    continue
                text = ((choices[0].get("delta") or {}).get("content")) or ""
                if text:
                    yield text
    finally:
        response.close()


def _post(payload, key, timeout):
    request = Request(
        deepseek_base() + "/chat/completions",
        data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urlopen(request, timeout=timeout) as response:
            result = json.loads(response.read().decode("utf-8"))
        reply = result["choices"][0]["message"]["content"].strip()
        return (reply, payload["model"]) if reply else (None, "model_unavailable")
    except HTTPError as exc:
        return None, _http_error(exc)
    except (TimeoutError, URLError, OSError, KeyError, IndexError, TypeError, json.JSONDecodeError):
        return None, "model_unavailable"


def _http_error(exc):
    try:
        body = json.loads(exc.read().decode("utf-8"))
    except (OSError, UnicodeDecodeError, json.JSONDecodeError, AttributeError):
        body = {}
    error = body.get("error", {}) if isinstance(body, dict) else {}
    detail = " ".join(str(error.get(key, "")) for key in ("code", "message", "type")).lower() if isinstance(error, dict) else ""
    if exc.code in (402, 429) or any(token in detail for token in ("quota", "insufficient", "rate_limit")):
        return "quota_exceeded"
    if exc.code == 401:
        return "invalid_api_key"
    return "model_unavailable"
