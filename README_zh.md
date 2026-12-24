# dsh-page-qa — 把你正在读的网页，变成 AI 的上下文

[![Stars](https://img.shields.io/github/stars/huangyu8675-oss/dsh-page-qa.svg?style=for-the-badge)](https://github.com/huangyu8675-oss/dsh-page-qa/stargazers)
![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=for-the-badge)
![Node](https://img.shields.io/badge/Node-%3E%3D18-green.svg?style=for-the-badge)
![Chrome MV3](https://img.shields.io/badge/Chrome-MV3-blue.svg?style=for-the-badge)
![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg?style=for-the-badge)

> 读一篇长文、文档或论文时，是不是希望直接**问 AI 关于它的问题**——不用复制段落，也不用上传截图？`dsh-page-qa` 在浏览器侧边栏里**只读**采集当前页面，送进你自己的 [DSH](https://github.com/deepseek-ai/DeepSeek-V3) 会话和知识库，你就在原地提问，回答回到同一个侧栏。

- **零复制粘贴** —— 你正在看的页面*就是*上下文。可自动或手动采集当前标签页 / 全部标签页。
- **隐私优先** —— 只读采集、本地桥你自己掌控、无第三方云、可配置自动清空（关侧栏时 / 浏览器启动时 / 超过 N 个页面）。
- **无需 API Key** —— 复用你已有的 DSH 会话和知识库；对着本地桥可完全离线工作。

![dsh-page-qa 架构与效果示意](docs/effect.png)

> 上图是**架构 / 效果示意图**。真正的录屏 GIF 在路线图里（见[贡献与路线图](#贡献与路线图)）。

## 为什么做这个

通用 AI 浏览器侧栏会把你的页面发到*别人的*云、需要 API Key、会话之间还丢上下文。手动复制粘贴又慢又容易出错。如果你已经在用 DSH——有自己的会话、记忆和知识库——缺的就是一个把"我正在看的东西"干净地送进上下文的方式。这个插件只做这一件事：**读页面 → 问 DSH → 显示回答**。一个功能，做窄做透。

## 工作原理

```
浏览器页面（当前标签 / 全部标签）
        │  只读正文或截图
        ▼
Chrome MV3 扩展  ──fetch──▶  Host 桥 :7210
（侧边栏 UI）                      │
                                   ▼
                       DSH 会话 + 知识库
                                   │
                                   ▼
                       回答回显到侧边栏
```

它作为**一个仓库、两半组成，缺一不可**：

| 目录 | 是什么 | 装在哪 |
|---|---|---|
| `browser-extension/` | Chrome MV3 扩展（侧边栏 UI + 页面采集） | 你的浏览器 |
| `lib/` + `cordis.patch.yml` | Host 侧插件（桥 `:7210` + 可选 TLS 反代 `:3083` + 设置页） | 你的 DSH web profile |

### 两种使用方式

扩展会适配你运行 DSH 的方式：

- **Web / 服务器模式** —— 侧栏内嵌 DSH web 界面；采集的页面进入 DSH 会话，回答显示在侧栏里。（跨站 iframe 需要 TLS + SameSite cookie 补丁。）
- **本地 Desktop 模式** —— 侧栏用自带问答界面；你的问题和采集的页面经本地桥转发到 DSH 桌面会话，回答镜像回来。无需 iframe / cookie 补丁。

## 60 秒快速上手

**前置条件：** 可用的 DSH web profile、Node ≥ 18、`openssl`、Chrome/Chromium ≥ 114。

1. **Host 侧** —— 克隆本仓库，用根目录 `cordis.patch.yml` 把插件注册进 DSH web profile。DSH 启动时会自动拉起桥（默认 `:7210`）和 TLS 反代（默认 `:3083`，端口被占用则自动跳过）。
2. **浏览器侧** —— 打开 `chrome://extensions` → 打开**开发者模式** → **加载已解压的扩展程序** → 选中本仓库的 `browser-extension/` 目录。
3. 点工具栏图标打开侧栏 → **设置**：确认桥地址（本机 `127.0.0.1:7210`，或你的服务器地址）和 DSH 链接。
4. 打开 `https://<host>/pageqa/` 查看状态、下载并信任自签证书。
5. 打开任意网页 → 在侧栏点"把本页发给 DSH" → 提问，回答出现在侧栏。

**DSH 0.3.0-rc.4+ 升级提示**：DSH 的启动 Token 只允许在根路径 `GET /?token=...` 换发签名会话 Cookie（303 重定向 `./`），带 Token 访问其他 API 路径会返回 401；同时新版增加 Host/Origin 来源校验，浏览器访问的地址必须列进 `dsh web --trusted-host`。扩展 `0.4.13` 起在「测试连接」中直接探测你填写的完整 DSH 启动链接，显示 `token 有效` / `已登录` / `token 无效`，不再误报 `DSH 不可达`。升级 DSH 后如状态异常，重新把 DSH 打印的带 `?token=` 启动链接填进扩展设置即可。

**`Failed to fetch` 与双证书坑（0.4.14 修复）**：MV3 扩展的 `fetch()` 无法忽略自签证书错误；浏览器未信任 3083 实际终结 TLS 的证书时，测试连接会报 `Failed to fetch`。此外，如果 3083 由 nginx 终结，nginx 的证书（如 `/etc/ssl/dsh-3083/cert.pem`）和插件自带 `pageqa-server` 的证书（`lib/server/cert.pem`）是两张不同证书，从 `/pageqa/` 下载安装后者对前者无效。`0.4.14` 起桥新增 `GET /dsh-probe`：只代探 `~/.dsh/latest-token.txt` 中受控的本机启动链接（以已知本机 CA pinned 校验，不关闭 TLS 校验），把真实的 `303/200/401` 和**服务端实际证书**一并返回；测试连接显示「token 有效（浏览器未信任自签证书，需装证书）」并给出「下载服务器实际 TLS 证书」按钮，下载安装后重启浏览器即可。

如需跨站 iframe 携带会话 cookie，执行 `browser-extension/scripts/patch-dsh-samesite-none.sh`（改 DSH 前先与维护者确认）。

**侧栏显示 `forbidden`（DSH 0.3.0-rc.4+ / 0.4.15 部署说明）**：若「测试连接」显示「桥：OK · DSH：token 有效」，但侧栏内嵌的 DSH 页面返回 `forbidden`，原因是 DSH 新版 `api-request-trust` 在认证前拒绝 `Sec-Fetch-Site: cross-site` 和非 http(s) 的 `Origin`（扩展 iframe 为 `chrome-extension://`），与证书、Token 无关，插件本身无需升级。在 3083 可信 HTTPS 入口（nginx）的 `location /` 中把 `Sec-Fetch-Site` / `Sec-Fetch-Mode` / `Sec-Fetch-Dest` / `Origin` / `Referer` 置空后 `nginx -t && nginx -s reload`，刷新侧栏即可。完整配置与验证命令见 [CHANGELOG.md](CHANGELOG.md) 的 `0.4.15`。

### 配置项

端口、绑定地址、证书 SAN 均可用环境变量覆盖：

| 变量 | 用途 |
|---|---|
| `PAGEQA_BRIDGE_PORT` | 桥端口（默认 `7210`） |
| `PAGEQA_PORT` / `PAGEQA_BIND` | TLS 设置页端口 / 绑定地址 |
| `PAGEQA_SAN` | 证书 SAN（主机名 / IP） |
| `PAGEQA_DSH` / `PAGEQA_BRIDGE` / `PAGEQA_BRIDGE_PATH` | DSH 与桥地址 |

自签证书首次运行生成，从不入库。

### Agent 自动部署提示词

把下面这段交给编码 agent，让它替你装：

```
在本机部署 dsh-page-qa（浏览器扩展 + Host 侧桥服务两半都要装）：
1. 确认 DSH web profile 可用、Node>=18、openssl 已安装、有 Chrome/Chromium。
2. 用仓库根 cordis.patch.yml 把 Host 侧插件注册进 web profile。
3. 插件会自动拉起桥(7210)与 TLS 服务(3083)；3083 被占用时跳过。
4. 在 Chrome chrome://extensions 打开开发者模式，加载已解压扩展，指向仓库的 browser-extension/ 目录。
5. 打开扩展侧边栏设置，确认桥地址(本机 127.0.0.1:7210)与 DSH 链接。
6. 打开 https://<host>/pageqa/ 检查状态，按提示让浏览器信任证书；如需跨站 iframe，按 browser-extension/scripts/patch-dsh-samesite-none.sh 打 SameSite 补丁（改 DSH 前先确认）。
7. 报告两半就绪状态与失败项。
```

## 对比

| | dsh-page-qa | 手动复制粘贴 | 通用 AI 侧栏 |
|---|---|---|---|
| 上下文来源 | 当前页面，自动/手动采集 | 手动选择 | 粘贴 / 上传 |
| 数据去向 | **你的** DSH 会话 + 知识库，经本地桥 | 粘贴到哪算哪 | 第三方云 |
| 需要 API Key | 否（复用 DSH 会话） | 否 | 通常要 |
| 隐私可控 | 只读、自动清空、无第三方 | 看你自己 | 数据离开本机 |
| 可离线 | 是，对着本地桥 | 不适用 | 否 |

## 隐私

什么都不会写回页面——采集严格**只读**。数据流向是 浏览器 → 本地桥 → 你的 DSH 会话；不涉及任何第三方服务。自动清空可在关侧栏、浏览器启动或达到页面数阈值时清除已采集页面。运行时证书、日志和采集上下文都不入 git。

## 贡献与路线图

欢迎 issue 和 PR，尤其是：

- [ ] 一段真正的录屏 GIF/MP4 放进 README（当前图是示意图）。
- [ ] Host 桥的一键安装脚本。
- [ ] Firefox MV3 / Edge 支持。
- [ ] 用你自己的 DSH 知识库作为回答上下文的文档。

## AI 工具箱

本项目收录于[「全球 AI 智讯」的 AI 工具箱频道](https://ai520.net/tools/?utm_source=github&utm_medium=readme&utm_campaign=toolbox_readme)——一个网站、两个频道：**资讯**（全球 AI 精选策展）与**工具**（自研与精选 DSH 工具）。更多工具和安装说明见 [AI 工具箱](https://ai520.net/tools/?utm_source=github&utm_medium=readme&utm_campaign=toolbox_readme)。

## 协议

MIT — 见 [LICENSE](LICENSE)。
