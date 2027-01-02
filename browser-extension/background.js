// DSH 页面问答 · 对话侧边栏 — background service worker
// 职责：
//   1) 桥请求代发（sidepanel -> fetch http://<host>:<port>，绕扩展页混合内容/CORS）
//   2) 自动采集（tabs.onUpdated / onActivated，按壳程序一致的 current/all 规则 + 以桥 /context 去重）
//   3) 手动采集指令（force 重读 / 全部标签遍历）
//   4) DNR 动态规则：剥离 DSH 域反嵌头（sidepanel iframe 内嵌 DSH 用）
//   5) 配置保存 / 连接检测

// Built-in bridge profiles: server bridge / local Windows Desktop bridge.
// 切换预设 = 一键把 host/port/dshUrl 写回当前生效字段；采集链路只读当前字段，故切换对所有请求即时生效。
const BUILTIN_PROFILES = [
  // 默认第一项 = 出厂默认目标：本地 Desktop。点设置可切到服务器或自定义桥。
  { id: "local",  name: "Local Desktop · 127.0.0.1", nameZh: "本地 Desktop · 127.0.0.1", bridgeHost: "127.0.0.1", bridgePort: 7210, dshUrl: "http://127.0.0.1:3084" },
  { id: "server", name: "Server (custom · set address in Settings)", nameZh: "服务器（自定义 · 请在设置中填写地址）", bridgeHost: "", bridgePort: 7210, dshUrl: "" },
];

function tr(locale, en, zh) { return locale === "en" ? en : zh; }
let currentUILocale = "zh";

// Initialize from the shared preference key; keep in sync when other surfaces switch language.
chrome.storage.local.get("dsh_ui_lang", (v) => {
  const p = v && v.dsh_ui_lang;
  if (p === "en" || p === "zh") currentUILocale = p;
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local" || !changes.dsh_ui_lang) return;
  const p = changes.dsh_ui_lang.newValue;
  if (p === "en" || p === "zh") currentUILocale = p;
});

// Show localized built-in profile names without mutating stored custom presets.
function localizedProfiles(profiles, locale) {
  return (profiles || []).map((p) => {
    const builtin = BUILTIN_PROFILES.find((x) => x.id === p.id);
    return builtin && builtin.nameZh ? { ...p, name: tr(locale, builtin.name, builtin.nameZh) } : p;
  });
}

const DEFAULTS = {
  // 出厂默认连本地 Desktop 桥；服务器桥在设置里一键切换。
  bridgeHost: "127.0.0.1",
  bridgePort: 7210,
  // 本地 DSH GUI 的默认尝试地址（仅用于 iframe 显示；可达判定不依赖它，可在设置里改）。
  dshUrl: "http://127.0.0.1:3084",
  // 注意：bridgeProfiles / activeProfileId 不放进 DEFAULTS。
  // saveCfg 用 {...DEFAULTS,...msg.cfg} 补齐，若放这里会把自定义预设冲回内置；
  // 预设只由 getProfiles/applyProfile/addProfile/saveProfiles 显式读写。
  autoCapture: true,
  mode: "current",        // current | all（与壳程序 contextMode 一致）
  leftWidth: 270,         // sidepanel 左栏宽度记忆
  clearMode: "off",       // 自动清空：off | panel-close | browser-start | count
  clearLimit: 50,         // count 模式：页面数上限
};

// 侧边栏面板是否打开（自动采集只在面板打开时运行，避免关面板后仍在后台写服务器）
let panelOpen = false;
try {
  chrome.sidePanel.onOpened && chrome.sidePanel.onOpened.addListener(() => { panelOpen = true; });
  chrome.sidePanel.onClosed && chrome.sidePanel.onClosed.addListener(async () => {
    panelOpen = false;
    // 自动清空方式一：关闭侧边栏时清空
    const cfg = await getCfg().catch(() => null);
    if (cfg && cfg.clearMode === "panel-close") {
      await fetchJson("/context", "DELETE", null, cfg).catch(() => null);
      notify({ kind: "clear", msg: tr(currentUILocale, "Side panel closed; context cleared automatically", "侧边栏关闭，上下文已自动清空") });
    }
  });
} catch (e) { console.error("sidePanel lifecycle events unavailable", e); }

// 自动清空方式二：浏览器下次启动时清空（上次关闭的残留数据）
chrome.runtime.onStartup.addListener(async () => {
  const cfg = await getCfg().catch(() => null);
  if (cfg && cfg.clearMode === "browser-start") {
    await fetchJson("/context", "DELETE", null, cfg).catch(() => null);
    notify({ kind: "clear", msg: tr(currentUILocale, "Browser started; previous context cleared", "浏览器启动，旧上下文已自动清空") });
  }
});

async function getCfg() {
  const stored = await chrome.storage.local.get(DEFAULTS);
  const cfg = { ...DEFAULTS, ...stored };
  // 自愈：本地桥（回环 host）在 dshUrl 为空时自动补本地 Desktop GUI 地址并落盘一次。
  // 这样 testDsh / iframe / dnrRules 都能拿到确定地址，不会对空串 fetch。
  const h = (cfg.bridgeHost || "").toLowerCase().trim();
  if (!cfg.dshUrl && (h === "127.0.0.1" || h === "localhost" || h === "::1")) {
    cfg.dshUrl = "http://127.0.0.1:3084";
    try { await chrome.storage.local.set({ dshUrl: cfg.dshUrl }); } catch (e) { console.warn("heal dshUrl failed", e); }
  }
  return cfg;
}

// 统一的 DSH 地址解析（与 sidepanel.js / popup.js 保持一致）：
// 本地桥回环 host 在 dshUrl 缺省时回退到本地 Desktop GUI；否则返回空表示"未配置"。
function dshUrlOf(cfg) {
  if (cfg && cfg.dshUrl) return cfg.dshUrl;
  const h = ((cfg && cfg.bridgeHost) || "").toLowerCase();
  if (h === "127.0.0.1" || h === "localhost" || h === "::1") return "http://127.0.0.1:3084";
  return "";
}

// 是否本地桥目标：本地桥跑在 DSH Desktop 进程内，桥健康 = DSH Desktop 活着。
function isLocalBridge(cfg) {
  const h = ((cfg && cfg.bridgeHost) || "").trim().toLowerCase();
  return h === "127.0.0.1" || h === "localhost" || h === "::1";
}

function bridgeBase(cfg) {
  return `http://${cfg.bridgeHost}:${cfg.bridgePort}`;
}

// ── 桥目标预设管理 ──
// 内置两项 + 用户自定义，存 chrome.storage.local。切换即把目标字段写回生效配置。
async function getProfiles() {
  const stored = await chrome.storage.local.get(["bridgeProfiles", "activeProfileId"]);
  let profiles = stored.bridgeProfiles;
  if (!Array.isArray(profiles) || !profiles.length) profiles = BUILTIN_PROFILES;
  return { profiles, activeId: stored.activeProfileId || profiles[0].id };
}

// 应用某个预设：写回 host/port/dshUrl 并刷新 DNR（iframe 反嵌头按 dshUrl 域走）
async function applyProfile(id) {
  const { profiles } = await getProfiles();
  const p = profiles.find((x) => x.id === id);
  if (!p) return { code: 1, error: tr(currentUILocale, "Profile not found: " + id, "未找到目标：" + id) };
  const next = {
    bridgeHost: p.bridgeHost,
    bridgePort: p.bridgePort,
    dshUrl: p.dshUrl || "",
    activeProfileId: p.id,
  };
  await chrome.storage.local.set(next);
  const full = await getCfg();
  await updateDnr(full);
  notify({ kind: "profile", msg: tr(currentUILocale,
    `Switched to: ${tr(currentUILocale, p.name || p.id, p.nameZh || p.name || p.id)} (${p.bridgeHost}:${p.bridgePort})`,
    `已切换到：${p.nameZh || p.name || p.id}（${p.bridgeHost}:${p.bridgePort}）`) });
  return { code: 0, cfg: full, profile: p };
}

// ── 采集函数（注入目标页执行，与壳程序 renderer 注入脚本逻辑一致）──
const CAPTURE_FN = function () {
  const d = document;
  const t = d.title || "";
  const u = location.href;
  const r = d.querySelector("article") || d.querySelector("main") || d.body;
  let x = r ? (r.innerText || r.textContent || "") : "";
  if (!x || x.trim().length < 10) x = d.body ? (d.body.innerText || d.body.textContent || "") : "";
  x = x.replace(/[ \t\r\n]+/g, " ").trim();
  return { title: t, url: u, text: x };
};

async function readTab(tabId) {
  const res = await chrome.scripting.executeScript({
    target: { tabId },
    func: CAPTURE_FN,
  });
  const data = res && res[0] && res[0].result;
  if (!data || !data.text || data.text.length < 5) {
    throw new Error("该页无可提取正文（登录页/JS 渲染/无正文）");
  }
  return data;
}

// ── 去重判断（权威 = 桥 /context，与壳一致；外部 DELETE /context 后能重新加载）──
async function isLoaded(cfg, url) {
  try {
    const j = await fetchJson(`/context`, "GET", null, cfg);
    return (j.data && j.data.pages || []).some((p) => p.url === url);
  } catch {
    return false; // 桥不可达时当作未加载，让 POST 自己报错
  }
}

async function fetchJson(path, method, body, cfg) {
  const base = bridgeBase(cfg);
  const r = await fetch(base + path, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  return r.json();
}

function notify(evt) {
  chrome.storage.local.set({ lastEvent: { ts: Date.now(), ...evt } });
}

// ── 核心：采集一个标签页 ──
// 自动/手动都走「重新读取 → POST /snapshot」，由桥按「URL + 正文」去重：
//   同 URL 同正文 → 桥不落盘（返回 updated:false）；
//   同 URL 正文变化 → 桥原地更新（返回 updated:true）；
//   新 URL → 追加新编号。
// 不再在扩展层按 URL 存在性提前跳过（那会导致网页内容变了也不会更新）。
async function captureTab(tab, force, cfg) {
  if (!tab || tab.id == null) return { skipped: true, reason: "no-tab" };
  const url = tab.url || "";
  if (!/^https?:\/\//i.test(url)) return { skipped: true, reason: "not-http" };
  if (tab.incognito) return { skipped: true, reason: "incognito" };

  let data;
  try {
    data = await readTab(tab.id);
  } catch (e) {
    return { skipped: true, reason: "read", error: String(e.message || e) };
  }
  const j = await fetchJson("/snapshot", "POST", {
    source: "url", url: data.url, title: data.title, text: data.text,
  }, cfg);
  if (j.code === 0) {
    return { ok: true, code: j.data.code, url: data.url, title: data.title, chars: j.data.chars, updated: !!j.data.updated, isNew: !!j.data.isNew };
  }
  return { skipped: true, reason: "bridge", error: j.error || "unknown" };
}

// ── 独立截图采集（覆盖读不到正文的页面，如百度首页、JS 渲染、登录页）──
// 走 chrome.tabs.captureVisibleTab，把可视区域截图上传桥 /screenshot，
// 截图落盘不进消息，仅返回引用 URL，自动加入上下文。
let shotInFlight = false; // 防止快速连点导致两次截图交错（交错也会造成画面对不上）
async function captureShot(cfg) {
  if (shotInFlight) return { code: 1, error: "正在截图，请稍候" };
  shotInFlight = true;
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true }).catch(() => [null]);
    if (!tab || tab.id == null) return { code: 1, error: "无活动标签" };
    if (tab.incognito) return { code: 1, error: "隐身标签不支持截图" };
    const url0 = tab.url || "";
    if (!/^https?:\/\//i.test(url0)) return { code: 1, error: "非 http(s) 页面" };
    // 先截图：captureVisibleTab 抓的是「当前活动标签」可视区域（API 只能按窗口抓活动标签）
    let dataUrl;
    try {
      dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" });
    } catch (e) {
      return { code: 1, error: "截图失败：" + String(e && e.message || e) };
    }
    if (!dataUrl) return { code: 1, error: "截图返回为空（可能页面正在加载）" };
    // 截图后立即复核：活动标签是否还是同一页？切走则图像与 url 对不上 → 丢弃，避免错挂上下文
    const [tab2] = await chrome.tabs.query({ active: true, currentWindow: true }).catch(() => [null]);
    const url1 = (tab2 && tab2.url) || "";
    if (url1 !== url0) {
      return { code: 1, error: "截图过程中页面被切换，已取消（请保持稳定后重试）" };
    }
    // 一致性通过：此刻再按 url0 解析归属页编号最准
    let code = "";
    try {
      const j = await fetchJson(`/context`, "GET", null, cfg);
      const p = (j.data && j.data.pages || []).find((p) => p.url === url0);
      if (p) code = p.code;
    } catch {}
    const j = await fetchJson("/screenshot", "POST", {
      dataUrl,
      url: url0,
      title: tab.title || "",
      width: 0, height: 0,
      code,
    }, cfg);
    if (j.code === 0) return { code: 0, data: j.data };
    return { code: 1, error: j.error || "截图上传失败" };
  } finally {
    shotInFlight = false;
  }
}

// ── 自动采集触发（壳语义：current 只采活动标签；all 采所有完成加载的标签）──
// 自动清空方式三：页面数达到上限时先清空再继续（count 模式）
async function ensureCapacity(cfg) {
  if (!cfg || cfg.clearMode !== "count") return;
  try {
    const j = await fetchJson("/context", "GET", null, cfg);
    const n = (j.data && j.data.pages || []).length;
    if (n >= cfg.clearLimit) {
      await fetchJson("/context", "DELETE", null, cfg);
      notify({ kind: "clear", msg: tr(currentUILocale, `Context reached the ${cfg.clearLimit}-page limit and was cleared`, `上下文达到 ${cfg.clearLimit} 页上限，已自动清空`) });
    }
  } catch {}
}

async function maybeAutoCapture(tab) {
  const cfg = await getCfg();
  if (!cfg.autoCapture) return;
  if (!panelOpen) return; // 侧边栏未打开：暂停自动采集（避免后台静默写服务器）
  if (!tab || tab.id == null) return;
  if (cfg.mode === "current" && !tab.active) return; // 非活动标签不采
  await ensureCapacity(cfg);
  // 始终重新读取 → POST（桥按 URL+正文去重：内容变了会原地更新）
  const r = await captureTab(tab, true, cfg);
  if (r.ok) {
    notify({ kind: "auto", ok: true, msg: r.updated
      ? tr(currentUILocale, `Content changed; ${r.code} updated`, `内容有变化，${r.code} 已更新`)
      : tr(currentUILocale, `Captured ${r.code}`, `已采集 ${r.code}`) });
  }
}

function hostOf(u) { try { return new URL(u).host; } catch { return u; } }

chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  if (info.status === "complete") maybeAutoCapture(tab);
});
chrome.tabs.onActivated.addListener(async (info) => {
  // 切换标签 400ms 后补采（与壳 activateTab 语义一致）
  setTimeout(async () => {
    const tab = await chrome.tabs.get(info.tabId).catch(() => null);
    if (tab) maybeAutoCapture(tab);
  }, 400);
});

// ── DNR：剥离 DSH 域反嵌头，sidepanel iframe 才能嵌 DSH（自家 SPA 允许被嵌）──
function dnrRules(cfg) {
  let dsh = dshUrlOf(cfg);
  // 非回环桥且 dshUrl 未配置时，按 bridgeHost 兜底 DSH 域（跟随实际桥主机，不写死 IP）
  if (!dsh && cfg.bridgeHost) dsh = `https://${cfg.bridgeHost}:3083`;
  if (!dsh) return [];
  let host;
  try { host = new URL(dsh).host; } catch { return []; }
  return [{
    id: 1,
    priority: 2,
    action: {
      type: "modifyHeaders",
      responseHeaders: [
        { header: "X-Frame-Options", operation: "remove" },
        { header: "Content-Security-Policy", operation: "remove" },
      ],
    },
    condition: {
      urlFilter: "||" + host,
      resourceTypes: ["main_frame", "sub_frame", "xmlhttprequest"],
    },
  }];
}

async function updateDnr(cfg) {
  try {
    await chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds: [1],
      addRules: dnrRules(cfg),
    });
  } catch (e) { console.error("DNR update failed", e); }
}

// ── 安装：初始化 DNR ──
// 注意：action 有 default_popup，点图标显示双选项 popup（打开侧边栏 / 打开 DSH 页面），不再直接开侧栏
chrome.runtime.onInstalled.addListener(async () => {
  try { await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }); } catch {}
  // 首次安装 / 从旧版升级：默认连本地 Desktop 桥（仅一次），之后尊重用户在设置里的选择。
  try {
    const st = await chrome.storage.local.get(["profileInitialized"]);
    if (!st.profileInitialized) {
      await applyProfile("local");
      await chrome.storage.local.set({ profileInitialized: true });
    }
  } catch (e) { console.warn("init default profile failed", e); }
  const cfg = await getCfg();
  await updateDnr(cfg);
});

chrome.action.onClicked.addListener(async (tab) => {
  // 有 default_popup 时此回调不会触发；保留作兜底（popup 加载失败等场景）
  try { await chrome.sidePanel.open({ tabId: tab && tab.id }); } catch {}
});

/** 程序化关闭侧边栏：真实 windowId → tabId → setOptions 强制隐藏（立即恢复）。 */
async function closePanelForReal() {
  const results = [];
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab) throw new Error("无活动标签");
    try {
      await chrome.sidePanel.close({ windowId: tab.windowId });
      results.push("windowId-ok");
      return { ok: true, how: "windowId", results };
    } catch (e) { results.push("windowId-ERR:" + (e && e.message)); }
    try {
      await chrome.sidePanel.close({ tabId: tab.id });
      results.push("tabId-ok");
      return { ok: true, how: "tabId", results };
    } catch (e) { results.push("tabId-ERR:" + (e && e.message)); }
  } catch (e) { results.push("query-ERR:" + (e && e.message)); }
  try {
    await chrome.sidePanel.setOptions({ enabled: false });
    results.push("disable-ok");
    await chrome.sidePanel.setOptions({ enabled: true });
    return { ok: true, how: "setOptions", results };
  } catch (e) { results.push("disable-ERR:" + (e && e.message)); }
  return { ok: false, results };
}

// ── 消息路由 ──
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    if (!msg || typeof msg !== "object") return sendResponse({ code: 1, error: "bad msg" });
    const cfg = await getCfg();

    switch (msg.type) {
      case "setLocale": {
        const locale = msg.locale === "en" ? "en" : "zh";
        currentUILocale = locale;
        if (typeof chrome.i18n !== "undefined" && chrome.i18n.setUILanguage) {
          try { await chrome.i18n.setUILanguage(locale); } catch (e) {}
        }
        const manifest = chrome.runtime.getManifest();
        const name = locale === "en" ? "DSH Page QA · Bilingual" : "DSH 页面问答 · 对话侧边栏";
        const desc = locale === "en"
          ? "Read-only capture of web pages into your own DSH session and knowledge base. Supports Web and local Desktop sidebars via a local bridge, no API Key required. Chinese / English UI switch in Settings."
          : "只读采集当前网页送入你自己的 DSH 会话与知识库提问；支持 Web 侧栏与本地 Desktop 双模式，经本地桥转发，无需 API Key。设置中可切换中英文界面。";
        if (typeof chrome.action !== "undefined" && chrome.action.setTitle) {
          try { await chrome.action.setTitle({ title: name }); } catch (e) {}
        }
        return sendResponse({ code: 0, ok: true, locale, version: manifest.version, name, description: desc });
      }
      case "bridge": {
        const j = await fetchJson(msg.path || "/", msg.method || "GET", msg.body, cfg)
          .catch((e) => ({ code: 1, error: String(e && e.message || e) }));
        return sendResponse(j);
      }
      case "getState": {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true }).catch(() => [null]);
        return sendResponse({ code: 0, cfg, activeTab: tab ? { id: tab.id, title: tab.title, url: tab.url } : null });
      }
      case "capture": {
        // force=true 采当前活动标签；all=true 遍历全部标签 force=false
        await ensureCapacity(cfg);
        if (msg.all) {
          const tabs = await chrome.tabs.query({}).catch(() => []);
          let added = 0;
          for (const t of tabs) {
            if (!t || t.id == null) continue;
            const r = await captureTab(t, false, cfg);
            if (r.ok) added++;
          }
          notify({ kind: "manual-all", msg: tr(currentUILocale, `Done: ${added} new page(s) loaded`, `已加载 ${added} 个新页面`) });
          return sendResponse({ code: 0, data: { added } });
        }
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true }).catch(() => [null]);
        const r = await captureTab(tab, !!msg.force, cfg);
        if (r.ok) notify({ kind: "manual", msg: tr(currentUILocale, `Captured ${r.code} · ${hostOf(r.url)}`, `已记录 ${r.code} · ${hostOf(r.url)}`) });
        return sendResponse({ code: r.ok ? 0 : 1, data: r, error: r.error });
      }
      case "captureShot": {
        // 独立截图采集：点击截图按钮 → 截可视区域 → 上传桥，自动加入上下文
        const r = await captureShot(cfg);
        if (r.code === 0) notify({ kind: "manual", msg: tr(currentUILocale, `Screenshot added to ${r.data.code} (#${r.data.seq})`, `截图已加入 ${r.data.code}（第 ${r.data.seq} 张）`) });
        else notify({ kind: "manual", msg: tr(currentUILocale, "Screenshot failed: " + r.error, "截图失败：" + r.error) });
        return sendResponse(r);
      }
      case "closePanel": {
        // 程序化关闭侧边栏面板。坑（Chrome 126+/156 内核实测）：
        //  - close({windowId: WINDOW_ID_CURRENT=-2}) → "No window with id: -2"（特殊常量不被接受）
        //  - close() 无参 → 签名错误（必须带 options）
        //  - close({tabId}) → 只对 per-tab 面板有效，窗口级面板报 "No active tab-specific side panel"
        // 正确姿势：close({windowId: 真实 windowId})；setOptions({enabled:false}) 强制隐藏作终极兜底
        const r = await closePanelForReal();
        return sendResponse(r);
      }
      case "clearOne": {
        // 删除单条上下文（桥 DELETE /context/:code，删除后编号重排保持连续）
        const j = await fetchJson(`/context/${encodeURIComponent(msg.code)}`, "DELETE", null, cfg)
          .catch((e) => ({ code: 1, error: String(e && e.message || e) }));
        if (j.code === 0) notify({ kind: "clear", msg: tr(currentUILocale, `Deleted ${msg.code}; numbers renumbered`, `已删除 ${msg.code}（编号已重排）`) });
        return sendResponse(j);
      }
      case "clearAll": {
        // 手动清空全部上下文（桥 DELETE /context，编号从 P1 重新开始）
        const j = await fetchJson("/context", "DELETE", null, cfg)
          .catch((e) => ({ code: 1, error: String(e && e.message || e) }));
        if (j.code === 0) notify({ kind: "clear", msg: tr(currentUILocale, "Context cleared", "上下文已清空") });
        return sendResponse(j);
      }
      case "saveCfg": {
        const next = { ...DEFAULTS, ...msg.cfg };
        await chrome.storage.local.set(next);
        await updateDnr(next);
        return sendResponse({ code: 0 });
      }
      case "getProfiles": {
        const { profiles, activeId } = await getProfiles();
        return sendResponse({ code: 0, profiles: localizedProfiles(profiles, currentUILocale), activeId });
      }
      case "switchProfile": {
        const r = await applyProfile(msg.id);
        return sendResponse(r);
      }
      case "saveProfiles": {
        // msg.profiles: 完整替换列表；msg.activeId 可选。内置项不允许被删空。
        const list = Array.isArray(msg.profiles) && msg.profiles.length ? msg.profiles : BUILTIN_PROFILES;
        const patch = { bridgeProfiles: list };
        if (msg.activeId) patch.activeProfileId = msg.activeId;
        await chrome.storage.local.set(patch);
        return sendResponse({ code: 0, profiles: list });
      }
      case "addProfile": {
        const { profiles } = await getProfiles();
        const p = msg.profile || {};
        if (!p.bridgeHost) return sendResponse({ code: 1, error: tr(currentUILocale, "bridgeHost is required", "缺少 bridgeHost") });
        const host = String(p.bridgeHost).trim().toLowerCase();
        const port = Number(p.bridgePort) || 7210;
        // 去重：同一 bridgeHost+bridgePort 已存在就不复制，直接切到那条。
        // 这样用户在下面填好地址再点「存为预设」，不会凭空多出一条重复项。
        const dup = profiles.find((x) =>
          String(x.bridgeHost).trim().toLowerCase() === host && (Number(x.bridgePort) || 7210) === port
        );
        if (dup) {
          const r = await applyProfile(dup.id);
          return sendResponse({ code: 0, profiles, item: dup, duplicate: true, switched: r });
        }
        const item = {
          id: p.id || ("custom-" + Date.now()),
          name: p.name || p.bridgeHost,
          bridgeHost: host,
          bridgePort: port,
          dshUrl: p.dshUrl || "",
        };
        const list = profiles.concat(item);
        await chrome.storage.local.set({ bridgeProfiles: list });
        return sendResponse({ code: 0, profiles: list, item });
      }
      case "deleteProfile": {
        // 自定义预设可删；内置 local/server 不可删。删当前生效项则回切 local。
        const { profiles } = await getProfiles();
        const id = msg.id;
        const target = profiles.find((x) => x.id === id);
        if (!target) return sendResponse({ code: 1, error: tr(currentUILocale, "Profile not found", "未找到目标") });
        if (BUILTIN_PROFILES.some((x) => x.id === id)) {
          return sendResponse({ code: 1, error: tr(currentUILocale, "Built-in profile cannot be deleted", "内置目标不可删除") });
        }
        const list = profiles.filter((x) => x.id !== id);
        await chrome.storage.local.set({ bridgeProfiles: list });
        const st = await chrome.storage.local.get(["activeProfileId"]);
        if (st.activeProfileId === id) {
          const r = await applyProfile("local");
          return sendResponse({ code: 0, profiles: list, switched: r });
        }
        return sendResponse({ code: 0, profiles: list });
      }
      case "testBridge": {
        const j = await fetchJson("/health", "GET", null, cfg).catch((e) => ({ code: 1, error: String(e && e.message || e) }));
        return sendResponse({ code: 0, health: j });
      }
      case "testDsh": {
        // 根因根治：一律以桥自报的 /health 为准。
        // 本地桥 /health 带 local:true（桥跑在 DSH Desktop 进程内，是本地桥独有标志），
        // 桥健康 == DSH Desktop 活着。是否本地由桥自身声明，不用 cfg.bridgeHost 猜、
        // 也不 fetch 猜测的 GUI 端口（3084 是当初假设值，Windows 上未必监听）。
        // 这样「桥 OK 但 DSH 不可达」在本地桥上从逻辑上不再可能出现。
        // DSH 0.3.0-rc.4+ 的启动 token 只在根路径（GET /?token=...）exchange 为
        // 签名 Cookie 并 303 重定向 ./，带 token 的其他路径直接 401；因此探测必须
        // 用用户填的完整启动 URL，不能改成 /api/plugins 等子路径。
        // 服务器上有自签证书时必须容错 certificate 错误（用户可在设置里安装证书，
        // 但探测不能因此误报「不可达」；浏览器仍能正常打开该 URL）。
        const j = await fetchJson("/health", "GET", null, cfg)
          .catch((e) => ({ code: 1, error: String(e && e.message || e) }));
        const healthOk = !!(j && j.code === 0 && j.ok);
        if (j && j.local === true) {
          return sendResponse({
            code: healthOk ? 0 : 1,
            status: healthOk ? 200 : 0,
            ok: healthOk,
            local: true,
            error: healthOk ? undefined : tr(currentUILocale, "Local DSH Desktop bridge not ready (start Desktop)", "本地 DSH Desktop 桥未就绪（确认 Desktop 已启动）"),
          });
        }
        // 服务器桥：先确认桥自身就绪，再无 cookie 探测 DSH：303=token 有效、401=token 无效/过期
        if (!healthOk) return sendResponse({ code: 1, error: tr(currentUILocale, "Bridge not ready (start the bridge service)", "桥未就绪（确认桥服务已启动）") });
        const url = dshUrlOf(cfg);
        if (!url) return sendResponse({ code: 1, error: tr(currentUILocale, "DSH URL not configured (set it in Settings)", "未配置 DSH 链接（请在设置里填 DSH 地址）") });
        // DSH 探测目标只接受用户配置的站点地址，拒绝元数据/链路本地/凭据 URL。
        let dshTarget;
        try { dshTarget = new URL(url); } catch { return sendResponse({ code: 1, error: tr(currentUILocale, "Invalid DSH URL", "DSH 链接格式错误") }); }
        const badHost = /^(169\.254\.|metadata\.google\.internal$|metadata\.azure\.com$|100\.100\.100\.200$|fe80:|fc|fd)/i.test(dshTarget.hostname)
          || !!(dshTarget.username || dshTarget.password);
        if ((dshTarget.protocol !== "http:" && dshTarget.protocol !== "https:") || badHost) {
          return sendResponse({ code: 1, error: tr(currentUILocale, "DSH URL target not allowed", "DSH 链接目标不允许") });
        }
        // 先走同源 HTTP 桥的 /dsh-probe（只探测服务器自己的 latest-token 链接）：
        // 1) 自签证书未安装时 MV3 fetch 直连 HTTPS 会直接 Failed to fetch，桥代探可拿到
        //    真实的 303/200/401 与服务器实际 TLS 证书；
        // 2) 若用户已安装证书，再直连一次确认扩展侧链路也通。
        let bridged = null;
        try {
          const pr = await fetch(bridgeBase(cfg) + "/dsh-probe");
          if (pr && pr.ok) bridged = await pr.json();
        } catch {}
        let r = null, certWarning = false, fetchErr = "";
        try {
          r = await fetch(url, { method: "GET", redirect: "manual" });
        } catch (e) {
          fetchErr = String((e && e.message) || e);
          // 若桥代探已确认 token 有效（303）或已登录（200），则不必为浏览器侧证书
          // 未信任误报「不可达」，把真实证书和下载入口交给前端即可。
          if (bridged && bridged.ok) {
            return sendResponse({
              code: 0,
              status: bridged.status,
              ok: true,
              certWarning: true,
              certPem: bridged.certPem || null,
              certDownload: bridged.certDownload || null,
              certTrusted: false,
              note: tr(currentUILocale, "Server token is valid; install the self-signed certificate and restart the browser.", "服务器 token 有效；浏览器未信任自签证书，请安装证书后重启浏览器。"),
            });
          }
          // MV3 扩展 fetch 不能跳过自签证书校验；静默开一次标签页让 Chrome
          // 对自签证书做出信任决定，之后再探测即可通过。
          try {
            const parsed = new URL(url);
            if (parsed.protocol === "https:" && /certificate|ssl|cert|security|Failed to fetch/i.test(fetchErr)) {
              const tab = await chrome.tabs.create({ url, active: false }).catch(() => null);
              if (tab && tab.id != null) {
                await new Promise((resolve) => setTimeout(resolve, 1200));
                await chrome.tabs.remove(tab.id).catch(() => {});
              }
              r = await fetch(url, { method: "GET", redirect: "manual" });
              certWarning = true;
            }
          } catch (e2) {
            fetchErr = String((e2 && e2.message) || e2);
          }
        }
        const status = r ? r.status : 0;
        const ok = status === 303 || status === 200 || !!(bridged && bridged.ok);
        const realStatus = status || (bridged && bridged.status) || 0;
        return sendResponse({
          code: r ? 0 : 1,
          status: realStatus,
          ok,
          certWarning: certWarning || /certificate|ssl|cert/i.test(fetchErr) || !!(bridged && bridged.certPem && bridged.certTrusted === false),
          certPem: bridged && bridged.certPem ? bridged.certPem : null,
          certDownload: bridged && bridged.certDownload ? bridged.certDownload : null,
          certTrusted: bridged ? bridged.certTrusted : undefined,
          note: bridged && bridged.ok && !r ? bridged.note : undefined,
          error: ok ? undefined : tr(currentUILocale,
            `DSH unreachable (${fetchErr || (bridged && bridged.error) || "check network / certificate"})`,
            `DSH 不可达（${fetchErr || (bridged && bridged.error) || "检查网络/证书"}）`),
        });
      }
      default:
        return sendResponse({ code: 1, error: "unknown msg" });
    }
  })();
  return true; // 异步 sendResponse
});
