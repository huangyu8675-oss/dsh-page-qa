# dsh-page-qa

一个 DSH Web 侧栏插件：把当前浏览器页面的正文或截图**只读**发送给 DSH，让它在会话和知识库的上下文里回答你关于这个页面的问题。它和浏览器自动化、人机接管无关，只做"读页面 → 问答"。

## 装什么

| 组件 | 用途 | 必需 |
|---|---|---|
| DSH web profile | 提供侧栏和会话 | ✅ |
| Node 18+ | 跑桥服务（只用内置模块） | ✅ |
| `openssl` | 首次运行生成自签证书 | ✅ |

## 怎么用

1. 用本仓库的 `cordis.patch.yml` 把插件注册进 DSH web profile。
2. 插件启动时会自动拉起桥服务（默认 `7210`）和内置 TLS 反代（默认 `3083`，占用时自动跳过）。
3. 打开设置页 `/pageqa/` 查看状态、配对链接或下载证书。
4. 在 DSH 侧栏打开「页面问答」面板，把当前页正文/截图送入会话即可提问。

端口、绑定地址、证书 SAN 都可用环境变量覆盖：`PAGEQA_BRIDGE_PORT`、`PAGEQA_PORT`、`PAGEQA_BIND`、`PAGEQA_SAN`、`PAGEQA_DSH`、`PAGEQA_BRIDGE`、`PAGEQA_BRIDGE_PATH`。首次运行会生成自签证书（不入库），设置页可下载给浏览器信任。

## Agent 自动部署提示词

```
在本机部署 dsh-page-qa 插件：
1. 确认 DSH web profile 可用。
2. 确认 Node>=18、openssl 已安装。
3. 用仓库根 cordis.patch.yml 把插件注册进 web profile。
4. 插件会自动拉起桥(7210)与 TLS 服务(3083)；3083 被占用时会跳过。
5. 打开 https://<host>/pageqa/ 检查状态，下载证书并让浏览器信任。
6. 报告就绪状态与失败项。
```

## 协议

MIT — 见 [LICENSE](LICENSE)。
