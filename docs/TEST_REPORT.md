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

- 真实 DeepSeek 的自然回复、两阶段成文和文风修改
- 真实知乎搜索。未配置时接口返回需要 Access Secret，这已在代码和单测里
- 窄屏布局
