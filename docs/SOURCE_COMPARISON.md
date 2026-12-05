# 源码对照

对照时间：2026-12-05。整合工程在本地分支 `integrate/samepage-ab`，没有推送。

| 来源 | Commit | 本轮用法 |
|---|---|---|
| Repository A `2501137682/samepage` | `666dfd9a19508795809878d59da23e406dd82d03` | 阅读广场、九篇静态文章、书友面板、引导、Companion 策略与记录规则、当轮偏好、`web_search` |
| Repository B `hannah0130-lab/samepage` | `a96970d366a3e53c8cb641c997756582492db9e8` | 个人阅读空间、确认写入、两阶段日记、Daily Chat、日记提示词、评测脚本 |
| 本地旧仓库 `ziyu53678-afk/samepage-zhihu-companion` | `16ff2158` | 只作为 Git 起点。它是 12 月 4 日的即聊即记原型，不是这次产品 |

两个克隆在 `_audit_sources/`，工作区干净。审计时的 SQLite 备份在 `_backup_20261205/`。这两处不进入产品运行。

## 直接采用 A 的文件

- `frontend/知乎专栏广场.html`、`frontend/article-01.html` 至 `article-09.html`
- `frontend/services/samepage-panel.js`、`samepage-guide.js` 及对应样式
- `backend/agent/companion.py`
- `backend/prompts/companion/strategy.md`、`context.md`、`intent.md`
- `backend/prompts/shared/persona.md`、`constraints.md`

## 直接采用 B 的文件

- `frontend/index.html`
- `frontend/services/bridge.js`
- `frontend/src/journal-mode.js`、`zhihu-reading.js`
- `backend/agent/journal.py`
- `backend/prompts/journal/dialogue.md`、`generation.md`
- `scripts/eval_journal.py`、`tests/unit/test_journal_evidence.py`、`tests/fixtures/`

`llm.py` 与 `zhihu.py` 在两个 commit 中相同，保留一份。

## 在 A 上改过的行为

- 普通随记保存成功后仍调用 `reply_for`。模型失败才用本地确认句。范围不清时仍先追问，不声称已保存。
- `library()` 返回全部打开过的文章。有随记或用户消息的排在前面，打开日期不被改写成最近交流时间。
- `/` 仍是广场。`/library` 与 `/workspace` 都打开个人阅读空间。
- 删除 `POST /api/settings/model`。`update_env_value` 只留在配置模块，页面调不到。
- 删除日记时同时删除 `journal_versions`。
- 面板「整理成日记」先显示草稿，确认后才 `POST /api/journals`。
