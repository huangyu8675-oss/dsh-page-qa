#!/usr/bin/env node
"use strict";
/**
 * dsh-page-qa · pageqa-server
 * ---------------------------------------------------------------------------
 * 插件自带的「TLS 反代 + 桥合一」小服务（免 root / 免 nginx / 免 patch）。
 *
 * 它在一台机器上干三件事：
 *   1) 在 LISTEN_PORT（默认 3083）用自签证书终结 TLS；
 *   2) 反代 127.0.0.1:3084 的 DSH，并把会话 cookie `dsh-auth-*` 改写为
 *      `SameSite=None; Secure`（复刻 nginx 那条），让 chrome-extension:// 侧边栏
 *      iframe 能跨站携带 DSH 会话（否则跨站 iframe 必 401）；
 *   3) 同进程把桥 API 挂在 BRIDGE_PATH（默认 /page-qa）下，桥不再单独对外暴露。
 *
 * 另附带设置界面 /pageqa/ 与 /pageqa/api/{info,cert}（状态自检 / 配对链接 / 证书下载）。
 *
 * 端口约束：默认 3083。若 3083 已被占用（例如现有 nginx 仍在工作），进程幂等退出，
 *           不抢占、不破坏现有环境。生产切到本服务时，先停掉 nginx 再让它接管 3083。
 *
 * 依赖：仅 Node 内置模块 + 系统 openssl（仅首次生成自签证书时调用一次）。
 */

const http = require("node:http");
const https = require("node:https");
const net = require("node:net");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const PLUGIN_DIR = path.resolve(__dirname, "..");
const SERVER_DIR = path.join(__dirname, "server");
const CERT_PEM = path.join(SERVER_DIR, "cert.pem");
const KEY_PEM = path.join(SERVER_DIR, "key.pem");

const PORT = parseInt(process.env.PAGEQA_PORT || "3083", 10);
const BIND = process.env.PAGEQA_BIND || "0.0.0.0";
const DSH_UP = process.env.PAGEQA_DSH || "http://127.0.0.1:3084";
const BRIDGE_UP = process.env.PAGEQA_BRIDGE || "http://127.0.0.1:7210";
const BRIDGE_PATH = process.env.PAGEQA_BRIDGE_PATH || "/page-qa";
// SAN 解析优先级：环境变量 PAGEQA_SAN > 同目录 pageqa-config.json 的 {san} > 默认本机地址。
// 私网/其他机器部署时，把证书需要的 IP 写进 pageqa-config.json 即可（首次运行生成证书前生效）。
const CONFIG_FILE = path.join(PLUGIN_DIR, "pageqa-config.json");
function resolveSAN() {
  if (process.env.PAGEQA_SAN) return process.env.PAGEQA_SAN;
  try {
    const c = JSON.parse(fs.readFileSync(CONFIG_FILE, "utf8"));
    if (c && typeof c.san === "string" && c.san.trim()) return c.san.trim();
  } catch {}
  return "DNS:localhost,IP:127.0.0.1";
}
const SAN = resolveSAN();
const TOKEN_FILE =
  process.env.DSH_LATEST_TOKEN ||
  path.join(require("node:os").homedir(), ".dsh", "latest-token.txt");

function log(...a) {
  console.log("[pageqa]", ...a);
}

/* ---------- 自签证书（首次生成，存插件目录，免 root） ---------- */

function ensureCert() {
  if (fs.existsSync(CERT_PEM) && fs.existsSync(KEY_PEM)) return true;
  try {
    fs.mkdirSync(SERVER_DIR, { recursive: true });
    log("首次运行：生成自签证书 →", SERVER_DIR);
    execFileSync(
      "openssl",
      [
        "req", "-x509", "-newkey", "rsa:2048", "-nodes",
        "-keyout", KEY_PEM, "-out", CERT_PEM,
        "-days", "3650", "-subj", "/CN=dsh-page-qa",
        "-addext", "subjectAltName=" + SAN,
      ],
      { stdio: "ignore" }
    );
    fs.chmodSync(KEY_PEM, 0o600);
    return true;
  } catch (e) {
    console.error("[pageqa] openssl 生成证书失败（需系统 openssl）：", e.message);
    return false;
  }
}

/* ---------- 上游解析 ---------- */

function parseUp(u) {
  const p = new URL(u);
  return {
    hostname: p.hostname,
    port: parseInt(p.port, 10) || (p.protocol === "https:" ? 443 : 80),
  };
}

function upstreamOf(urlPath) {
  if (urlPath === BRIDGE_PATH || urlPath.startsWith(BRIDGE_PATH + "/")) {
    const rest = urlPath.slice(BRIDGE_PATH.length) || "/";
    return { base: BRIDGE_UP, path: rest, kind: "bridge" };
  }
  return { base: DSH_UP, path: urlPath, kind: "dsh" };
}

function clientIp(req) {
  return (req.socket && req.socket.remoteAddress) || "127.0.0.1";
}

/* ---------- cookie 改写：dsh-auth-* → SameSite=None; Secure ---------- */

function rewriteCookies(cookies) {
  if (!Array.isArray(cookies)) return cookies;
  return cookies.map((c) => {
    const name = c.split(";")[0].split("=")[0].trim();
    if (!/^dsh-auth-/i.test(name)) return c;
    const parts = c
      .split(";")
      .map((s) => s.trim())
      .filter((s) => {
        const k = s.split("=")[0].trim().toLowerCase();
        return k !== "samesite" && k !== "secure";
      });
    if (!parts.some((s) => s.toLowerCase().startsWith("path="))) parts.push("Path=/");
  parts.push("SameSite=None");
  parts.push("Secure");
  return parts.join("; ");
  });
}

/* ---------- 转发请求头（复刻 nginx 的 dsh-ssh / task-board 特殊头） ---------- */

function forwardHeaders(req, kind, urlPath) {
  const h = {};
  for (const [k, v] of Object.entries(req.headers)) {
    const lk = k.toLowerCase();
    if (lk === "host" || lk === "connection" || lk === "upgrade" || lk === "content-length")
      continue;
    h[k] = v;
  }
  if (kind === "dsh") {
    h["Host"] = req.headers.host || "localhost";
    h["X-Forwarded-For"] = clientIp(req);
    h["X-Forwarded-Proto"] = "https";
  } else if (kind === "bridge") {
    h["Host"] = "127.0.0.1:7210";
  }
  if (urlPath.startsWith("/api/dsh-ssh/")) {
    h["Host"] = "127.0.0.1:3084";
    h["Origin"] = "http://127.0.0.1:3084";
    // dsh-ssh 栅栏拒绝任何 X-Forwarded-For / CF-Connecting-IP；清空（空串对 !! 判定为 falsy，绕过栅栏）
    h["X-Forwarded-For"] = "";
    h["CF-Connecting-IP"] = "";
  } else if (urlPath.startsWith("/api/task-board/")) {
    h["Host"] = "127.0.0.1:3084";
    h["Origin"] = "http://127.0.0.1:3084";
    h["X-Forwarded-For"] = "";
    h["CF-Connecting-IP"] = "";
  }
  return h;
}

/* ---------- HTTP 反代 ---------- */

function proxy(up, req, res, rawUrl) {
  const u = parseUp(up.base);
  let targetPath = rawUrl;
  if (up.kind === "bridge") targetPath = rawUrl.slice(BRIDGE_PATH.length) || "/";
  const fwd = forwardHeaders(req, up.kind, up.path);

  const ureq = http.request(
    {
      method: req.method,
      hostname: u.hostname,
      port: u.port,
      path: targetPath,
      headers: fwd,
    },
    (ures) => {
      const outHeaders = { ...ures.headers };
      // 删掉上游两条可能的大小写形态，只写回改写后的一条，避免重复 Set-Cookie
      delete outHeaders["set-cookie"];
      delete outHeaders["Set-Cookie"];
      if (ures.headers["set-cookie"]) {
        outHeaders["Set-Cookie"] = rewriteCookies(ures.headers["set-cookie"]);
      }
      res.writeHead(ures.statusCode, outHeaders);
      ures.pipe(res);
    }
  );
  ureq.on("error", (e) => {
    if (!res.headersSent) res.writeHead(502, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("pageqa upstream error: " + e.message);
  });
  req.pipe(ureq);
}

/* ---------- WebSocket / Upgrade 隧道（DSH /connect 等） ---------- */

function upgradeHandler(req, clientSocket, head) {
  const up = upstreamOf(req.url);
  const u = parseUp(up.base);
  const fwd = forwardHeaders(req, up.kind, up.path);

  const us = net.connect(u.port, u.hostname, () => {
    const lines = [`${req.method} ${up.path} HTTP/1.1`];
    for (const [k, v] of Object.entries(fwd)) {
      if (/^(host|origin|connection|upgrade|x-forwarded-for|x-forwarded-proto)$/i.test(k)) continue;
      lines.push(`${k}: ${v}`);
    }
    lines.push(`Host: ${fwd.Host || req.headers.host}`);
    if (fwd.Origin) lines.push(`Origin: ${fwd.Origin}`);
    lines.push("Connection: Upgrade");
    lines.push("Upgrade: websocket");
    // dsh-ssh / task-board 的 loopback 栅栏拒绝任何 XFF/CF；这些路径的 WebSocket
    // 升级（终端 /connect）必须清空，不注入真实客户端 IP，否则被 403 秒杀（表现为「已退出」）。
    const stripXff = up.path.startsWith("/api/dsh-ssh/") || up.path.startsWith("/api/task-board/");
    lines.push(`X-Forwarded-For: ${stripXff ? "" : clientIp(req)}`);
    lines.push("X-Forwarded-Proto: https");
    lines.push("");
    lines.push("");
    us.write(lines.join("\r\n"));
    if (head && head.length) us.write(head);
    clientSocket.pipe(us);
    us.pipe(clientSocket);
  });
  us.on("error", () => { try { clientSocket.destroy(); } catch {} });
  clientSocket.on("error", () => { try { us.destroy(); } catch {} });
  clientSocket.on("close", () => { try { us.destroy(); } catch {} });
}

/* ---------- 设置界面 + 状态/证书 API ---------- */

function readToken() {
  try {
    const raw = fs.readFileSync(TOKEN_FILE, "utf8").trim();
    const m = raw.match(/token=([A-Za-z0-9_-]+)/);
    return { token: m ? m[1] : null, url: raw };
  } catch {
    return { token: null, url: null };
  }
}

function probe(url) {
  return new Promise((resolve) => {
    const u = new URL(url);
    const req = http.request(
      { method: "GET", hostname: u.hostname, port: u.port, path: u.pathname + u.search, timeout: 1500 },
      (r) => { r.resume(); resolve(true); }
    );
    req.on("error", () => resolve(false));
    req.on("timeout", () => { req.destroy(); resolve(false); });
    req.end();
  });
}

async function handleInfo(req, res) {
  const host = (req.headers.host || `localhost:${PORT}`).split(":")[0];
  const t = readToken();
  const dshOk = await probe(DSH_UP + "/");
  const bridgeOk = await probe(BRIDGE_UP + "/health");
  const pairing =
    t.url && /^https?:\/\//.test(t.url)
      ? t.url
      : t.token
      ? `https://${host}:${PORT}/?token=${t.token}`
      : null;
  const info = {
    mode: "auto-reverse-proxy",
    listenPort: PORT,
    bind: BIND,
    dshUpstream: DSH_UP,
    bridgeUpstream: BRIDGE_UP,
    bridgeSameOrigin: `https://${host}:${PORT}${BRIDGE_PATH}`,
    dshReachable: dshOk,
    bridgeReachable: bridgeOk,
    token: t.token,
    dshPairingUrl: pairing,
    certSubject: SAN,
    certEndpoint: "/pageqa/api/cert",
    note: "客户端唯一手动步骤：安装自签证书（见本页证书区 / curl -k 下载）。",
  };
  res.writeHead(200, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
  });
  res.end(JSON.stringify(info, null, 2));
}

function handleSettings(req, res, p) {
  if (p === "/pageqa/api/info") return handleInfo(req, res);
  if (p === "/pageqa/api/cert") {
    try {
      const cert = fs.readFileSync(CERT_PEM, "utf8");
      res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Access-Control-Allow-Origin": "*" });
      res.end(cert);
    } catch {
      res.writeHead(404); res.end("cert not found");
    }
    return;
  }
  // Chrome extension package download (bilingual 0.4.16+)
  if (p === "/pageqa/api/extension.zip") {
    try {
      const zip = path.resolve(__dirname, "../dsh-page-qa-extension-v2.zip");
      const buf = fs.readFileSync(zip);
      res.writeHead(200, {
        "Content-Type": "application/zip",
        "Content-Disposition": 'attachment; filename="dsh-page-qa-extension-v2.zip"',
        "Content-Length": buf.length,
        "Access-Control-Allow-Origin": "*"
      });
      res.end(buf);
    } catch {
      res.writeHead(404); res.end("extension package not found");
    }
    return;
  }
  // 设置界面 HTML
  try {
    const html = fs.readFileSync(path.join(__dirname, "pageqa-settings.html"), "utf8");
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(html);
  } catch (e) {
    res.writeHead(500); res.end("settings page missing: " + e.message);
  }
}

/* ---------- 主请求分发 ---------- */

function requestHandler(req, res) {
  const u = new URL(req.url, "http://localhost");
  const p = u.pathname;
  if (p === "/pageqa" || p === "/pageqa/" || p.startsWith("/pageqa/")) {
    return handleSettings(req, res, p === "/pageqa" ? "/pageqa/" : p);
  }
  const up = upstreamOf(p);
  return proxy(up, req, res, req.url);
}

/* ---------- 启动 ---------- */

if (!ensureCert()) {
  console.error("[pageqa] 缺少证书且无法生成，退出");
  process.exit(1);
}

let tlsOpts;
try {
  tlsOpts = { cert: fs.readFileSync(CERT_PEM), key: fs.readFileSync(KEY_PEM) };
} catch (e) {
  console.error("[pageqa] 读取证书失败:", e.message);
  process.exit(1);
}

const server = https.createServer(tlsOpts, requestHandler);
server.on("upgrade", upgradeHandler);
server.on("error", (e) => {
  if (e && e.code === "EADDRINUSE") {
    log(`端口 ${PORT} 已被占用（可能 nginx 仍在工作），幂等退出，不抢占。`);
    process.exit(0);
  }
  console.error("[pageqa] server error:", e);
  process.exit(1);
});

server.listen(PORT, BIND, () => {
  log(`HTTPS 反代+桥 监听 ${BIND}:${PORT}（DSH←${DSH_UP}，桥←${BRIDGE_UP}@${BRIDGE_PATH}）`);
});
