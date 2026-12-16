#!/usr/bin/env node
/**
 * dsh-page-qa PageBridge 桥服务
 * 职责：接收 client 面板只读上行来的页面快照（iframe 同源读 / URL 抓取 / 粘贴），
 *       清洗、截断后按「打开顺序」追加进当前会话的页面列表（编号 P1/P2/…），
 *       持久化为工作过程记忆（history.jsonl）；提供 /context 读取与 /fetch-url 服务端抓取。
 * 约束：无 npm 依赖（Node 18+ 内置 fetch）；端口 7210；进程独立于 dsh web。
 */
"use strict";

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const PORT = Number(process.env.PAGEQA_BRIDGE_PORT) || 7210;
const PLUGIN_DIR = path.resolve(__dirname, "..");
const CONTEXT_DIR = process.env.PAGEQA_CONTEXT_DIR || path.join(PLUGIN_DIR, "context");
const PAGES_FILE = path.join(CONTEXT_DIR, "pages.json");
const HISTORY_FILE = path.join(CONTEXT_DIR, "history.jsonl");
const BOOKMARKS_FILE = path.join(PLUGIN_DIR, "bookmarks.json");
const SHOTS_DIR = path.join(CONTEXT_DIR, "shots");

// token 估算：中文/混合文本按 ~3 字符 ≈ 1 token。默认上限 12000 token。
const MAX_CHARS = 36000;
const FETCH_TIMEOUT_MS = 15000;
const SESSION_PREFIX = "sess-";

// 截图落盘限额（pageqa 截图兜底，文字优先）
const MAX_SHOT_BYTES = 10 * 1024 * 1024;   // 单张上限 10MB
const SHOT_TOTAL_BYTES = 200 * 1024 * 1024; // 目录总容量上限 200MB
const SHOT_TOTAL_COUNT = 500;               // 目录总张数上限 500

/* ---------- 正文清洗 ---------- */

/** 从 HTML 中优先提取 <article>/<main> 容器片段，否则整页。 */
function pickContainer(html) {
  const article = html.match(/<article[\s>][\s\S]*?<\/article>/i);
  if (article) return article[0];
  const main = html.match(/<main[\s>][\s\S]*?<\/main>/i);
  if (main) return main[0];
  const body = html.match(/<body[\s>][\s\S]*?<\/body>/i);
  if (body) return body[0];
  return html;
}

/** 去除噪音标签 + 标签 + 实体 + 折叠空白。 */
function htmlToText(html) {
  let s = pickContainer(html);
  s = s.replace(/<script[\s>][\s\S]*?<\/script>/gi, " ");
  s = s.replace(/<style[\s>][\s\S]*?<\/style>/gi, " ");
  s = s.replace(/<template[\s>][\s\S]*?<\/template>/gi, " ");
  s = s.replace(/<noscript[\s>][\s\S]*?<\/noscript>/gi, " ");
  s = s.replace(/<svg[\s>][\s\S]*?<\/svg>/gi, " ");
  s = s.replace(/<(?:nav|footer|header|aside)[\s>][\s\S]*?<\/(?:nav|footer|header|aside)>/gi, " ");
  s = s.replace(/<!--[\s\S]*?-->/g, " ");
  s = s.replace(/<\/(?:p|div|h[1-6]|li|tr|blockquote|section|br)>/gi, "\n");
  s = s.replace(/<[^>]+>/g, " ");
  s = s.replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<").replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'");
  s = s.split("\n").map((l) => l.replace(/\s+/g, " ").trim()).join("\n");
  s = s.replace(/\n{3,}/g, "\n\n").trim();
  return s;
}

/** 文本清洗（非 HTML 直传文本时）：只折叠空白。 */
function cleanText(text) {
  return text
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** 判断文本是否带 HTML 标签特征（含标签则走 htmlToText 清洗）。 */
function looksLikeHtml(s) {
  return /<\/?[a-zA-Z][a-zA-Z0-9]*(?:\s[^>]*)?>/.test(s);
}

/** 按字符上限截断（≈token 估算），保留头部。 */
function truncate(text) {
  if (text.length <= MAX_CHARS) return { text, truncated: false };
  return {
    text: text.slice(0, MAX_CHARS) + "\n…[正文过长，已截断至约 " + Math.round(MAX_CHARS / 3) + " token]",
    truncated: true,
  };
}

/* ---------- 会话 / 页面列表（多页面编号上下文） ---------- */

let SESSION = SESSION_PREFIX + Date.now();
let PAGES = [];

function loadPages() {
  try {
    const j = JSON.parse(fs.readFileSync(PAGES_FILE, "utf8"));
    if (j && typeof j.session === "string") SESSION = j.session;
    if (Array.isArray(j.pages)) PAGES = j.pages;
  } catch {
    PAGES = [];
  }
}

function savePages() {
  fs.mkdirSync(CONTEXT_DIR, { recursive: true });
  fs.writeFileSync(PAGES_FILE, JSON.stringify({ session: SESSION, pages: PAGES }, null, 2), "utf8");
}

function nextCode() {
  return "P" + (PAGES.length + 1);
}

/** 追加一条工作过程记忆（按会话+页面，可事后引用）。 */
function appendHistory(rec) {
  try {
    fs.mkdirSync(CONTEXT_DIR, { recursive: true });
    fs.appendFileSync(HISTORY_FILE, JSON.stringify({ session: SESSION, ...rec }) + "\n");
  } catch {
    /* 历史写入失败不阻断主流程 */
  }
}

/**
 * 写入一页：同 URL 已存在则原地更新（不新增编号、不重复记历史），
 * 仅当正文变化时才落盘+记历史；新 URL 则追加为下一编号 Pn。
 */
function upsertPage(rec) {
  const idx = PAGES.findIndex((p) => p.url === rec.url);
  if (idx >= 0) {
    rec.code = PAGES[idx].code;
    rec.shots = PAGES[idx].shots || []; // 更新正文时保留已有的截图引用
    if (PAGES[idx].text === rec.text) return rec; // 内容未变，跳过写盘
    PAGES[idx] = rec;
  } else {
    rec.code = nextCode();
    rec.shots = [];
    PAGES.push(rec);
  }
  savePages();
  appendHistory(rec);
  return rec;
}

/** 删除某页的所有截图文件（删除页/清空会话时调用）。 */
function removeShots(shots) {
  if (!Array.isArray(shots)) return;
  for (const s of shots) {
    try { fs.unlinkSync(path.join(CONTEXT_DIR, s.file)); } catch {}
  }
}
function codeToPage(code) {
  return PAGES.find((p) => p.code === code);
}
function nextShotSeq(page) {
  const arr = (page && page.shots) || [];
  let max = 0;
  for (const s of arr) if (typeof s.seq === "number" && s.seq > max) max = s.seq;
  return max + 1;
}
/** 估算截图目录总占用，超过限额时删除最旧的一张（按 seq 最小者）。 */
function enforceShotQuota() {
  let files = [];
  try { files = fs.readdirSync(SHOTS_DIR).filter((f) => /\.png$/.test(f)); } catch { return; }
  if (files.length < SHOT_TOTAL_COUNT) return;
  // 按文件名（含时间戳）升序删到上限内
  files.sort();
  while (files.length >= SHOT_TOTAL_COUNT) {
    try { fs.unlinkSync(path.join(SHOTS_DIR, files.shift())); } catch { break; }
  }
}

function clearSession() {
  // 清空会话时一并删除全部截图文件
  for (const p of PAGES) removeShots(p.shots);
  SESSION = SESSION_PREFIX + Date.now();
  PAGES = [];
  savePages();
}

/** 处理截图上传：落盘 context/shots/，页对象 shots[] push；返回引用 URL。 */
async function handleScreenshot(body, req) {
  let data;
  try { data = JSON.parse(body); } catch { return { code: 1, error: "body 不是合法 JSON" }; }
  // 允许 dataUrl 或裸 base64；格式仅支持 png/jpeg
  let dataUrl = typeof data.dataUrl === "string" ? data.dataUrl : "";
  let b64 = typeof data.base64 === "string" ? data.base64 : "";
  if (!dataUrl && b64) dataUrl = "data:image/png;base64," + b64;
  const m = /^data:image\/(png|jpe?g);base64,(.+)$/i.exec(dataUrl);
  if (!m) return { code: 1, error: "截图必须为 PNG/JPEG 的 dataURL（base64）" };
  const ext = m[1].toLowerCase().replace("jpg", "jpeg");
  let buf;
  try { buf = Buffer.from(m[2], "base64"); } catch { return { code: 1, error: "base64 解码失败" }; }
  if (buf.length > MAX_SHOT_BYTES) return { code: 1, error: "单张截图超过 10MB 上限" };

  // 解析目标页：优先用 code，其次按 url 在现有页里查，再无则新建一条（带正文占位）
  let code = typeof data.code === "string" ? data.code : "";
  let page = code ? codeToPage(code) : null;
  if (!page && typeof data.url === "string" && data.url) {
    page = PAGES.find((p) => p.url === data.url) || null;
    if (page) code = page.code;
  }
  if (!page) {
    // 没有对应文字页：新建一条占位（title/url 来自调用方），保留截图引用
    const url = (typeof data.url === "string" ? data.url : "").slice(0, 2000);
    const title = (typeof data.title === "string" ? data.title : "截图页面").slice(0, 500);
    const rec = { source: "screenshot", url, title, text: "", chars: 0, tokens: 0, truncated: false, selection: "", shots: [] };
    rec.code = nextCode();
    PAGES.push(rec);
    page = rec;
    code = rec.code;
  }
  const seq = nextShotSeq(page);
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  const ts = new Date().toISOString().replace(/[-:]/g, "").replace(/\..+/, "");
  const fname = `${code}_${seq}-${ts}.${ext === "jpeg" ? "jpg" : "png"}`;
  fs.writeFileSync(path.join(SHOTS_DIR, fname), buf);
  enforceShotQuota();
  if (!Array.isArray(page.shots)) page.shots = [];

  // 引用 URL：优先用请求 Host 推断（客户端可访问地址），不要硬编码 127.0.0.1
  const host = (req && req.headers && req.headers.host) || "";
  const base = host ? `http://${host}` : `http://${process.env.PAGEQA_BRIDGE_HOST || "127.0.0.1"}:${PORT}`;
  const shotUrl = `${base}/shot?code=${encodeURIComponent(code)}&seq=${seq}`;
  page.shots.push({ seq, file: "shots/" + fname, ext, bytes: buf.length, width: data.width || 0, height: data.height || 0, ts: Date.now(), url: shotUrl });
  savePages();

  return { code: 0, data: { code, seq, file: "shots/" + fname, ext, bytes: buf.length, url: shotUrl, total: page.shots.length } };
}

/** 读取截图字节（GET /shot?code=P2&seq=1）。 */
function handleShotGet(u) {
  const code = u.searchParams.get("code");
  const seq = parseInt(u.searchParams.get("seq") || "0", 10);
  if (!code || !/^P\d+$/.test(code) || !seq) return { status: 400, error: "参数错误" };
  const page = codeToPage(code);
  if (!page || !Array.isArray(page.shots)) return { status: 404, error: "未找到页面" };
  const s = page.shots.find((x) => x.seq === seq);
  if (!s) return { status: 404, error: "未找到该截图编号" };
  try {
    const buf = fs.readFileSync(path.join(CONTEXT_DIR, s.file));
    const ct = s.ext === "jpeg" ? "image/jpeg" : "image/png";
    return { status: 200, buf, contentType: ct };
  } catch { return { status: 404, error: "截图文件缺失" }; }
}

/** 删除页时同步删截图文件。 */
function deletePage(code) {
  const idx = PAGES.findIndex((p) => p.code === code);
  if (idx < 0) return { ok: false, why: "未找到编号 " + code };
  removeShots(PAGES[idx].shots);
  PAGES.splice(idx, 1);
  PAGES.forEach((p, i) => { p.code = "P" + (i + 1); });
  savePages();
  return { ok: true, removed: code, renumbered: true };
}

/* ---------- 收藏夹 ---------- */

function readBookmarks() {
  try {
    const raw = fs.readFileSync(BOOKMARKS_FILE, "utf8");
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function writeBookmarks(list) {
  fs.mkdirSync(path.dirname(BOOKMARKS_FILE), { recursive: true });
  fs.writeFileSync(BOOKMARKS_FILE, JSON.stringify(list, null, 2), "utf8");
}

function isValidHttpUrl(s) {
  try {
    const u = new URL(s);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

async function handleAddBookmark(body) {
  let data;
  try {
    data = JSON.parse(body);
  } catch {
    return { code: 1, error: "body 不是合法 JSON" };
  }
  const url = typeof data.url === "string" ? data.url.trim() : "";
  if (!isValidHttpUrl(url)) return { code: 1, error: "请输入合法的 http/https URL" };
  const title = typeof data.title === "string" ? data.title.trim().slice(0, 200) : "";
  const list = readBookmarks();
  const idx = list.findIndex((b) => b.url === url);
  if (idx >= 0) {
    if (title) list[idx].title = title;
    writeBookmarks(list);
    return { code: 0, data: { existed: true, item: list[idx] } };
  }
  const item = { url, title: title || url, ts: Date.now() };
  list.push(item);
  writeBookmarks(list);
  return { code: 0, data: { existed: false, item } };
}

async function handleRemoveBookmark(body) {
  let data;
  try {
    data = JSON.parse(body);
  } catch {
    return { code: 1, error: "body 不是合法 JSON" };
  }
  const url = typeof data.url === "string" ? data.url.trim() : "";
  if (!url) return { code: 1, error: "缺少 url" };
  const list = readBookmarks();
  const next = list.filter((b) => b.url !== url);
  if (next.length === list.length) return { code: 1, error: "收藏夹中没有该 URL" };
  writeBookmarks(next);
  return { code: 0, data: { removed: url } };
}

/* ---------- HTTP 处理 ---------- */

function json(res, code, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(code, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,DELETE,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Content-Length": Buffer.byteLength(body),
  });
  res.end(body);
}

function readBody(req, limit = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) {
        reject(new Error("body too large"));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

const SOURCES = new Set(["iframe", "url", "paste", "selection", "manual", "fetch-url"]);

function makeRec(data, source, text, url, title) {
  const { text: finalText, truncated } = truncate(text);
  return {
    source,
    url: (url || "").slice(0, 2000),
    title: (title || "").slice(0, 500),
    text: finalText,
    chars: finalText.length,
    tokens: Math.round(finalText.length / 3),
    truncated,
    selection: typeof data.selection === "string" ? data.selection.slice(0, 8000) : "",
    ts: Date.now(),
    iso: new Date().toISOString(),
  };
}

async function handleSnapshot(body) {
  let data;
  try {
    data = JSON.parse(body);
  } catch {
    return { code: 1, error: "body 不是合法 JSON" };
  }
  const text = typeof data.text === "string" ? data.text.trim() : "";
  if (!text) return { code: 1, error: "text 为空，无法建立上下文" };
  const source = SOURCES.has(data.source) ? data.source : "manual";
  const cleaned = looksLikeHtml(text) ? htmlToText(text) : cleanText(text);
  const rec = makeRec(data, source, cleaned, data.url, data.title);
  const before = PAGES.find((p) => p.url === rec.url);
  const willUpdate = before && before.text !== rec.text;
  const saved = upsertPage(rec);
  return {
    code: 0,
    data: { code: saved.code, url: saved.url, title: saved.title, chars: saved.chars, tokens: saved.tokens, truncated: saved.truncated, ts: saved.iso, updated: willUpdate === true, isNew: !before },
  };
}

async function handleFetchUrl(url) {
  if (!/^https?:\/\//i.test(url)) return { code: 1, error: "仅支持 http/https URL" };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      redirect: "follow",
      signal: controller.signal,
      headers: { "User-Agent": "Mozilla/5.0 (dsh-page-qa/0.1) AppleWebKit/537.36" },
    });
    if (!res.ok) return { code: 1, error: "抓取失败 HTTP " + res.status };
    const html = await res.text();
    const text = htmlToText(html);
    if (!text) return { code: 1, error: "页面没有可提取的正文" };
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch ? titleMatch[1].replace(/<[^>]+>/g, "").trim().slice(0, 500) : url;
    const rec = makeRec({}, "fetch-url", text, url, title);
    const saved = upsertPage(rec);
    return { code: 0, data: { code: saved.code, title, chars: saved.chars, tokens: saved.tokens, truncated: saved.truncated, ts: saved.iso } };
  } catch (err) {
    const why = err?.name === "AbortError" ? "抓取超时" : "抓取失败: " + (err?.message || err);
    return { code: 1, error: why };
  } finally {
    clearTimeout(timer);
  }
}

const server = http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET,POST,DELETE,OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    });
    res.end();
    return;
  }

  const u = new URL(req.url, "http://localhost");
  try {
    if (req.method === "GET" && u.pathname === "/health") {
      return json(res, 200, { code: 0, ok: true, service: "dsh-page-qa-bridge", port: PORT });
    }
    if (req.method === "GET" && u.pathname === "/active") {
      const cur = PAGES.length ? PAGES[PAGES.length - 1] : null;
      return json(res, 200, {
        code: 0,
        data: { port: PORT, uptime: Math.round(process.uptime()), session: SESSION, current: cur ? cur.code : null, pages: PAGES.length },
      });
    }
    // 读取当前会话的全部页面（按打开顺序编号 P1..Pn）
    if (req.method === "GET" && u.pathname === "/context") {
      return json(res, 200, {
        code: 0,
        data: { session: SESSION, pages: PAGES, current: PAGES.length ? PAGES[PAGES.length - 1].code : null },
      });
    }
    // 清空当前会话（重置编号，开启新会话）
    if (req.method === "DELETE" && u.pathname === "/context") {
      clearSession();
      return json(res, 200, { code: 0, data: { cleared: true, session: SESSION } });
    }
    // 删除单条上下文（按编号 Pn）；删除后编号重排保持连续
    if (req.method === "DELETE" && u.pathname.startsWith("/context/")) {
      const code = decodeURIComponent(u.pathname.slice("/context/".length));
      if (!/^P\d+$/.test(code)) return json(res, 200, { code: 1, error: "编号格式应为 Pn" });
      const r = deletePage(code);
      if (!r.ok) return json(res, 200, { code: 1, error: r.why });
      return json(res, 200, {
        code: 0,
        data: { removed: r.removed, renumbered: true, current: PAGES.length ? PAGES[PAGES.length - 1].code : null },
      });
    }
    if (req.method === "POST" && u.pathname === "/snapshot") {
      const body = await readBody(req);
      return json(res, 200, await handleSnapshot(body));
    }
    // 截图上传（pageqa 截图兜底）：落盘 context/shots/，返回引用 URL
    if (req.method === "POST" && u.pathname === "/screenshot") {
      const body = await readBody(req, 12 * 1024 * 1024); // 允许更大 body（含 base64 图）
      return json(res, 200, await handleScreenshot(body, req));
    }
    // 读取截图字节（按编号）
    if (req.method === "GET" && u.pathname === "/shot") {
      const r = handleShotGet(u);
      if (r.status === 200) {
        res.writeHead(200, {
          "Content-Type": r.contentType,
          "Content-Length": r.buf.length,
          "Access-Control-Allow-Origin": "*",
          "Cache-Control": "public, max-age=60",
        });
        return res.end(r.buf);
      }
      return json(res, r.status, { code: 1, error: r.error });
    }
    if (req.method === "POST" && u.pathname === "/fetch-url") {
      const body = await readBody(req);
      let data;
      try {
        data = JSON.parse(body);
      } catch {
        return json(res, 200, { code: 1, error: "body 不是合法 JSON" });
      }
      return json(res, 200, await handleFetchUrl(String(data.url || "")));
    }
    if (req.method === "GET" && u.pathname === "/bookmarks") {
      return json(res, 200, { code: 0, data: readBookmarks() });
    }
    if (req.method === "POST" && u.pathname === "/bookmarks") {
      const body = await readBody(req);
      return json(res, 200, await handleAddBookmark(body));
    }
    if (req.method === "DELETE" && u.pathname === "/bookmarks") {
      const body = await readBody(req);
      return json(res, 200, await handleRemoveBookmark(body));
    }
    return json(res, 404, { code: 1, error: "not found" });
  } catch (err) {
    return json(res, 500, { code: 1, error: "internal: " + (err?.message || err) });
  }
});

server.on("error", (err) => {
  if (err && err.code === "EADDRINUSE") {
    // 已有桥进程在跑，静默退出（幂等启动）
    process.exit(0);
  }
  console.error("[dsh-page-qa] bridge error:", err);
  process.exit(1);
});

loadPages();
server.listen(PORT, "0.0.0.0", () => {
  console.log("[dsh-page-qa] PageBridge listening on :" + PORT);
});
