# 更新说明（Changelog）

## 0.4.17 — 2027-01-02

- Chrome 扩展 ⚙ 设置新增 **服务器部署页 / Server setup page** 访问地址：仅当所连服务器部署了 `pageqa-server`（`/pageqa/api/info` 返回服务器信息）时显示，点击打开配对链接、证书与 Nginx 配置页。
- 设置页语言切换与服务器部署页入口均支持中英双语。

## 0.4.16 — 2027-01-02

**主题：中英双语界面 + 设置页切换**

- 宿主侧栏、网页设置页（`/pageqa/`）与 Chrome 扩展侧边栏 / popup 全量中英双语，默认英文界面，中文可选。
- 统一偏好键 `dsh_ui_lang`（`auto` 跟随宿主 / `zh` / `en`），在 **设置 → 界面语言** 即时切换，Chrome 扩展侧栏 ⚙ 与 popup 也可切换。
- 设置页新增 **Download Chrome extension (bilingual v0.4.16)** 下载入口（`/pageqa/api/extension.zip`）。
- 扩展版本同步 `0.4.16`（manifest `name: DSH Page QA · Bilingual`）。

## 0.4.15 — 2026-12-24

**主题：DSH 0.3.0-rc.4+ 跨站 iframe `forbidden` 的部署层修复说明**

本版本不改动扩展与 Host 桥的运行逻辑，仅升级版本号并补充升级后的排障与网关配置说明。已安装 `0.4.14` 的用户按下方配置修复网关即可，无需重装扩展。

### 现象

升级 DSH 后，扩展「测试连接」显示 **桥：OK · DSH：token 有效**，但侧边栏内嵌的 DSH 页面显示 `forbidden`。证书已导入、Chrome 已重启仍如此。

### 根因

DSH `0.3.0-rc.4` 的请求来源信任检查（`src/api-request-trust.ts:143` / `lib/index.js:248`）在凭据校验**之前**执行：

- 拒绝 `sec-fetch-site: cross-site`；
- 拒绝非 `http(s)` 的 `Origin`（扩展侧栏 iframe 的发源为 `chrome-extension://...`）。

因此证书与 Token 都是有效的，请求在进入认证前就被 403 拦下。这与 `dsh-page-qa` 插件版本无关（同时存在于 `0.4.13` / `0.4.14` / `0.4.15`）。

### 修复（3083 可信 HTTPS 网关层）

在终结 `3083` TLS 的 nginx `location /`（转发到 DSH web 的 `127.0.0.1:3084`）中剥离浏览器跨站 fetch-metadata，保留 Host 与登录 Cookie 校验：

```nginx
location / {
    proxy_pass http://127.0.0.1:3084;
    # chrome-extension:// sidepanel iframe 跨站携带 DSH 会话 cookie
    proxy_cookie_flags ~^dsh-auth- SameSite=None secure;
    # DSH 0.3.0-rc.4 api-request-trust：认证前拒绝 cross-site 与非 http(s) Origin
    proxy_set_header Sec-Fetch-Site "";
    proxy_set_header Sec-Fetch-Mode "";
    proxy_set_header Sec-Fetch-Dest "";
    proxy_set_header Origin "";
    proxy_set_header Referer "";
    proxy_http_version 1.1;
    proxy_set_header Host $http_host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_buffering off;
    proxy_cache off;
    proxy_read_timeout 86400s;
    proxy_send_timeout 86400s;
}
```

生效：`nginx -t && nginx -s reload`，然后关闭并重新打开浏览器侧栏（无需重启浏览器、无需重装扩展）。

说明：反嵌头（`X-Frame-Options` / `Content-Security-Policy`）由扩展的 `declarativeNetRequest` 规则按 DSH 域剥离（`browser-extension/background.js`），nginx 侧无需重复处理。仅对自建且可信的 HTTPS 入口执行该剥离；不要把 DSH web 直接暴露到公网裸端口。

### 验证

1. 命令行（携带有效 `dsh-auth-*` 会话 Cookie）：

```bash
curl -i -b "<dsh-auth-cookie>" \
  -H "Sec-Fetch-Site: cross-site" \
  -H "Origin: chrome-extension://example" \
  https://<host>:3083/
# 预期：HTTP 200，返回 DSH SPA 首页（修复前为 403 forbidden）
```

2. 浏览器：打开任意网页 → 点扩展图标打开侧栏 → 应正常显示 DSH 工作区界面，不再出现 `forbidden`。

### 已知残留

侧栏主体加载后，个别 Host 插件的独立路由仍会返回 403（它们各自要求 loopback-only / 同源，例如 `/modlens/config`、`/dsh-cron/tasks`、`/api/dsh-ssh/projects`、`/api/task-board/state`）。这些接口不影响侧栏主界面与页面问答；如需逐个打通，须在各插件网关策略内单独放行。

---

## 0.4.14 — 2026-12-24

- 桥新增 `GET /dsh-probe`：只代探 `~/.dsh/latest-token.txt` 中受控的本机启动链接（pinned 本机 CA，保持 TLS 校验开启），返回真实 `303/200/401` 及服务端实际 TLS 证书与下载端点；guard 目标主机拒绝云元数据/链路本地地址并校验重定向。
- 扩展「测试连接」在证书不受信任时显示「token 有效（浏览器未信任自签证书，需装证书）」与「下载服务器实际 TLS 证书」按钮，解决 nginx 证书与 `pageqa-server` 双证书不一致导致的 `Failed to fetch`。

## 0.4.13 — 2026-12-24

- 适配 DSH `0.3.0-rc.4+` 启动 Token 仅在根路径 `GET /?token=...` 换发会话 Cookie（303 → `./`）的机制；「测试连接」探测完整 DSH 启动链接，区分 `token 有效` / `已登录` / `token 无效`，不再误报 `DSH 不可达`。
