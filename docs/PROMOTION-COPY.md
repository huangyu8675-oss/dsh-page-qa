# dsh-page-qa 推广文案草稿

> 用法：正文先给价值、再给链接；技术社区避免"求 star"，统一"求反馈"。发布后 2 小时内作者守在评论区逐条回复。

## A. 掘金 / 思否（中文首发，首选）

**标题（三选一）：**
1. 我用浏览器侧栏把网页喂给了自己的 AI，从此不用复制粘贴
2. 给 DSH 做了个页面问答插件：读到的网页直接变成 AI 上下文
3. 不想把网页发给第三方 AI？我做了个只读采集 + 本地桥的方案

**正文：**

```
读长文、文档、论文时，我总在重复一件事：复制一段话 → 切到 AI → 粘贴 → 提问。
文章一长，这段动作能重复十几次，上下文还经常丢。

于是给 DSH 做了个浏览器侧栏插件 dsh-page-qa，思路很简单：
你正在看的页面，就是 AI 的上下文。

它做三件事：
1. 在侧栏里只读采集当前网页的正文或截图（不写回页面）。
2. 经本地桥送进我自己的 DSH 会话和知识库——不经过任何第三方云，也不需要 API Key。
3. 提问后，回答回到同一个侧栏。

两种用法：
- Web 模式：侧栏内嵌 DSH 网页，适合已经在用 DSH web 的人；
- 本地 Desktop 模式：侧栏自带问答界面，问题经本地桥转发到 DSH 桌面会话，不需要跨站 cookie 补丁。

隐私上做了几个克制的设计：只读、本地桥自持、自动清空（关侧栏/重启浏览器/超过 N 页），采集内容和证书都不入库。

安装是两个半：浏览器装 MV3 扩展，DSH 侧用 cordis.patch.yml 注册 Host 插件，README 里有 60 秒上手和一段可以直接丢给 agent 的部署提示词。

仓库：https://github.com/huangyu8675-oss/dsh-page-qa

还在早期，很想要反馈：你会用这种方式问网页问题吗？侧栏交互、采集策略哪里别扭，直接说，我来改。
```

## B. V2EX（分享创造节点）

**标题：** 做了个浏览器侧栏插件：把你正在读的网页变成自己 AI 的上下文

**正文：**

```
做了个小工具 dsh-page-qa，解决我自己的一个痛点：读长文时反复复制段落到 AI 里问。

核心就一句话——当前页面即上下文。侧栏只读采集网页正文/截图，经本地桥送到我自己的 DSH 会话+知识库，回答回显在侧栏。

几个我在意、也可能的差异点：
- 只读，不写回页面；
- 数据走本地桥，不经第三方云，无需 API Key；
- 可自动清空采集内容；
- 同时支持 Web 侧栏和本地 Desktop 问答两种模式。

代价是：它依赖 DSH，不是开箱即用的通用 AI 工具，装的时候浏览器 + Host 两半都要配。README 写了 60 秒步骤。

https://github.com/huangyu8675-oss/dsh-page-qa

求拍砖，尤其想知道这种"把页面喂给本地 AI"的场景对大家是不是伪需求。
```

## C. Show HN（英文，第二波冲国际曝光）

**Title:**
`Show HN: dsh-page-qa – ask your AI about the page you're reading, no API key`

**Body:**

```
I got tired of copying paragraphs out of long articles into an AI chat just to ask "what does this mean?". So I built a browser side panel that treats the page you're reading as the context.

What it does:
- Read-only capture of the current tab's text (or a screenshot) in a Chrome MV3 side panel. Never writes back to the page.
- Sends it through a local bridge into my own DSH session and knowledge base. No third-party cloud, no API key.
- The answer is echoed back into the same panel.

Two modes: Web mode embeds the DSH web UI in the panel; Local Desktop mode uses a built-in Q&A UI and relays through the local bridge to a DSH Desktop session (no cross-site cookie patch).

Privacy choices: read-only, a local bridge you control, and auto-clear of captured pages (on panel close / browser start / after N pages). Certs and captured context are git-excluded.

Caveat: it's built for DSH users specifically, so it's not a generic drop-in AI sidebar. Setup is two halves — a Chrome extension and a Host-side plugin registered via a one-line patch. The README has a 60-second walkthrough and an agent-ready deploy prompt.

Repo: https://github.com/huangyu8675-oss/dsh-page-qa

It's early and the README image is still an architecture sketch. I'd love honest feedback on the capture UX and whether this "ask your local AI about the page" flow is actually useful.
```

## 发布节奏建议

| 时机 | 动作 |
|---|---|
| 第 1 天 | 掘金首发（A），守评论 2 小时 |
| 第 2-3 天 | V2EX（B），DSH 社区/插件市场同步 |
| 第 1 周内 | 补一张真实录屏 GIF 换掉示意图，README 转化率会明显提升 |
| 第 2 周 | Show HN（C），配合一个 Release v0.4.12 |
| 持续 | 搜 `awesome-*` 列表提 PR；每个 issue 24h 内回复 |
