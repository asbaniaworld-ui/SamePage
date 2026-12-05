> 历史记录：2026-12-04 另一目录上的核验，不代表当前整合版本。当前结果见 `docs/TEST_REPORT.md`。

# V1.0 核验报告

核验时间：2026-12-04 21:22–21:45（UTC+8）。对象是当时正在运行的本地整合工程 `e:\SZU\Project\2026\下\SamePage`，端口 `127.0.0.1:4180`。没有配置 `DEEPSEEK_API_KEY` 和 `ZHIHU_ACCESS_SECRET`，`SAMEPAGE_TEST_MODEL` 未开启。缺密钥时的失败按真实失败记录，不记为模型调用成功。

本报告只记录核验当时的状态。随后的修改见 `TEST_REPORT.md`，不把后来补上的行为回写成当时已经通过。

## 文档

| 文档 | 核验时 |
| --- | --- |
| README.md | 缺失 |
| docs/PRODUCT.md | 缺失 |
| docs/ARCHITECTURE.md | 缺失 |
| docs/API.md | 缺失 |
| docs/DATABASE.md | 缺失 |
| docs/AGENT_STRATEGY.md | 缺失 |
| docs/INTEGRATION.md | 缺失 |
| docs/TEST_REPORT.md | 缺失 |
| docs/ROADMAP.md | 缺失 |

## 实际目录

```
backend/agent/companion.py
backend/agent/journal.py
backend/config.py
backend/database/connection.py
backend/database/schema.sql
backend/main.py
backend/prompts/shared/persona.md
backend/prompts/shared/constraints.md
backend/prompts/companion/context.md
backend/prompts/companion/intent.md
backend/prompts/companion/strategy.md
backend/prompts/journal/dialogue.md
backend/prompts/journal/generation.md
backend/services/llm.py
backend/services/store.py
backend/services/zhihu.py
frontend/index.html
frontend/services/bridge.js
frontend/services/companion-page.js
frontend/src/bookmark.js
frontend/src/companion-chat.js
frontend/src/demo-library.js
frontend/src/journal-mode.js
frontend/src/reading-conversations.js
frontend/src/zhihu-reading.js
frontend/styles/companion.css
scripts/init_db.py
scripts/seed_demo.py
scripts/start.py
tests/unit/test_recording.py
tests/integration/test_flow.py
```

模型调用只有 `backend/services/llm.py`。用户身份只有签名 cookie `samepage_session`。两种模式共用这个后端和 SQLite。Prompt 按书友、即聊即记、日记整理分开。正式记录和演示记录用 `is_demo` 区分，演示数据要手动加载。`frontend/index.html` 是桌面壳的单行脚本，体积大，但本轮没有拆开。

## 1. 已完成且通过

- PASS：`GET /health` 返回 `{"ok": true}`。
- PASS：`GET /api/state` 在没有密钥时返回 `model.configured=false`、`test_mode=false`、`zhihu.configured=false`。
- PASS：写入浏览记录后，`GET /api/library` 能读到同一篇文章。
- PASS：`帮我记一下：我喜欢他把灯留到很晚。` 写入随记。正文是去掉句号后的原话，日期 `2026-12-04`，文章 id 是 `verify-article`，标题是「核验短文」。
- PASS：`不要记一下` 不保存。
- PASS：两个 cookie 的随记、浏览和日记互不可见。集成测试覆盖。
- PASS：同一数据库上第二个进程仍能读到已保存记录；清除演示数据只删除 `is_demo` 行。
- PASS：没有密钥时，日记生成返回 HTTP 503 `credential_unavailable`，没有用字符串拼接冒充日记。
- PASS：删除随记后，已保存日记正文还在。

## 2. 已实现但尚未验证

- NOT VERIFIED：真实 DeepSeek 回复、流式 Daily Chat 和日记生成。当时没有密钥。
- NOT VERIFIED：真实知乎搜索。
- NOT VERIFIED：页面点击、停止生成、草稿重新打开。21:22 只检查了 HTTP，没有打开浏览器。
- NOT VERIFIED：选中文本是否进入模型理解。代码把 `selected_text` 和摘要分开，但没有模型可以观察它是否被用上。

## 3. 当时失败的问题

- FAIL：记录已经写入，书友回复却只有「服务器还没有配置 DeepSeek API Key。配置后，书友就能开始陪你聊。」没有说明已经记下。
- FAIL：策略在 `reply_for()` 之后才计算，模型只看到「后台意图参考」，策略没有约束生成。
- FAIL：规则匹配不到时强制落成「随口感慨」，没有 `unknown`。
- FAIL：浏览器首次打开时，`companion-page.js` 和 `bridge.js` 开头是 Python 三引号，脚本无法执行，即聊即记停在「正在打开即聊即记…」。这一项是本轮打开页面时发现的，21:22 的接口检查没有覆盖到。

## 4. 当时尚未实现

- NOT IMPLEMENTED：多条消息定位、原话和轻度整理分开保存、否定记录的专门规划。
- NOT IMPLEMENTED：日记自然语言编辑和 `journal_versions`。
- NOT IMPLEMENTED：按段落修改时把编辑指令排除在正文之外。
- NOT IMPLEMENTED：历史日记参与记忆检索。检索只对随记做词重叠。
- NOT IMPLEMENTED：阅读段落位置。
- NOT IMPLEMENTED：A/B/C 对照。没有真实模型结果，不能补分数。

## 5. 对本轮开发的影响

数据联动是通的，可以在现有接口上继续做即聊即记和日记整理。策略、记录确认和日记编辑是 P0，不修的话后续对话和日记都会沿用旧行为。没有密钥不阻塞规则、存储和编辑；它阻塞真实回复质量、知乎内容和文风改写的验证。

## 6. 必须先修复的 P0

1. 保存成功但回复不确认。
2. 策略不约束回复。
3. 否定记录和指代记录不可靠。
4. 日记生成在无密钥时是诚实失败，但有密钥时的整理质量和编辑指令区分还没实现。
5. 即聊即记页面脚本无法执行。

这些项已在本轮改动里处理。处理结果以 `TEST_REPORT.md` 的实际测试为准，未用真实模型跑过的行为仍标为未验证。
