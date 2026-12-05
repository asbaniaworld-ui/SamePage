# 数据库

SQLite 文件默认在 `data/runtime/samepage.sqlite3`。可用 `DATABASE_PATH` 改位置。`schema.sql` 每次启动执行，新表用 `CREATE TABLE IF NOT EXISTS`。

主键按用户隔开：`notes(user_id, note_id)`、`reading_history(user_id, id)`、`journals(user_id, journal_id)`。

## 表

- `preferences`：语气、回复长度、追问频率、阅读兴趣、记忆授权、是否已加载演示。
- `messages`：即聊即记和共读消息。
- `notes`：`original_text` 是原话，`note_text` 是展示文本。原话保存时两者相同。轻度整理只有在分句都能在原话中找到时才让 `note_text` 不同，并记下 `record_mode`。同时保存来源文章、链接、标题、日期、时间和 `source_message_ids`。
- `reading_history`：打开过的阅读。`is_demo` 标演示。
- `journals`：`source_note_ids` 和 `source_refs` 是 JSON。`memory_permission` 默认 0，和随记的授权分开。删除日记不删除随记。
- `journal_versions`：初次保存、编辑前和恢复前都会记一行。`version` 从 1 递增。恢复只改日记正文。
- `decisions`：每轮策略 JSON。
- `memories`：表还在，当前检索不读写它。

检索用汉字二元组重叠，至少重合 2 组才返回。随记和日记都要 `memory_permission=1`。关掉总记忆开关时，两者一起关掉。没有向量索引，也没有知识图谱。

演示行的 `is_demo=1`。`DELETE /api/demo` 只删这些行。
