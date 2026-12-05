"""Shared reading, note and journal storage."""
from datetime import datetime
import json
import os
import uuid

from backend.config import root
from backend.database.connection import connect

DEMO_ARTICLES = [
    {"id": "a1", "offset": -1, "time": "09:32", "title": "为什么我们有时候需要独处？", "type": "知乎文章",
     "text": "独处并不一定意味着孤独。有时候，暂时离开人群，能够让我们更清楚地感受到自己的节奏。一个人吃饭、散步或者阅读，也可以是充实的日常。"},
    {"id": "a2", "offset": -1, "time": "09:15", "title": "如何理解《月亮与六便士》中的理想与现实？", "type": "知乎问答",
     "text": "文学作品中的理想与现实，常常并不是简单的对立。人物做出的选择会让读者重新思考：我们所羡慕的，究竟是某一种生活，还是选择生活的自由？"},
    {"id": "a3", "offset": -1, "time": "08:46", "title": "阅读给我们带来了什么？", "type": "知乎文章",
     "text": "阅读不一定需要带来明确的知识或者结论。它也可以提供一个暂时停留的空间，让某些原本难以说清的想法逐渐浮现。"},
    {"id": "a4", "offset": -2, "time": "20:10", "title": "为什么有些平常的小事会被记很久？", "type": "知乎文章",
     "text": "有些回忆并不来自重要的时刻，而是普通日子里一个细小的片段。多年之后，重新想起它们，仍然会有熟悉的感受。"},
]
DEMO_NOTES = [
    ("lite-note-01", 0, "08:45", "zhihu-2544946903432148751", "我羡慕的是他做选择时的坚定。"),
    ("lite-note-02", 0, "09:02", "zhihu-2544946903432148751", "我其实不太认同他对待家人的方式。看到这儿还挺生气的。"),
    ("lite-note-03", 0, "09:28", "zhihu-2544946903432148751", "有时候觉得自己想要的东西太多了，反而不知道该怎么选。"),
    ("lite-note-04", 0, "10:07", "zhihu-2544946903432148751", "真让我选，我可能还是会先留着这份工作。看书的时候倒是挺敢想。"),
    ("lite-note-05", 0, "10:24", "zhihu-2544946903432148751", "说不上来。也许我羡慕的是他不用跟每个人解释。"),
    ("lite-note-06", -1, "07:58", "a1", "一个人走路的时候，好像更容易注意到平时忽略的事情。"),
    ("lite-note-07", -1, "20:40", None, "昨晚没回消息，今天见面又聊了半天。人多我想走，真不叫我又有点失落。"),
    ("lite-note-08", -2, "21:35", "a3", "这两天划了好几处，合上书就想不起来刚刚到底在看什么。"),
    ("lite-note-09", -3, "22:04", None, "最近做了很多事情，但好像很少有时间认真想想自己到底想做什么。"),
    ("lite-note-10", -4, "18:56", "a4", "下班路上闻见有人烤红薯。我已经走过去了，还是掉头买了一个。"),
    ("lite-note-11", -5, "21:14", None, "读到那句话想发给她，点开聊天框又关了。也不是非得有人接着说。"),
    ("lite-note-12", -6, "07:25", None, "雨停了，楼下那把蓝伞还挂着。昨晚就看见它了。"),
]
DEMO_JOURNALS = [
    {"id": "lite-journal-01", "offset": -1, "time": "22:18", "title": "走回来的那段路",
     "text": "下午聚餐时坐得有点久，出来想一个人走会儿，就没跟他们一起打车。走到小区门口才想起来，刚才还说到那家面馆，下次想去试试。",
     "sources": ["lite-note-06", "lite-note-07"]},
    {"id": "lite-journal-02", "offset": -3, "time": "22:36", "title": "书还摊在桌上",
     "text": "今天回了好多消息，晚上把书翻开，没读几页就开始看手机。前天夹进去的地铁票还在原处。",
     "sources": ["lite-note-09"]},
    {"id": "lite-journal-03", "offset": -6, "time": "22:09", "title": "楼下那把蓝伞",
     "text": "早上出门看见那把蓝伞还在楼梯口，晚上回来就没了。应该是主人收走了。",
     "sources": ["lite-note-12"]},
]


def now_parts():
    current = datetime.now().astimezone()
    return current.isoformat(timespec="seconds"), current.strftime("%Y-%m-%d"), current.strftime("%H:%M")


def shift_date(offset):
    current = datetime.now().astimezone()
    from datetime import timedelta
    return (current + timedelta(days=offset)).strftime("%Y-%m-%d")


def ensure_user(user_id):
    with connect() as db:
        db.execute(
            """INSERT OR IGNORE INTO preferences
            (user_id,tone,reply_length,follow_up_frequency,memory_permission,reading_interests,note_assist_permission,demo_loaded,sample_loaded)
            VALUES (?,?,?,?,?,?,?,?,?)""",
            (user_id, "自然随意", "简短", "较少", 1, "", 0, 0, 0),
        )
        ensure_sample_data(db, user_id)


def preferences(user_id):
    ensure_user(user_id)
    with connect() as db:
        return dict(db.execute("SELECT * FROM preferences WHERE user_id=?", (user_id,)).fetchone())


def update_preferences(user_id, data):
    ensure_user(user_id)
    interests = data.get("reading_interests", "")
    if not isinstance(interests, str):
        interests = ""
    permission = int(bool(data.get("memory_permission", True)))
    with connect() as db:
        old = db.execute("SELECT memory_permission FROM preferences WHERE user_id=?", (user_id,)).fetchone()[0]
        db.execute(
            """UPDATE preferences SET tone=?,reply_length=?,follow_up_frequency=?,memory_permission=?,
            reading_interests=?,note_assist_permission=? WHERE user_id=?""",
            (data.get("tone", "自然随意"), data.get("reply_length", "简短"), data.get("follow_up_frequency", "较少"),
             permission, interests[:500], int(bool(data.get("note_assist_permission", False))), user_id),
        )
        if old and not permission:
            db.execute("UPDATE notes SET memory_permission=0 WHERE user_id=?", (user_id,))
            db.execute("UPDATE memories SET memory_permission=0 WHERE user_id=?", (user_id,))
            db.execute("UPDATE journals SET memory_permission=0 WHERE user_id=?", (user_id,))


def add_message(user_id, role, content, session_id, content_id):
    message_id = "msg_" + uuid.uuid4().hex[:10]
    created, _, _ = now_parts()
    with connect() as db:
        db.execute(
            "INSERT INTO messages(id,user_id,role,content,session_id,content_id,created_at) VALUES(?,?,?,?,?,?,?)",
            (message_id, user_id, role, content, session_id, content_id, created),
        )
    return message_id


def recent_messages(user_id, session_id, limit=8, exclude=None):
    with connect() as db:
        rows = db.execute(
            """SELECT id,role,content FROM messages
            WHERE user_id=? AND session_id=? AND id<>? ORDER BY created_at DESC LIMIT ?""",
            (user_id, session_id, exclude or "", limit),
        ).fetchall()
    return [dict(row) for row in reversed(rows)]


def messages_for_content(user_id, content_id):
    with connect() as db:
        rows = db.execute(
            """SELECT id,role,content,session_id,content_id,created_at FROM messages
            WHERE user_id=? AND content_id=? ORDER BY created_at ASC LIMIT 80""",
            (user_id, content_id),
        ).fetchall()
    return [dict(row) for row in rows]


def save_note(user_id, text, *, content_id="", content_url="", content_title="", source_message_id=None,
              record_mode="original", note_id=None, is_demo=False, entry_date="", entry_time="",
              original_text=None, note_text=None):
    created, today, clock = now_parts()
    note_id = note_id or "note_" + uuid.uuid4().hex[:10]
    original = original_text if original_text is not None else text
    polished = note_text if note_text is not None else original
    with connect() as db:
        permission = db.execute("SELECT memory_permission FROM preferences WHERE user_id=?", (user_id,)).fetchone()[0]
        db.execute(
            """INSERT OR REPLACE INTO notes
            (note_id,user_id,content_id,source_message_ids,original_text,note_text,record_mode,memory_permission,
             content_url,content_title,entry_date,entry_time,is_demo,created_at)
            VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (note_id, user_id, content_id[:200], json.dumps([source_message_id] if source_message_id else [], ensure_ascii=False),
             original, polished, record_mode, permission, content_url[:1000], content_title[:300], entry_date or today,
             entry_time or clock, int(bool(is_demo)), created),
        )
    return note_id


def delete_note(user_id, note_id):
    with connect() as db:
        cursor = db.execute("DELETE FROM notes WHERE note_id=? AND user_id=?", (note_id, user_id))
        return cursor.rowcount > 0


def upsert_history(user_id, item):
    created, today, clock = now_parts()
    history_id = str(item.get("id") or item.get("content_id") or "read_" + uuid.uuid4().hex[:10])[:180]
    with connect() as db:
        db.execute(
            """INSERT INTO reading_history
            (id,user_id,content_id,title,author,source_type,excerpt,url,opened_at,entry_date,entry_time,capture_mode,is_demo,platform)
            VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)
            ON CONFLICT(user_id, id) DO UPDATE SET
              title=excluded.title, author=excluded.author, excerpt=excluded.excerpt, url=excluded.url,
              opened_at=excluded.opened_at, entry_date=excluded.entry_date, entry_time=excluded.entry_time,
              capture_mode=excluded.capture_mode, is_demo=excluded.is_demo, platform=excluded.platform""",
            (history_id, user_id, str(item.get("content_id") or item.get("contentId") or history_id)[:200],
             str(item.get("title") or "未命名")[:300], str(item.get("author") or "")[:200],
             str(item.get("type") or item.get("source_type") or "")[:80], str(item.get("excerpt") or item.get("text") or "")[:7000],
             str(item.get("url") or item.get("sourceUrl") or "")[:1000], item.get("openedAt") or created,
             item.get("date") or today, item.get("time") or clock, str(item.get("captureMode") or item.get("capture_mode") or "user-reading")[:40],
             int(bool(item.get("isDemo") or item.get("is_demo"))), str(item.get("platform") or "web")[:40]),
        )
    return history_id


def delete_history(user_id, history_id):
    with connect() as db:
        cursor = db.execute("DELETE FROM reading_history WHERE id=? AND user_id=?", (history_id, user_id))
        return cursor.rowcount > 0


def save_journal(user_id, item):
    created, today, clock = now_parts()
    journal_id = str(item.get("id") or item.get("journal_id") or "journal_" + uuid.uuid4().hex[:10])[:80]
    sources = item.get("sources") or item.get("source_note_ids") or []
    if not isinstance(sources, list):
        sources = []
    with connect() as db:
        previous = db.execute(
            "SELECT title, content FROM journals WHERE user_id=? AND journal_id=?", (user_id, journal_id)
        ).fetchone()
        db.execute(
            """INSERT INTO journals
            (journal_id,user_id,entry_date,entry_time,title,content,source_note_ids,source_refs,status,is_demo,has_demo_sources,created_at,updated_at)
            VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)
            ON CONFLICT(user_id, journal_id) DO UPDATE SET
              title=excluded.title, content=excluded.content, source_note_ids=excluded.source_note_ids,
              source_refs=excluded.source_refs, status=excluded.status, has_demo_sources=excluded.has_demo_sources,
              updated_at=excluded.updated_at""",
            (journal_id, user_id, item.get("date") or today, item.get("time") or clock,
             str(item.get("title") or "无标题日记")[:300], str(item.get("text") or item.get("content") or ""),
             json.dumps(sources, ensure_ascii=False), json.dumps(item.get("sourceRefs") or [], ensure_ascii=False),
             item.get("status") or "saved", int(bool(item.get("isDemo") or item.get("is_demo"))),
             int(bool(item.get("hasDemoSources") or item.get("has_demo_sources"))), created, created),
        )
        if "memoryPermission" in item or "memory_permission" in item:
            allowed = item.get("memoryPermission", item.get("memory_permission"))
            db.execute(
                "UPDATE journals SET memory_permission=? WHERE user_id=? AND journal_id=?",
                (int(bool(allowed)), user_id, journal_id),
            )
    new_title = str(item.get("title") or "无标题日记")[:300]
    new_text = str(item.get("text") or item.get("content") or "")
    if previous is None:
        add_journal_version(user_id, journal_id, new_title, new_text, "初次保存")
    elif previous["content"] != new_text or previous["title"] != new_title:
        add_journal_version(user_id, journal_id, previous["title"], previous["content"], "保存前")
    return journal_id


def add_journal_version(user_id, journal_id, title, content, instruction):
    title = str(title or "")[:300]
    content = str(content or "")
    with connect() as db:
        same = db.execute(
            """SELECT version FROM journal_versions
            WHERE user_id=? AND journal_id=? AND title=? AND content=?
            ORDER BY version DESC LIMIT 1""",
            (user_id, journal_id[:80], title, content),
        ).fetchone()
        if same:
            return int(same["version"])
        current = db.execute(
            "SELECT COALESCE(MAX(version), 0) AS version FROM journal_versions WHERE user_id=? AND journal_id=?",
            (user_id, journal_id[:80]),
        ).fetchone()
        version = int(current["version"] or 0) + 1
        created, _, _ = now_parts()
        db.execute(
            """INSERT INTO journal_versions(id,user_id,journal_id,version,title,content,instruction,created_at)
            VALUES(?,?,?,?,?,?,?,?)""",
            ("ver_" + uuid.uuid4().hex[:12], user_id, journal_id[:80], version, title, content, str(instruction)[:500], created),
        )
    return version


def update_journal(user_id, journal_id, item, instruction="修改前"):
    updated, _, _ = now_parts()
    with connect() as db:
        current = db.execute("SELECT * FROM journals WHERE journal_id=? AND user_id=?", (journal_id, user_id)).fetchone()
        if not current:
            return False
        previous = {"title": current["title"], "content": current["content"]}
    title = str(item.get("title", previous["title"]))[:300]
    content = str(item.get("text", item.get("content", previous["content"])))
    changed = content != previous["content"] or title != previous["title"]
    if changed:
        add_journal_version(user_id, journal_id, previous["title"], previous["content"], instruction)
    with connect() as db:
        db.execute(
            "UPDATE journals SET title=?, content=?, updated_at=? WHERE journal_id=? AND user_id=?",
            (title, content, updated, journal_id, user_id),
        )
        if "memoryPermission" in item or "memory_permission" in item:
            allowed = item.get("memoryPermission", item.get("memory_permission"))
            db.execute(
                "UPDATE journals SET memory_permission=? WHERE journal_id=? AND user_id=?",
                (int(bool(allowed)), journal_id, user_id),
            )
    return True


def update_note_text(user_id, note_id, text):
    with connect() as db:
        cursor = db.execute(
            "UPDATE notes SET note_text=? WHERE note_id=? AND user_id=?",
            (str(text), note_id, user_id),
        )
        return cursor.rowcount > 0


def journal_versions(user_id, journal_id):
    with connect() as db:
        rows = db.execute(
            """SELECT version, title, content, instruction, created_at FROM journal_versions
            WHERE user_id=? AND journal_id=? ORDER BY version ASC""",
            (user_id, journal_id),
        ).fetchall()
    return [dict(row) for row in rows]


def restore_journal_version(user_id, journal_id, version):
    with connect() as db:
        current = db.execute(
            "SELECT title, content FROM journals WHERE user_id=? AND journal_id=?", (user_id, journal_id)
        ).fetchone()
        target = db.execute(
            """SELECT title, content FROM journal_versions
            WHERE user_id=? AND journal_id=? AND version=?""",
            (user_id, journal_id, int(version)),
        ).fetchone()
    if not current or not target:
        return None
    if current["content"] == target["content"] and current["title"] == target["title"]:
        return {"title": target["title"], "text": target["content"], "restored_version": int(version), "version": None}
    update_journal(user_id, journal_id, {"title": target["title"], "text": target["content"]}, f"恢复到版本{int(version)}之前")
    return {"title": target["title"], "text": target["content"], "restored_version": int(version)}


def delete_journal(user_id, journal_id):
    with connect() as db:
        cursor = db.execute("DELETE FROM journals WHERE journal_id=? AND user_id=?", (journal_id, user_id))
        return cursor.rowcount > 0


def save_decision(user_id, message_id, session_id, decision):
    with connect() as db:
        db.execute(
            "INSERT INTO decisions(id,user_id,message_id,session_id,decision_json) VALUES(?,?,?,?,?)",
            ("decision_" + uuid.uuid4().hex[:10], user_id, message_id, session_id, json.dumps(decision, ensure_ascii=False)),
        )


def _overlap_score(query, document):
    stop = set("的了是在有和与或也就都还把被给而及这那不没很到说")
    def grams(value):
        chars = [char for char in value if "\u4e00" <= char <= "\u9fff"]
        return {chars[index] + chars[index + 1] for index in range(len(chars) - 1) if not (chars[index] in stop and chars[index + 1] in stop)}
    return len(grams(query) & grams(document))


def related_notes(user_id, text):
    prefs = preferences(user_id)
    if not prefs["memory_permission"]:
        return []
    with connect() as db:
        saved = [dict(row) for row in db.execute(
            "SELECT note_id,note_text,original_text,content_id,content_title FROM notes WHERE user_id=? AND memory_permission=1 ORDER BY created_at DESC LIMIT 100",
            (user_id,),
        )]
        journals = [dict(row) for row in db.execute(
            "SELECT journal_id,title,content FROM journals WHERE user_id=? AND memory_permission=1 ORDER BY updated_at DESC LIMIT 40",
            (user_id,),
        )]
    ranked = []
    for item in saved:
        haystack = item.get("note_text") or ""
        score = _overlap_score(text, haystack)
        if score >= 2:
            ranked.append((score, {"note_id": item["note_id"], "note_text": haystack, "content_id": item["content_id"], "content_title": item.get("content_title") or "", "source": "note", "memory_permission": True}))
    for item in journals:
        haystack = item.get("content") or ""
        score = _overlap_score(text, haystack)
        if score >= 2:
            ranked.append((score, {"note_id": item["journal_id"], "note_text": haystack[:600], "content_id": "", "content_title": item.get("title") or "", "source": "journal", "memory_permission": True}))
    ranked.sort(key=lambda pair: pair[0], reverse=True)
    return [item for _, item in ranked[:3]]


def _article(row):
    platform = row["platform"] or "web"
    return {
        "id": row["id"],
        "contentId": row["content_id"],
        "title": row["title"],
        "author": row["author"],
        "type": row["source_type"] or ("知乎内容" if platform == "zhihu" else "阅读"),
        "text": row["excerpt"] or "",
        "sourceUrl": row["url"] or "",
        "url": row["url"] or "",
        "openedAt": row["opened_at"],
        "date": row["entry_date"],
        "time": row["entry_time"],
        "captureMode": row["capture_mode"],
        "isDemo": bool(row["is_demo"]),
        "platform": platform,
        "contentScope": "summary" if platform == "zhihu" else "local",
    }


def _note(row):
    return {
        "id": row["note_id"],
        "article": row["content_id"] or None,
        "date": row["entry_date"],
        "time": row["entry_time"],
        "text": row["note_text"],
        "original_text": row["original_text"],
        "record_mode": row["record_mode"],
        "content_title": row["content_title"],
        "content_url": row["content_url"],
        "isDemo": bool(row["is_demo"]),
        "memory_permission": bool(row["memory_permission"]),
    }


def _journal(row):
    try:
        sources = json.loads(row["source_note_ids"] or "[]")
    except json.JSONDecodeError:
        sources = []
    try:
        refs = json.loads(row["source_refs"] or "[]")
    except json.JSONDecodeError:
        refs = []
    return {
        "id": row["journal_id"],
        "date": row["entry_date"],
        "time": row["entry_time"],
        "title": row["title"],
        "text": row["content"],
        "sources": sources,
        "sourceRefs": refs,
        "isDemo": bool(row["is_demo"]),
        "hasDemoSources": bool(row["has_demo_sources"]),
        "memoryPermission": bool(row["memory_permission"]) if "memory_permission" in row.keys() else False,
        "status": row["status"],
    }


def library(user_id):
    ensure_user(user_id)
    with connect() as db:
        articles = [_article(row) for row in db.execute(
            "SELECT * FROM reading_history WHERE user_id=? ORDER BY opened_at DESC", (user_id,)
        )]
        notes = [_note(row) for row in db.execute(
            "SELECT * FROM notes WHERE user_id=? ORDER BY created_at DESC", (user_id,)
        )]
        journals = [_journal(row) for row in db.execute(
            "SELECT * FROM journals WHERE user_id=? ORDER BY created_at DESC", (user_id,)
        )]
    return {"articles": articles, "notes": notes, "journals": journals}


def sample_data_enabled():
    return os.getenv("SAMEPAGE_SAMPLE_DATA", "1") != "0"


def ensure_sample_data(db, user_id):
    """Import the bundled sample library once, for an account with no records yet."""
    if not sample_data_enabled():
        return False
    row = db.execute("SELECT sample_loaded FROM preferences WHERE user_id=?", (user_id,)).fetchone()
    if not row or row["sample_loaded"]:
        return False
    has_records = any(
        db.execute(f"SELECT 1 FROM {table} WHERE user_id=? LIMIT 1", (user_id,)).fetchone()
        for table in ("messages", "notes", "journals", "reading_history")
    )
    imported = False
    if not has_records:
        seed_shared_library(db, user_id)
        imported = True
    db.execute("UPDATE preferences SET sample_loaded=1 WHERE user_id=?", (user_id,))
    return imported


def shared_demo():
    fixture = root() / "data" / "demo" / "shared-library.json"
    return json.loads(fixture.read_text(encoding="utf-8")) if fixture.is_file() else {}


def conversations(user_id):
    ensure_user(user_id)
    with connect() as db:
        rows = db.execute(
            """SELECT id,role,content,session_id,content_id,created_at FROM messages
            WHERE user_id=? ORDER BY created_at ASC, rowid ASC""",
            (user_id,),
        ).fetchall()
        flags = db.execute("SELECT demo_loaded, sample_loaded FROM preferences WHERE user_id=?", (user_id,)).fetchone()
        demo = flags["demo_loaded"]
        # Bundled conversations belong to the bundled rows: once those are cleared, hide them too.
        sample = bool(flags["sample_loaded"]) and bool(
            db.execute("SELECT 1 FROM journals WHERE user_id=? AND is_demo=1 LIMIT 1", (user_id,)).fetchone()
        )
        titles = {row["id"]: row["title"] for row in db.execute("SELECT id,title FROM reading_history WHERE user_id=?", (user_id,))}
    grouped = {}
    for row in rows:
        grouped.setdefault(row["session_id"], []).append(row)
    items = []
    for session_id, messages in grouped.items():
        content_id = messages[-1]["content_id"]
        items.append({
            "sessionId": session_id,
            "title": titles.get(content_id) or "共读对话",
            "startedAt": messages[0]["created_at"],
            "isDemo": False,
            "source": {"id": content_id, "title": titles.get(content_id) or "", "summary": ""},
            "messages": [{"id": item["id"], "role": item["role"], "content": item["content"], "createdAt": item["created_at"]} for item in messages if item["role"] in ("user", "assistant")],
        })
    if demo:
        demo_file = root() / "data" / "demo" / "reading-conversations.json"
        if demo_file.is_file():
            try:
                payload = json.loads(demo_file.read_text(encoding="utf-8"))
            except json.JSONDecodeError:
                payload = []
            for item in payload:
                item = dict(item)
                item["isDemo"] = True
                items.append(item)
    if sample and sample_data_enabled():
        existing = {item["sessionId"] for item in items}
        items.extend({**item, "isDemo": True} for item in shared_demo().get("conversations", [])
                     if item["sessionId"] not in existing)
    return {"conversations": items}


def seed_shared_library(db, user_id):
    data = shared_demo()
    # Only published library fields can enter the recipient's account.
    fields = {
        "reading_history": "id content_id title author source_type excerpt url opened_at entry_date entry_time capture_mode platform",
        "notes": "note_id content_id source_message_ids original_text note_text record_mode created_at content_url content_title entry_date entry_time",
        "journals": "journal_id entry_date entry_time title content source_note_ids source_refs status has_demo_sources created_at updated_at",
    }
    for table, names in fields.items():
        columns = names.split()
        values = ",".join("?" for _ in range(len(columns) + 2))
        db.executemany(
            f"INSERT OR IGNORE INTO {table} (user_id,is_demo,{','.join(columns)}) VALUES ({values})",
            [(user_id, 1, *(row.get(column) for column in columns)) for row in data.get(table, [])],
        )
    for version in data.get("journal_versions", []):
        db.execute(
            """INSERT OR IGNORE INTO journal_versions
               (id,user_id,journal_id,version,title,content,instruction,created_at)
               SELECT ?,?,?,?,?,?,?,? WHERE EXISTS
               (SELECT 1 FROM journals WHERE user_id=? AND journal_id=? AND is_demo=1)""",
            (uuid.uuid5(uuid.NAMESPACE_URL, f"samepage:{user_id}:{version['id']}").hex, user_id,
             version["journal_id"], version["version"], version["title"], version["content"],
             version["instruction"], version["created_at"], user_id, version["journal_id"]),
        )


def seed_demo(user_id):
    ensure_user(user_id)
    with connect() as db:
        if db.execute("SELECT demo_loaded FROM preferences WHERE user_id=?", (user_id,)).fetchone()[0]:
            seed_shared_library(db, user_id)
            db.execute("UPDATE preferences SET sample_loaded=1 WHERE user_id=?", (user_id,))
            already_loaded = True
        else:
            already_loaded = False
    if already_loaded:
        return library(user_id) | {"already": True}
    fixture = root() / "data" / "demo" / "zhihu_content.json"
    if fixture.is_file():
        raw = json.loads(fixture.read_text(encoding="utf-8"))
        content = raw["content"]
        upsert_history(user_id, {
            "id": "zhihu-" + content["ContentID"],
            "content_id": content["ContentID"],
            "title": content["Title"],
            "author": content.get("AuthorName") or "",
            "type": "知乎回答",
            "excerpt": content.get("ContentText") or "",
            "url": content.get("Url") or "",
            "date": shift_date(0),
            "time": "08:30",
            "captureMode": "demo",
            "isDemo": True,
            "platform": "zhihu",
        })
    for article in DEMO_ARTICLES:
        upsert_history(user_id, {
            "id": article["id"], "content_id": article["id"], "title": article["title"], "type": article["type"],
            "excerpt": article["text"], "date": shift_date(article["offset"]), "time": article["time"],
            "captureMode": "demo", "isDemo": True, "platform": "demo",
        })
    for note_id, offset, clock, article, text in DEMO_NOTES:
        save_note(user_id, text, content_id=article or "", note_id=note_id, is_demo=True,
                  entry_date=shift_date(offset), entry_time=clock, record_mode="original")
    for journal in DEMO_JOURNALS:
        save_journal(user_id, {
            "id": journal["id"], "date": shift_date(journal["offset"]), "time": journal["time"],
            "title": journal["title"], "text": journal["text"], "sources": journal["sources"],
            "isDemo": True, "hasDemoSources": True, "status": "saved",
        })
    with connect() as db:
        seed_shared_library(db, user_id)
        db.execute("UPDATE preferences SET demo_loaded=1, sample_loaded=1 WHERE user_id=?", (user_id,))
    return library(user_id) | {"already": False}


def clear_demo(user_id):
    with connect() as db:
        db.execute("""DELETE FROM journal_versions WHERE user_id=? AND journal_id IN
                      (SELECT journal_id FROM journals WHERE user_id=? AND is_demo=1)""", (user_id, user_id))
        db.execute("DELETE FROM reading_history WHERE user_id=? AND is_demo=1", (user_id,))
        db.execute("DELETE FROM notes WHERE user_id=? AND is_demo=1", (user_id,))
        db.execute("DELETE FROM journals WHERE user_id=? AND is_demo=1", (user_id,))
        db.execute("UPDATE preferences SET demo_loaded=0, sample_loaded=1 WHERE user_id=?", (user_id,))
    return library(user_id)
