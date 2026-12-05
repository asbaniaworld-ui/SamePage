# SamePage

本地阅读书友。即聊即记、浏览库和日记库共用一个 Python 进程和一份 SQLite。

## 启动

在项目目录执行：

```
python scripts/start.py
```

浏览器打开 `http://127.0.0.1:4180/`。

密钥放在本机 `.env`，不要写进前端。可以参考 `.env.example`：

- `DEEPSEEK_API_KEY`：没有它时，聊天和日记会说明未配置，不会假装生成。
- `ZHIHU_ACCESS_SECRET`：没有它时，知乎搜索失败并说明原因。
- `SAMEPAGE_TEST_MODEL=1`：只给自动测试用。日常启动不要打开。

数据库默认是 `data/runtime/samepage.sqlite3`。

## 测试

```
python -m unittest tests/unit/test_recording.py tests/integration/test_flow.py -v
```

说明见 `docs/TEST_REPORT.md`。策略、接口和表结构见 `docs/AGENT_STRATEGY.md`、`docs/API.md`、`docs/DATABASE.md`。
