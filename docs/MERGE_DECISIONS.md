# 整合决定

## 保留

| 决定 | 原因 |
|---|---|
| 两个聊天入口 | Companion 走 `POST /api/chat`，按文章 session 写入 `messages`。Journal 走 `POST /api/companion/chat`，不写这张表 |
| A 的 S01–S08 与记录规则 | 原话、选区、上一句、多条消息、否定保护、范围不清时确认、当轮偏好都在 `companion.py` |
| B 的两阶段日记 | `extract_journal_material` 之后才成文。没有可核验素材返回 422 `no_journal_material`。没有密钥返回 `credential_unavailable` |
| B 的确认队列 | `saveSharedLibrary` 必须收到 `ok === true` 才更新前端。面板和阅读空间的随记、浏览记录同样等待确认 |
| 日记默认不进共读记忆 | `journals.memory_permission` 默认 0。总开关关闭后随记和日记都不可检索 |
| 演示标记 | 静态文章 `is_demo`。清除演示只删 `is_demo` 行。阅读对话只有数据本身是演示时才显示「演示」 |

## 不保留

| 决定 | 原因 |
|---|---|
| 保存成功后整段换成「已记进这篇文章的随记了。」 | 这会跳过书友回应。测试模型下回复仍带「已按原话记下」，并标明不是 DeepSeek |
| 浏览库用 HAVING 滤掉只打开的文章 | 互动优先只作为排序 |
| Cookie 改写 `.env` | 密钥只从环境和本地 `.env` 读取 |
| 生成日记后立刻保存 | 草稿要等用户确认 |
| 把整份 localStorage 当第二份主数据 | SQLite 是正式记录。localStorage 只缓存界面 |
| 把 Daily Chat 写进阅读消息表 | 已保存日记用 `source_refs` 关联整理对话 |

## 本轮不做

账号、多设备同步、向量检索、启用空的 `memories` 表、真实 DeepSeek 或知乎连通性验收。
