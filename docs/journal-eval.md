# SamePage 书友与日记评测

这套评测使用八组虚构中文对话。每场重放相同的用户输入，实际生成的书友回复会带入后续回合。最后把双方对话交给现有日记服务，依次提取素材、核验原话和成文。它覆盖书友提示词改动及该改动对日记的影响。

## 运行

在 SamePage-main 目录执行。默认测试模式只用于验证脚本能跑通。真实测试复用本机配置，并把虚构样例发送给已配置的服务。

```powershell
python scripts/eval_journal.py --out "$env:TEMP/samepage-smoke.json"
python scripts/eval_journal.py --live --out "$env:TEMP/samepage-baseline.json"
python scripts/eval_journal.py --live --dialogue tests/fixtures/journal-dialogue-candidate.md --out "$env:TEMP/samepage-candidate.json"
```

先试一个场景时，加入 `--case ideal-and-stability`。旧版和候选版都使用相同模型与日记提示词。评测候选提示词时不会修改网页的产品配置。

## 人工评审

- 对话逐轮看提问是否接住上一句新信息、是否愿意回答、是否有重复提问。遇到虚构亲身经历、擅自收尾或无视明确结束，单独标记。
- 日记核对必留事实和主要感想，并检查是否加进 AI 发言、用户的操作指令或猜出来的情节。最后判断素材是否被组织成一篇连贯的日记。
- JSON 中的关键词和疑似话术只是复查线索。等义改写可能缺少关键词，命中关键词也无法证明正文事实完整。

目前使用现有 Python 服务直接回放，无需另外安装评测框架。准备比较其他模型时，请先确认服务端接口支持流式聊天和结构化 JSON，再对比同一组样例。
