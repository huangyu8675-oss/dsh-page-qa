# dsh-page-qa — 让 AI 看到你所看到的

[English](README.md) | [简体中文](README.zh-CN.md)

[![Stars](https://img.shields.io/github/stars/huangyu8675-oss/dsh-page-qa.svg?style=for-the-badge)](https://github.com/huangyu8675-oss/dsh-page-qa/stargazers)
![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=for-the-badge)
![Node](https://img.shields.io/badge/Node-%3E%3D18-green.svg?style=for-the-badge)
![Chrome MV3](https://img.shields.io/badge/Chrome-MV3-blue.svg?style=for-the-badge)

做这个插件，起因很简单。我平时用 DSH 干活，很多要看的东西都在浏览器里：报表、后台、文档、别人的产品页。看到哪儿不对，想问问 AI，就得先选中、复制、切到对话框、粘贴，再切回来。带图的地方更麻烦，截完图还得跟它解释该看哪一块。

一天复制粘贴几十次。次数倒不是最烦的，烦的是每切一次窗口，脑子里那点正在想的东西就断一下。

所以做了 `dsh-page-qa`：让 AI 看到我正在看的那一页。点一下工具栏上的灰色 D，当前网页就以 `P1` 的身份进到 Chrome 侧栏，连上你自己的 DSH 会话。

![dsh-page-qa 侧栏演示](docs/demo.gif)

> 动图里的网页和侧栏是真实截图；顶部工具栏和点击光标是示意，在线状态与示例回答来自本地测试桥。架构图见 [docs/effect.svg](docs/effect.svg)。

## 它怎么工作

它是个 Chrome 扩展，没有自己的模型，也不存你的数据。点一下工具栏上的灰色 D，侧栏就打开了。当前网页的正文和截图会被读出来，通过本机的 7210 端口送进你自己的 DSH 会话。页面长什么样，它拿到的就是什么样，不用你转述。

走本机桥，是因为 DSH 的会话、记忆、知识库本来就都在你的机器上。桥只干一件事：把浏览器里的这一页交过去。中间没有第三方服务，也不用再配一个 API Key。

采集是只读的，不改页面，也不提交表单。你可以选只带当前页、全部标签页，或者只带索引；关掉侧栏、重启浏览器、超过页数上限，采集的内容会自动清掉。

## 能拿它做什么

看报表、看后台列表的时候，可以直接问它哪几列对不上、这条记录是什么意思。读长文档、论文、别人的产品页，可以边看边让它记，记下的东西留在会话里，后面还能接着问。卡在某一步操作上，问它接下来点哪个按钮、这个字段填什么，它看完当前页面再回答，手还是你自己动。那些没有 API 的内部后台、旧版 ERP、只给浏览器用的查询页，它也能读到和你一样的界面。

学新工具、查资料、对数据，说到底是一回事：你和 AI 看的是同一个页面，才好接着往下聊。

它不替你点按钮，也不提交表单。它只负责让你和 AI 看到同一页，剩下的判断和操作还是你来。

对天天在浏览器里干活的人来说，省下的就是每次切窗口、复制、解释的那几分钟。还有那几分钟里容易丢掉的东西。

项目开源，MIT 协议，现在是 0.4.16 版。装上试一个页面，合不合适自己就知道了。

## 架构

### 界面语言 / Language

宿主设置页、Chrome 扩展侧边栏/弹窗和内置桥问答界面均支持中英双语。在 **设置 → 界面语言**（DSH Web 设置，或扩展侧栏的 ⚙ 按钮）中选择 **跟随宿主 / 简体中文 / English**，切换立即生效，偏好保存在 `dsh_ui_lang`。

The host settings page, Chrome extension side panel / popup, and built-in bridge Q&A UI are bilingual. Switch in **Settings → Interface language** between Follow DSH (auto), 简体中文 and English; the choice is stored in `dsh_ui_lang`.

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

**侧栏显示 `forbidden`（0.3.0-rc.4+ / 0.4.16）**：如果「测试连接」显示 `bridge OK · DSH token valid`，但嵌入的 DSH iframe 报 `forbidden`，是 DSH 的 `api-request-trust` 在鉴权前就拦掉了 `Sec-Fetch-Site: cross-site` 和非 http(s) 的 `Origin`（扩展 iframe 的 `chrome-extension://`）。这跟证书和 token 无关，也不用升级扩展。在受信任的 HTTPS 入口（nginx on 3083）的 `location /` 里清空转发的 `Sec-Fetch-Site` / `Sec-Fetch-Mode` / `Sec-Fetch-Dest` / `Origin` / `Referer`，然后 `nginx -t && nginx -s reload`、刷新侧栏。完整配置和验证命令见 [CHANGELOG.md](CHANGELOG.md) 的 `0.4.16`。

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

当前 0.4.16 的功能不动，下面是后续小版本的轻量候选：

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
