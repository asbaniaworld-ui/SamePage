# 架构

SamePage 是一个 Python 标准库进程加静态前端。入口是 `python scripts/start.py`，默认 `127.0.0.1:4180`。

```
frontend/知乎专栏广场.html + article-01…09   阅读书架与演示文章
frontend/services/samepage-panel.js          贴在文章上的书友
frontend/index.html                          个人阅读空间
frontend/services/bridge.js                  确认后写入
frontend/src/journal-mode.js                 Daily Chat、素材、编辑
backend/agent/companion.py                   共读
backend/agent/journal.py                     成文
backend/services/llm.py                      共用模型调用
backend/services/zhihu.py                    搜索摘要与原文链接
backend/services/store.py                    SQLite 访问
backend/database/schema.sql                  表结构
```

## 页面

| 路径 | 页面 |
|---|---|
| `/` | 专栏广场。横幅写明关注、热榜、消息、评论不是真实功能 |
| `/article-01.html` … `/article-09.html` | 演示文章。正文页有「演示文章」条 |
| `/library`、`/workspace` | 同一份个人阅读空间 |

书友面板三个标签：即聊即记、浏览、日记。阅读空间三个入口：即聊即记、浏览库、日记库。

## 两种模式

共用人格文件 `backend/prompts/shared/persona.md`、模型服务、签名 Cookie 和已授权记忆。任务提示词不混用。

共读读取 `persona.md`、`context.md`、`intent.md`、`strategy.md`、`constraints.md`，再加本轮决策约束。规则先决定 S01–S08，然后最多带同一篇文章最近八轮，调用一次模型。知乎搜索、随记保存由 Python 在生成前后执行，不是模型函数调用。

成文聊天只读 `persona.md` 和 `journal/dialogue.md`。日记生成读 `journal/generation.md`。这里没有 S06、S07，也没有共读的记录工具。

## 数据

`user_id` 来自 HttpOnly Cookie `samepage_session`，用 `APP_SESSION_SECRET` 或 `data/runtime/.session-secret` 签名。没有账号系统。

正式写入等到服务器 `ok === true`。打开文章会记入 `reading_history`，即使没有聊天。只打开的文章仍出现在浏览列表，有随记或用户消息的排在前面。

日记生成只返回草稿。`POST /api/journals` 才入库。编辑写入 `journal_versions`。恢复版本只改日记正文，不改随记。删除日记时删掉它的版本行。

未保存的 Daily Chat 不写入数据库。
