"""Zhihu search proxy. The access secret stays on the server."""
from pathlib import Path
import json
import os
import subprocess
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from backend.config import zhihu_secret


def cli_path():
    configured = os.getenv("ZHIHU_CLI")
    if configured:
        return Path(configured)
    if os.name == "nt":
        return Path.home() / "AppData" / "Local" / "zhihu-cli" / "current" / "zhihu-cli.exe"
    return Path.home() / ".local" / "share" / "zhihu-cli" / "current" / "zhihu-cli"


def search(query, count=5, access_secret=None):
    secret = (access_secret or zhihu_secret() or "").strip()
    count = max(1, min(10, int(count)))
    if secret:
        endpoint = "https://developer.zhihu.com/api/v1/content/zhihu_search?" + urlencode({"Query": query, "Count": count})
        request = Request(endpoint, headers={
            "Authorization": "Bearer " + secret,
            "X-Request-Timestamp": str(int(time.time())),
            "Content-Type": "application/json",
        })
        try:
            with urlopen(request, timeout=20) as response:
                payload = json.loads(response.read().decode("utf-8"))
        except HTTPError as exc:
            if exc.code == 401:
                return {"ok": False, "code": "AUTH_INVALID", "message": "知乎 Access Secret 无效。"}
            if exc.code == 429:
                return {"ok": False, "code": "QUOTA_EXCEEDED", "message": "知乎搜索额度已用完。"}
            return {"ok": False, "code": "SEARCH_FAILED", "message": "知乎搜索暂时失败，请稍后再试。"}
        except (URLError, TimeoutError, OSError, ValueError):
            return {"ok": False, "code": "SEARCH_FAILED", "message": "无法连接知乎开放平台。"}
        return _normalize(payload, count)
    tool = cli_path()
    if tool.is_file():
        try:
            result = subprocess.run(
                [str(tool), "search", "zhihu", "--query", query, "--count", str(count)],
                capture_output=True, text=True, timeout=45, check=False,
            )
        except subprocess.TimeoutExpired:
            return {"ok": False, "code": "SEARCH_TIMEOUT", "message": "知乎搜索超时，请稍后再试。"}
        except OSError:
            return {"ok": False, "code": "CLI_UNAVAILABLE", "message": "无法启动知乎搜索工具。"}
        try:
            payload = json.loads(result.stdout or "{}")
        except json.JSONDecodeError:
            payload = {}
        if result.returncode:
            return {"ok": False, "code": "SEARCH_FAILED", "message": "知乎搜索暂时不可用，请检查授权或额度。"}
        return _normalize(payload, count)
    return {"ok": False, "code": "ACCESS_SECRET_REQUIRED", "message": "服务器未配置知乎 Access Secret，暂时不能搜索。"}


def _normalize(payload, count):
    if isinstance(payload, dict) and payload.get("Code") not in (None, 0, "0"):
        message = str(payload.get("Message") or "")
        if str(payload.get("Code")) == "30002" or "quota" in message.lower() or "额度" in message:
            return {"ok": False, "code": "QUOTA_EXCEEDED", "message": "知乎搜索额度已用完，额度恢复后可以继续搜索。"}
        return {"ok": False, "code": "SEARCH_FAILED", "message": "知乎搜索暂时失败，请稍后重试。"}
    rows = payload
    if isinstance(payload, dict):
        for key in ("results", "Results", "items", "Items", "data", "Data"):
            if key in payload:
                rows = payload[key]
                break
    if isinstance(rows, dict):
        for key in ("results", "Results", "items", "Items", "list", "List"):
            if isinstance(rows.get(key), list):
                rows = rows[key]
                break
    if not isinstance(rows, list):
        rows = []
    normalized = []
    for row in rows[:count]:
        if not isinstance(row, dict):
            continue
        normalized.append({
            "title": row.get("Title") or row.get("title") or "知乎内容",
            "author": row.get("AuthorName") or row.get("author_name") or row.get("Author") or row.get("author") or "知乎用户",
            "excerpt": row.get("ContentText") or row.get("content_text") or row.get("Summary") or row.get("summary") or row.get("Excerpt") or row.get("excerpt") or "",
            "url": row.get("Url") or row.get("url") or row.get("URL") or "",
            "content_id": str(row.get("ContentID") or row.get("content_id") or ""),
            "content_type": row.get("ContentType") or row.get("content_type") or "",
        })
    return {"ok": True, "results": normalized}
