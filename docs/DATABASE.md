# 数据库

默认文件 `data/runtime/samepage.sqlite3`。可用 `DATABASE_PATH` 换路径。结构在 `backend/database/schema.sql`。已有库启动时会补 `journals.memory_permission`。

所有业务行都带 `user_id`。

| 表 | 用途 |
|---|---|
| `users` | Cookie 对应用户 |
| `preferences` | 语气、长度、追问、兴趣、`memory_permission`、`demo_loaded` |
| `reading_history` | 打开过的文章。`is_demo` 标记演示 |
| `messages` | 共读消息。按 `session_id` 与 `content_id` 隔离。不含 Daily Chat |
| `notes` | 随记。保留 `original_text` 与 `note_text`，以及来源消息和文章 |
| `journals` | 已确认日记。`memory_permission` 默认 0。`source_refs` 可指向整理对话 |
| `journal_versions` | 标题、正文和编辑指令。相同标题加正文不重复记版本 |
| `decisions` | 共读本轮策略，供调试 |
| `memories` | 表还在。总开关关闭时会被写成不可检索。当前没有插入新记忆 |

浏览列表的 SQL 不再用 HAVING 过滤。排序是：有随记或用户消息的在前，其次按最近互动，再按 `opened_at`。返回里的 `date` / `time` 仍是打开时间。`interaction_at`、`note_count`、`message_count` 另给。

删除随记或日记后，记忆检索不再读到它们。恢复日记版本只 `UPDATE journals`。

演示数据与正式数据靠 `is_demo` 区分。`DELETE /api/demo` 只删这些行。
