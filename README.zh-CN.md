# dsh-page-qa — 让你看到的页面，AI 也能看到

[English](README.md) | [简体中文](README.zh-CN.md)

[![Stars](https://img.shields.io/github/stars/huangyu8675-oss/dsh-page-qa.svg?style=for-the-badge)](https://github.com/huangyu8675-oss/dsh-page-qa/stargazers)
![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=for-the-badge)
![Node](https://img.shields.io/badge/Node-%3E%3D18-green.svg?style=for-the-badge)
![Chrome MV3](https://img.shields.io/badge/Chrome-MV3-blue.svg?style=for-the-badge)

你在屏幕上看到什么，AI 就看到什么。`dsh-page-qa` 把当前打开的网页（或全部标签页）的正文和截图，经本机桥送进你自己的 DSH 会话。智能体拿到的内容和你的屏幕保持一致，不靠你口述转述，也不用先把系统改造一遍。

点工具栏的灰色 D 图标，当前网页就作为 `P1` 进到 Chrome 侧栏，连到你的 DSH 会话。它不是只干一件事：

- **分析页面内容**：对着报表、后台列表、长文档问「这几列差异在哪」「这条记录说明什么」
- **整理记录**：把读到的信息顺着 DSH 会话记下来、继续追问，不用反复复制粘贴
- **指导页面操作**：问「下一步该点哪个按钮、这个字段填什么、去哪一页核对」，它看完当前页面再给指引，由你来动手
- **对接信息系统**：内部后台、旧版 ERP、只对浏览器开放的查询页面，没有 API 也能让智能体读到和人一致的界面内容

![dsh-page-qa 侧栏演示](docs/demo.gif)

> 动图里的网页和侧栏是真实截图；顶部工具栏和点击光标是示意，在线状态与示例回答来自本地测试桥。架构图见 [docs/effect.svg](docs/effect.svg)。

## 为什么这么做

不是让智能体去猜系统里有什么，而是让它看到和用户一样的东西。页面上有多少行、哪一列对不上、按钮现在是什么状态，人和智能体基于同一份内容说话，核对起来也方便。读页面、整理记录、指导操作、对接没有 API 的系统，都是从这里长出来的用法。

它不替你点按钮、不提交表单，所以适合「读页面 + 给操作指引」，不适合全自动跑流程。

## 怎么跑起来的

```
浏览器当前页 / 全部标签页
        │  只读正文或截图
        ▼
Chrome MV3 扩展   ──fetch──▶  本机桥 :7210
（侧栏 UI）                        │
                                   ▼
                     你自己的 DSH 会话 + 知识库
                                   │
                                   ▼
                        回答镜像回侧栏
```

整个东西是一个仓库、两半，两半都要装：

| 路径 | 是什么 | 装在哪 |
|---|---|---|
| `browser-extension/` | Chrome MV3 扩展（侧栏 UI + 页面采集） | 浏览器 |
| `lib/` + `cordis.patch.yml` | Host 侧插件（`:7210` 桥 + 可选 `:3083` TLS 代理 + 设置页） | 你的 DSH web profile |

按你运行 DSH 的方式，侧栏会自动适配：

- **Web / 服务器模式**：侧栏直接嵌入 DSH web 界面，采集的页面进到你的 DSH 会话，回答显示在侧栏里。需要 TLS，以及给跨站 iframe 用的 SameSite cookie 补丁。
- **本地 Desktop 模式**：侧栏用自带的问答界面，问题和采集到的页面经本机桥转发给 DSH Desktop 会话，回答镜像回来。不需要 iframe，也不用改 cookie。

## 五分钟装上

**前置条件**：已经跑起来的 DSH web profile、Node ≥ 18、`openssl`、Chrome/Chromium ≥ 114。

1. **Host 侧**：克隆仓库，在 DSH web profile 根目录的 `cordis.patch.yml` 里注册这个插件。启动 DSH 时会拉起桥（默认 `:7210`）和 TLS 代理（默认 `:3083`，端口被占就自动跳过）。
2. **浏览器侧**：打开 `chrome://extensions` → 开启「开发者模式」→「加载已解压的扩展程序」→ 选仓库里的 `browser-extension/` 目录。
3. 点工具栏的 D 图标打开侧栏 → **设置**，确认桥地址（本机 `127.0.0.1:7210`，或你的服务器地址）和 DSH 链接。
4. 打开 `https://<host>/pageqa/` 查看状态，下载并信任自签证书。
5. 打开任意网页，在侧栏点采集把页面送进 DSH，然后提问。回答会回显在侧栏。

几个容易踩的坑，都写在下面：

**DSH 0.3.0-rc.4+ 升级后**：启动 token 只能在根路径 `GET /?token=...` 换成带签名的会话 cookie（303 跳到 `./`），带 token 请求其他 API 会返回 401；新版还会校验 Host / Origin 信任，需要把浏览器入口加进 `dsh web --trusted-host`。扩展 `0.4.13` 起会探测你配置的完整 DSH 启动链接，给出 `token valid` / `logged in` / `token invalid`，不再一律报 `DSH unreachable`。升级后如果状态不对，把新打印的 `?token=` 完整链接重新贴进扩展设置。

**`Failed to fetch` 与两张证书（0.4.14 已处理）**：MV3 的 `fetch()` 不能忽略自签 TLS 错误，所以 3083 上不被信任的证书会直接 `Failed to fetch`。更麻烦的是，如果 3083 前面挂了 nginx，nginx 的证书（例如 `/etc/ssl/dsh-3083/cert.pem`）和 `pageqa-server` 自带的 `lib/server/cert.pem` 不是同一张，装了后者也没用。从 `0.4.14` 起，桥提供 `GET /dsh-probe`，只探测 `~/.dsh/latest-token.txt` 里受控的本机启动链接，启用固定本地 CA 做校验，返回真实的 `303/200/401` 和**实际生效的那张证书**；测试按钮会提示 `token valid (browser does not trust the self-signed cert)` 并给出下载链接，装完重启浏览器即可。

如果确实需要跨站 iframe 带 cookie，执行 `browser-extension/scripts/patch-dsh-samesite-none.sh`（改 DSH 前先跟维护者确认）。

**侧栏显示 `forbidden`（0.3.0-rc.4+ / 0.4.15）**：如果「测试连接」显示 `bridge OK · DSH token valid`，但嵌入的 DSH iframe 报 `forbidden`，是 DSH 的 `api-request-trust` 在鉴权前就拦掉了 `Sec-Fetch-Site: cross-site` 和非 http(s) 的 `Origin`（扩展 iframe 的 `chrome-extension://`）。这跟证书和 token 无关，也不用升级扩展。在受信任的 HTTPS 入口（nginx on 3083）的 `location /` 里清空转发的 `Sec-Fetch-Site` / `Sec-Fetch-Mode` / `Sec-Fetch-Dest` / `Origin` / `Referer`，然后 `nginx -t && nginx -s reload`、刷新侧栏。完整配置和验证命令见 [CHANGELOG.md](CHANGELOG.md) 的 `0.4.15`。

### 配置项

端口、监听地址和证书 SAN 都能用环境变量覆盖：

| 变量 | 用途 |
|---|---|
| `PAGEQA_BRIDGE_PORT` | 桥端口（默认 `7210`） |
| `PAGEQA_PORT` / `PAGEQA_BIND` | TLS 设置页端口 / 监听地址 |
| `PAGEQA_SAN` | 证书 SAN（主机名 / IP） |
| `PAGEQA_DSH` / `PAGEQA_BRIDGE` / `PAGEQA_BRIDGE_PATH` | DSH 与桥地址 |

自签证书首次运行时生成，不进 git。

### 给 Agent 的部署提示词

把下面这段直接交给编码 agent：

```
Deploy dsh-page-qa on this machine (both halves: browser extension + Host-side bridge):
1. Confirm a DSH web profile, Node>=18, openssl and Chrome/Chromium are available.
2. Register the Host-side plugin via the root cordis.patch.yml.
3. The plugin auto-starts the bridge (7210) and TLS server (3083); it skips 3083 if occupied.
4. In Chrome chrome://extensions enable Developer mode, load unpacked, point to the repo's browser-extension/ directory.
5. Open the extension side-panel settings; confirm bridge address (localhost 127.0.0.1:7210) and DSH URL.
6. Open https://<host>/pageqa/ to check status and trust the cert; if cross-site iframe is needed, apply browser-extension/scripts/patch-dsh-samesite-none.sh (confirm before changing DSH).
7. Report readiness of both halves and any failures.
```

## 和别的方式比

| | dsh-page-qa | 手动复制给 AI | 通用 AI 侧栏 |
|---|---|---|---|
| 智能体看到什么 | 当前页或全部标签的正文与截图，和用户看到的一致 | 人挑出来的一段文字 | 取决于该服务怎么读页面 |
| 老系统要不要改造 | 不用接 API，能打开页面就能用 | 不用，但要人抄 | 往往要按站点适配 |
| 会不会改页面 | 不会，操作由人完成 | 不会 | 取决于工具 |
| 要不要额外 API Key | 不用，复用 DSH 会话 | 不用 | 通常要 |
| 上下文怎么接 | 进你已有的 DSH 会话和知识库，可连续追问 | 每次重新贴 | 取决于该服务 |

## 边界

采集严格只读，不会写回页面，也不会提交表单；正文和截图经本机 7210 桥进入你的 DSH 会话和知识库。可以按关闭侧栏、启动浏览器或超过页面数上限自动清空已采集的页面。运行时证书、日志和采集内容都不进 git。

它也不做这些事：不替你点击、填写或提交，不转视频和 Office 文档，不往页面里写东西。要跑完整操作流程，还是得由人按它给的指引执行。

## 后续版本

当前 0.4.15 的功能不动，下面是后续小版本的轻量候选：

- [x] README 演示动图（已加；真机录屏仍欢迎）
- [ ] Host 桥一键安装脚本
- [ ] 会话自动命名、复制会话 ID、恢复上次会话
- [ ] 发送前抹掉 URL 里的 token 和签名参数
- [ ] Firefox MV3 / Edge 支持

完整清单和「为什么不排重能力」见 [NEXT-RELEASE-IDEAS.md](NEXT-RELEASE-IDEAS.md)。

## AI 工具箱

这个项目在 [全球 AI 智讯 (ai520.net) 的 AI 工具箱](https://ai520.net/tools/dsh-page-qa/?utm_source=github&utm_medium=readme&utm_campaign=toolbox_readme) 也有独立页面，带同一张演示动图、中文介绍和版本记录。如果你是从 ai520 找到这里的，完整安装步骤和排障说明以本 README 为准。

## 协议

MIT — 见 [LICENSE](LICENSE)。
