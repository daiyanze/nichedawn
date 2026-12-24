---
title: 判定：现在做、观察、跳过
group: 原理
description: 每个判定背后的检查，按执行顺序
---
# 判定：现在做、观察、跳过

## 检查顺序

扫描按下面的顺序逐条检查，符合哪一条，就用哪一条的结果，后面的不再看。

| 检查 | 结果 |
| --- | --- |
| 属于受限类别（下载器、DRM、VPN/广告拦截、社交平台批量抓取） | 跳过 |
| 已有相关插件超过 {{judge.takenUsers}} 用户 | 跳过：已被占 |
| {{judge.spamMinEntrants}} 个以上新插件、用户数中位数不到 {{judge.spamMedianUsers}} | 跳过：疑似刷量 |
| {{judge.crowdedEntrants}} 个以上新插件、领头者超过 {{judge.crowdedLeader}} 用户 | 跳过：拥挤 |
| 首个插件出现超过 {{judge.lateDays}} 天，或超过 {{judge.freshDays}} 天且领头者已过 {{judge.lateLeader}} 用户 | 跳过：太晚 |
| 超过 {{judge.freshDays}} 天后跟进者每天涨不到 {{judge.followerPace}} 用户 | 跳过：窗口已关 |
| 首个插件出现不超过 {{judge.freshDays}} 天，且领头者每天涨 {{judge.leaderPace}}+ 或新插件合计 {{judge.minSignalUsers}}+ 用户 | **现在做** |
| 分数 30 以上 | **观察** |

需要硬件才能测试的词最高只给“观察”。

## 开工清单 {#checklist}

<!--on today-->今日和<!--/on-->关键词页上，同样的规则以清单形式显示。前四条全部满足才是现在做：

1. **新出现**：首个插件出现不超过 {{judge.freshDays}} 天。
2. **有人安装**：领头者每天涨 {{judge.leaderPace}}+ 用户，或新插件合计 {{judge.minSignalUsers}}+ 用户。
3. **无人占位**：没有带这个词的插件达到 {{judge.takenUsers}} 用户。
4. **真实且不拥挤**：没有刷量迹象，新插件少于 {{judge.crowdedEntrants}} 个。

后两条不是必须的，满足了更好：

5. **跟进者也在涨**：最好的跟进者每天涨 {{judge.followerPace}}+ 用户，说明这个词容得下不止一个插件。
6. **领头者较弱**：评分低、评分人数少、很久没更新或没有官网，你就有机会超过它。

## 这些数字从哪来

阈值来自 2026 年底在商店里观察到的几波新词，样本不多<!--on record-->，会随[战绩](/record)调整<!--/on-->。本页的数字都直接取自做判定的代码，规则一改，这里也跟着变。
