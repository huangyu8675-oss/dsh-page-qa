# dsh-page-qa 推广审视报告

> 审视日期：2026-12-17。数据来源：`api.github.com`（仓库元数据）、`git log`（本地提交）、仓库文件实证。每条结论附复核命令。

## 一、现状体检（可追溯）

| 指标 | 实测值 | 复核方式 |
|---|---|---|
| Star / Fork / Watcher | 1 / 0 / 1 | `curl -s api.github.com/repos/huangyu8675-oss/dsh-page-qa \| jq '.stargazers_count,.forks_count,.subscribers_count'` |
| 创建时间 | 2026-12-16（约 1 天） | 同上 `.created_at` |
| 提交数 | 4（单人，均为 12-16/12-17） | `git rev-list --count HEAD`、`git log --format='%h %ad %s' --date=short` |
| Topics | browser, dsh, dsh-plugin, mit, qa, sidebar（6 个，合格） | 同上 `.topics` |
| Description | 有，英文一句话 | 同上 `.description` |
| Homepage | 空 | 同上 `.homepage` |
| Discussions | 关闭 | 同上 `.has_discussions` |
| Releases | 0 | `curl -s api.github.com/repos/.../releases` 返回 `[]` |
| 语言构成 | JavaScript 129KB / HTML 26KB / Shell 2.5KB | 同上 `/languages` |
| README 中英双版 | 有 | 仓库根目录 |
| 效果展示 | 有 `docs/effect.png`（960×580，架构示意图，非真实录屏） | 仓库文件 |
| License | MIT，有 | 仓库根目录 |

判断：这是一个刚开源一天的新项目，几乎零曝光。核心短板不是"没人看"，而是**门面没在 10 秒内讲清价值** + **没有任何分发动作**。

## 二、发现的问题与处理状态

| # | 问题 | 严重度 | 处理 |
|---|---|---|---|
| 1 | README 开头是"两半必须配对"的流程细节，价值主张藏在第 3 行、且是插件内部视角 | 高 | ✅ 已重写：首屏一句话价值 + 3 条亮点 + 徽章 |
| 2 | 没有徽章、没有 Quick Start 时间预期、没有与同类工具对比 | 高 | ✅ 已补：5 枚徽章、60 秒上手、对比表 |
| 3 | 只有架构示意图，被当成效果图，容易误导 | 中 | ✅ 已标注"示意图"并列为路线图待办（真实录屏） |
| 4 | `package.json` 版本 `0.1.0` 与 `manifest.json` `0.4.12` 不一致 | 高 | ✅ 统一为 `0.4.12` |
| 5 | manifest 描述只写"本地 Desktop 模式"，漏了 Web 侧栏模式；README 也没讲双模式 | 中 | ✅ 两处都补全双模式说明 |
| 6 | 无 Release、无 Discussions、homepage 空，缺少社区入口 | 中 | ⏳ 待用户决策（需仓库后台权限 / 发布动作） |
| 7 | 无 `.github/ISSUE_TEMPLATE`、无 Contributing 独立文件 | 低 | ⏳ 可选，见"下一步" |
| 8 | 推广渠道：AI Toolbox 收录已有，但未见 HN / 掘金 / V2EX 等主动分发 | 高 | ⏳ 文案已备好，待发布（见 PROMOTION-COPY.md） |
| 9 | 安全扫描提示 `browser-extension/background.js:518` fetch 目标来自外部输入 | 提示 | ⏳ 本项目为本地桥工具，目标由用户在设置页自填；如需加固可加白名单，非发布阻塞项 |

## 三、本轮已改动文件

- `README.md`：重写英文门面（价值主张 / 亮点 / 双模式 / 工作原理 / 60 秒上手 / 配置 / 部署提示词 / 对比 / 隐私 / 路线图）。
- `README_zh.md`：中文门面对应重写。
- `package.json`：版本 `0.1.0` → `0.4.12`，description 改为英中双模式的一句话。
- `browser-extension/manifest.json`：description 补全双模式，去掉过时的"manager 读取"等内部黑话。

备份位置：`/home/hy/dev/artifacts/open-source/.dsh-page-qa-backup-20261217-105045/`

## 四、推广渠道建议（按匹配度排序）

这个项目是**面向开发者的 DSH 插件 / 浏览器工具**，中文 + AI 双重属性，推荐顺序：

1. **掘金 / 思否（首选，中文开发者向）** —— 写"我用浏览器侧栏把网页喂给了自己的 AI，不用复制粘贴"，技术叙事 + 痛点，接受度高。文案见 PROMOTION-COPY.md。
2. **V2EX（次选）** —— 发"分享创造"节点，标题走"我做了个 XX 解决 XX"，作者亲自守评论。
3. **Show HN（英文，冲国际曝光）** —— 标题 `Show HN: dsh-page-qa – Ask your AI about the page you're reading, no API key`。DSH 属于较新的生态，HN 受众对"read-only + local bridge + no cloud"这类隐私叙事买账。
4. **Awesome 列表 + AI Toolbox** —— 已收录 ai520.net，再去搜 `awesome-browser-extension` / `awesome-ai-tools` 提 PR，长尾流量最稳。
5. **DSH 自己的社区 / 插件市场** —— 项目本就是 DSH 插件，向 DSH 用户群精准投放，转化率最高。

**不要广撒网**：先做 1（掘金）+ 5（DSH 社区），看一周数据，再决定是否投 HN。

## 五、衡量指标

- 一周内：star 从 1 → 目标 10+；至少 1 个真实 issue 或反馈。
- 一个月内：1 个用户案例、1 个 Awesome PR 合并、1 个 Release。
- 别只盯 star：**issue 回复率、安装量、文档 PV** 才是真实使用信号。

## 六、可用工具（SkillHub 检索结果，2026-12-17）

| 工具 | 类型 | 用途 | 状态 |
|---|---|---|---|
| `moodsir-auto-readme-changelog`（AI 项目文档生成） | Skill | 自动维护 README / changelog | 已检索到，未安装，等用户选 |
| `copywriting`（营销文案） | Skill | 推广文案润色 | 已检索到，未安装；本轮文案已人工写好 |
| `DeepSeek-GitHub`（dsh 插件） | Plugin | GitHub 仓库管理增强 | 已检索到，未安装 |

本轮 README 与文案由我直接改写完成，不依赖上述工具；是否安装由用户决定。
