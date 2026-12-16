# dsh-page-qa

一个 DSH 页面问答插件：把当前浏览器页面的正文或截图**只读**发送给 DSH，让它在会话和知识库的上下文里回答你关于这个页面的问题。只做"读页面 → 问答"。

## 两半必须配对

这是一个完整功能的两半，都在本仓库，缺一不可：

| 目录 | 是什么 | 装在哪 |
|---|---|---|
| `browser-extension/` | Chrome MV3 扩展（侧边栏 UI + 采集网页内容） | 浏览器里加载 |
| `lib/` + `cordis.patch.yml` | Host 侧插件（桥服务 `:7210` + TLS 反代 `:3083` + DSH 侧栏面板） | DSH web profile |

浏览器扩展负责读当前页面并发到桥；Host 侧负责收内容、转发给 DSH 会话、把回答显示回 DSH 侧栏。只装一半用不了。

![dsh-page-qa 效果示意](docs/effect.png)

## AI 工具箱

本项目收录于[「全球 AI 智讯」的 AI 工具箱频道](https://ai520.net/tools/?utm_source=github&utm_medium=readme&utm_campaign=toolbox_readme)——一个网站、两个频道：**资讯**（全球 AI 精选策展）与**工具**（自研与精选 DSH 工具）。更多工具和安装说明见 [AI 工具箱](https://ai520.net/tools/?utm_source=github&utm_medium=readme&utm_campaign=toolbox_readme)。

## 装什么

| 组件 | 用途 | 必需 |
|---|---|---|
| DSH web profile | 提供侧栏和会话 | ✅ |
| Chrome / Chromium 浏览器 | 加载 MV3 扩展 | ✅ |
| Node 18+ | 跑 Host 侧桥服务（只用内置模块） | ✅ |
| `openssl` | 首次运行生成自签证书 | ✅ |

## 怎么用

1. **Host 侧**：用仓库根 `cordis.patch.yml` 把插件注册进 DSH web profile；启动时会自动拉起桥服务（默认 `7210`）和 TLS 反代（默认 `3083`，占用时自动跳过）。
2. **浏览器侧**：Chrome 打开 `chrome://extensions` → 打开「开发者模式」→「加载已解压的扩展程序」→ 选择本仓库的 `browser-extension/` 目录。
3. 点工具栏图标打开侧边栏，在设置里确认桥地址（本机默认 `127.0.0.1:7210`，远程填服务器地址）和 DSH 链接。
4. 打开设置页 `https://<host>/pageqa/` 查看状态或下载证书让浏览器信任。
5. 在侧栏把当前页正文/截图送入会话即可提问。

端口、绑定地址、证书 SAN 都可用环境变量覆盖：`PAGEQA_BRIDGE_PORT`、`PAGEQA_PORT`、`PAGEQA_BIND`、`PAGEQA_SAN`、`PAGEQA_DSH`、`PAGEQA_BRIDGE`、`PAGEQA_BRIDGE_PATH`。首次运行会生成自签证书（不入库），设置页可下载给浏览器信任。跨站 iframe 携带会话 cookie 需要 SameSite=None 补丁，见 `browser-extension/scripts/patch-dsh-samesite-none.sh`（改 DSH 前先征得用户批准）。

## Agent 自动部署提示词

```
在本机部署 dsh-page-qa（浏览器扩展 + Host 侧桥服务两半都要装）：
1. 确认 DSH web profile 可用、Node>=18、openssl 已安装、有 Chrome/Chromium。
2. 用仓库根 cordis.patch.yml 把 Host 侧插件注册进 web profile。
3. 插件会自动拉起桥(7210)与 TLS 服务(3083)；3083 被占用时跳过。
4. 在 Chrome chrome://extensions 打开开发者模式，加载已解压扩展，指向仓库的 browser-extension/ 目录。
5. 打开扩展侧边栏设置，确认桥地址(本机 127.0.0.1:7210)与 DSH 链接。
6. 打开 https://<host>/pageqa/ 检查状态，按提示让浏览器信任证书；如需跨站 iframe，按 browser-extension/scripts/patch-dsh-samesite-none.sh 打 SameSite 补丁（改 DSH 前先征得用户批准）。
7. 报告两半就绪状态与失败项。
```

## 协议

MIT — 见 [LICENSE](LICENSE)。
