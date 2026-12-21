---
title: 提醒、数据和 Agent
group: 使用页面
description: 不打开网站也能跟进，下载全部数据，或交给 AI agent
---
# 提醒、数据和 Agent

## 关注

在词或插件的页面点**关注**，或在[关注](/following)页输入一个词。那一页会显示它们 30 天内的变化：判定变了、进场的新插件多了或少了、领头在涨、插件用户数变化或下架。

- **不用账号。** 列表只存在这个浏览器里，换浏览器或设备就是空的。
- **你的订阅源。** 在[关注](/following)页点**复制订阅地址**，得到一个带着你列表的地址（`/follow.xml?t=…&i=…`），加进任何阅读器都能用，不依赖这个浏览器。
- 最多 50 个词和 50 个插件。

## 提醒

提醒是和前一天相比，扫描新判为现在做或观察的关键词，或新出现的空位（领头者下架或长期不更新）。

- **订阅源**：[/feed.xml](/feed.xml) 是最近 30 天的 Atom 订阅源，任何阅读器都能订阅。
- **Slack 和邮件**：如果你自己运行一份扫描，在仓库里设置 `SLACK_WEBHOOK_URL`，或 `RESEND_API_KEY` 加 `ALERT_EMAIL_FROM` 和 `ALERT_EMAIL_TO` 后，每天扫描结束会发一次。

[提醒与数据](/export)列出最近的提醒。

## 下载

页面上显示的一切都能在[提醒与数据](/export)下载：

| 文件 | 内容 |
| --- | --- |
| `terms.csv` | 每天检查过的每个关键词：插件数、它们的用户、领头者用户、判定、分数 |
| `days.json`、`terms.json` | 扫描的索引和按天的关键词索引 |
| `feed.json` | 提醒 |
| `runs/<day>/…` | 单次扫描：`day.json`、`judged.csv`、`report.csv`、`new.csv`、`gaps.json`、`summary.md` |

都是普通的 JSON、CSV 和 Markdown 文件，不需要密钥。

## AI agent

`/mcp` 上的 MCP 服务让 AI agent 可以读扫描结果、查关键词、查插件。[Agent](/agent) 页有一段提示词，粘贴进你的 agent（Claude Code、Codex、Cursor、VS Code、Gemini CLI、Windsurf）后，它会自己添加服务并确认能用。同一页还列出了服务的工具，以及每个应用的手动配置方法。

这份说明的每一页也能以纯 Markdown 阅读：点页面顶部的 **Markdown**。
