# SamePage

本地阅读书友。即聊即记、浏览库和日记库共用一个 Python 进程和一份 SQLite。

## 启动

在项目目录执行：

```
python scripts/start.py
```

浏览器打开 `http://127.0.0.1:4180/`。

首次打开页面会自动导入仓库随附的示例数据：2026-12-05 的 7 段共读聊天、4 篇日记和历史版本，可以直接查看、继续聊、编辑日记。示例行带「演示」标记，侧栏的「重置演示数据」可以清掉它们；设置 `SAMEPAGE_SAMPLE_DATA=0` 启动则不自动导入。数据文件是 `data/demo/shared-library.json`，导出时已去掉 `user_id` 等本机会话标识，不含任何密钥。

密钥放在本机 `.env`，不要写进前端。可以参考 `.env.example`：

- `DEEPSEEK_API_KEY`：没有它时，聊天和日记会说明未配置，不会假装生成。
- `ZHIHU_ACCESS_SECRET`：没有它时，知乎搜索失败并说明原因。
- `SAMEPAGE_TEST_MODEL=1`：只给自动测试用。日常启动不要打开。

数据库默认是 `data/runtime/samepage.sqlite3`，已在 `.gitignore` 中排除。`.env`、`data/runtime/` 和会话密钥都不进仓库。

## 测试

```
python -m unittest tests/unit/test_recording.py tests/integration/test_flow.py -v
```

说明见 `docs/TEST_REPORT.md`。策略、接口和表结构见 `docs/AGENT_STRATEGY.md`、`docs/API.md`、`docs/DATABASE.md`。
