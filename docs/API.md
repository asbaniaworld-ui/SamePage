# API

除静态页外，接口都要求同一枚会话 Cookie。错误体用 `error` 或 `code` + `message`。响应和日志不回显密钥。

## 阅读与共读

| 方法 | 路径 | 行为 |
|---|---|---|
| GET | `/health` | `{ok:true}` |
| GET | `/api/state` | 偏好、`model.configured`、`model.test_mode`、知乎是否配置。不返回密钥 |
| POST | `/api/chat` | 共读。按 `session_id` 与文章隔离，写入 `messages`。保存成功时仍生成回复 |
| GET | `/api/messages?content_id=` | 该文章的共读消息 |
| POST | `/api/history` | 写入或更新浏览记录，须返回 `ok:true` |
| GET | `/api/history` | 当前用户的浏览记录 |
| DELETE | `/api/history/{id}` | 删除浏览记录 |
| POST | `/api/zhihu/search` | 摘要和原文链接。未配置 Access Secret 时 503 |

`POST /api/chat` 的 `web_search:true` 会按用户原句搜索。没有结果时说明未检索到，不把常识说成社区观点。

## 随记、日记、偏好

| 方法 | 路径 | 行为 |
|---|---|---|
| GET/POST | `/api/notes` | 列表 / 保存。保存返回 `ok` 与 `note_id` |
| PATCH/DELETE | `/api/notes/{id}` | 改原文或删除 |
| GET | `/api/library` | 全部打开过的文章、随记、日记。有互动的在前 |
| GET | `/api/conversations` | 共读会话。演示会话带 `isDemo` |
| POST | `/api/companion/chat` | Daily Chat，`application/x-ndjson`。不写 `messages` |
| POST | `/api/journal/generate` | 草稿。无素材 422 `no_journal_material`。无密钥 503 `credential_unavailable`。不入库 |
| POST | `/api/journal/edit` | 规则或文风修改。有变化时记版本 |
| GET/POST | `/api/journals` | 列表 / 确认保存 |
| PATCH/DELETE | `/api/journals/{id}` | 改标题正文或删除。删除同时去掉版本 |
| GET | `/api/journals/{id}/versions` | 历史版本 |
| POST | `/api/journals/{id}/restore` | 恢复到指定版本，不改随记 |
| POST | `/api/preferences` | 语气、长度、追问、兴趣、记忆总开关 |
| POST | `/api/demo/seed` | 写入标记为演示的样例 |
| DELETE | `/api/demo` | 只删除 `is_demo` 数据 |

没有 `POST /api/settings/model`。请求它得到 404，`.env` 不变。

测试模型开启时，`/api/state` 的 `configured` 可以为 true，同时 `test_mode` 为 true。这不是 DeepSeek 已连通。
