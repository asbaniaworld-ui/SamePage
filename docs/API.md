# API

本地进程同时提供页面和接口。身份是 HttpOnly cookie `samepage_session`。下面只列当前实现。

## 状态和资料

- `GET /health`：`{"ok": true}`。
- `GET /api/state`：模型是否配置、是否测试模式、知乎是否配置、交流偏好。
- `GET /api/library`：文章、随记、日记。
- `GET /api/notes`、`GET /api/history`、`GET /api/journals`、`GET /api/conversations`。
- `GET /api/messages?content_id=`：某篇阅读下的消息。
- `POST /api/history`：打开阅读时写入浏览记录。
- `POST /api/notes`：气泡「记下来」或手动保存。正文按原话写入 `original_text` 和 `note_text`。
- `PATCH /api/notes/{id}`：只改展示文本 `note_text`，`original_text` 不动。
- `PATCH /api/journals/{id}`、`DELETE /api/notes/{id}`、`DELETE /api/history/{id}`、`DELETE /api/journals/{id}`。删除日记不删除随记。
- `GET /api/journals/{id}/versions`：该日记的版本列表。
- `POST /api/journals/{id}/restore`，正文 `{"version": 1}`：先把当前正文存成「恢复前」，再写回指定版本。不改随记。
- 保存日记时可以带 `memoryPermission`。缺省为 false，未授权的日记不进记忆检索。
- `POST /api/preferences`：语气、长度、追问频率、阅读兴趣、记忆授权。
- `POST /api/demo/seed`、`DELETE /api/demo`：加载或只清除 `is_demo` 数据。

## 即聊即记

`POST /api/chat`

请求：`text`、`session_id`、`context`。`context` 含 `title`、`author`、`excerpt`、`selected_text`、`paragraph_index`、`content_id`、`url`、`is_demo`。

响应里的 `decision` 在回复生成前确定，包含：

- `intent`
- `strategy`：S01–S08
- `strategy_label`
- `reason`
- `reply_length`：`short`、`medium`、`long`
- `ask_follow_up`
- `retrieve_memory`
- `search_zhihu`
- `record_action`：`save`、`confirm`、`none`
- `tools`：上下文、记忆、记录、知乎和回复的实际结果

`save_note` 为真时才表示数据库已经写入。`note_ids` 可以有多条。

`POST /api/zhihu/search`：没有 Access Secret 时返回失败，不编造结果。

## 日记

`POST /api/companion/chat`：NDJSON，`delta` 后接 `{"type":"done"}`。没有密钥时 HTTP 503 `credential_unavailable`。

`POST /api/journal/generate`：输入选中随记、对话和本次用户发言。编辑指令、确认语和用户要求排除的内容不会当作日记素材。没有密钥时 503，不返回拼接正文。测试模式只回传第一条用户素材，并在标题标明测试模型。

`POST /api/journal/edit`

请求：`content`、`instruction`、`title`、`notes`、可选 `journal_id`。

规则可以直接处理：

- 「把第二段删掉。」删除对应段落，其余不动，指令不进入正文。
- 「最后加一句……」只追加这一句。
- 「第一段保留我的原话。」用随记原话替换第一段。
- 「这一段不是我想表达的意思。」没有段落序号时不改正文，并询问是哪一段。

「写得随意一点」这类文风修改需要模型。没有密钥时 503。测试模式保持原文，并说明测试模型不会改写文风。

带 `journal_id` 且确实改动时，旧正文写入 `journal_versions`，再更新日记。更新日记不改随记。
