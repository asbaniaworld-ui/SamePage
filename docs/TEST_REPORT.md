# 测试报告

时间：2026-12-05。分支 `integrate/samepage-ab`。本次没有配置 `DEEPSEEK_API_KEY` 和 `ZHIHU_ACCESS_SECRET`。

真实模型：未测。测试模型：已测。`configured:true` 且 `test_mode:true` 只表示测试开关打开。

`docs/V1.1_FINAL_VERIFICATION.md` 等文件是 2026-12-04 另一目录的历史记录，不能当作这次的通过结论。

## 自动化

命令：

```
python -m unittest tests.unit.test_recording tests.unit.test_memory tests.unit.test_config tests.unit.test_zhihu tests.unit.test_journal_evidence tests.integration.test_flow -v
```

结果：40 项通过，约 5.2 秒。进程内 `SAMEPAGE_TEST_MODEL=1`，数据库是临时文件。

覆盖到的行为：

- 原话、上一句、多条消息、否定、范围不清时追问
- 当轮长度偏好不写回默认偏好
- 策略标签
- 保存成功后的回复含「已按原话记下」和「测试模型」，不再是单独一句「已记进这篇文章的随记了。」
- 只打开的文章仍在浏览库，且排在有互动的文章后面
- 日记生成不新增日记行；Daily Chat 的句子不进入该文章的 `messages`
- 编辑、版本恢复不改随记
- 重启后正式随记还在，清除演示不影响它
- Cookie 请求 `/api/settings/model` 得到 404，测试用的假密钥不会写入 env 文件
- 无密钥或无核验素材时，日记生成抛出明确错误

`tests/unit/test_recording.py` 里的语料主要核对策略标签和记录范围，不是真实回复质量。`tests/live_corpus.py` 会拒绝在测试模型下运行，本次没有执行。`scripts/eval_journal.py` 保留，本次没有用真实模型重跑。

## 页面

本地服务 `127.0.0.1:4183`，`SAMEPAGE_TEST_MODEL=1`，数据库 `data/runtime/e2e.sqlite3`。

浏览器里走过：广场横幅和「我的阅读空间」链接、结束引导、打开《如何提升身上能量？》、演示文章条、书友面板的即聊即记 / 浏览 / 日记、浏览里该文「随记 0 · 演示」、偏好页写明当前是测试模型且页面不能改密钥、`/library` 的浏览库看到同一篇 0 条随记的文章、日记库日历和空状态。

没有在浏览器里向模型发送一句新聊天。那条链路由上面的接口测试覆盖，回复标明测试模型。

## 尚未验证

- 真实知乎搜索。未配置时接口返回需要 Access Secret，这已在代码和单测里
- 窄屏布局
- `scripts/eval_journal.py` 仍未按评分集重跑

上面「真实模型：未测」只描述 2026-12-05 那一轮。2026-12-06 的浏览器记录见下一节，不要和测试模型结果混写。

## 2026-12-06 同步后的浏览器与接口

服务：`http://127.0.0.1:4180/`，使用本机 `.env`，不是 `SAMEPAGE_TEST_MODEL`。数据库是 `data/runtime/samepage.sqlite3`。浏览器是独立会话，看不到另一位读者已经保存的知乎实页记录。

静态与单测：

- `node --check` 通过 `frontend/src/journal-mode.js`、`frontend/services/samepage-panel.js`、`extension/content.js` 和 `frontend/index.html` 里的主脚本
- `python -m unittest tests.unit.test_highlight_link tests.unit.test_memory -v`：8 项通过。高亮摘录可按编号删除；手写批注、轻记和另一位用户的摘录不会被删

真实模型（这一节不是测试模型）：

- 日记整理里连续发送两句，书友都返回了针对原句的追问
- 「整理成日记」生成草稿《省出来的能量》，页面停在草稿，接口在点击确认前没有把它写成已保存日记
- 改过正文后确认保存，库里的正文包含改过的那句

浏览器里另外核对：

- 演示文章选中一句后出现高亮，摘录带 `note_id` 和 `highlight_id`；清除后这句摘录消失，页面高亮消失
- 刷新文章页后，同一处高亮和同一个摘录编号还在
- 对手写批注调用 `DELETE /api/highlights/{id}` 返回 409，记录仍在，随后删掉了这条测试批注
- 整理页右上角在未选素材时仍显示「整理成日记」，点击提示先选择素材或写下想法；选中 1 条后顶部只有「已选 1 条素材」
- 演示原文链接文案是「演示内容 · 本地原文」，地址是 `/article-01.html`，新标签打开。拼出来的知乎 https 链接会新标签打开；空链接和不是知乎的地址显示「原文链接不可用」
- 从文章进入整理，保存后返回文章，书友面板重新打开，高亮还在
- 浏览库图标为蓝底 `#e8f3ff`、图标色 `#1772f6`，搜索框为白底
- 没有在浏览器里重启进程后再走一遍；服务在修改后重新启动过一次，健康检查为 `{"ok":true}`，表上已有新列

没有把 Edge 里已安装的扩展重新加载。扩展里的按编号删除要等扩展页点一次重新加载，并且本机要按 README 在 `4181` 启动，当前 `.env` 仍是 `4180`。
