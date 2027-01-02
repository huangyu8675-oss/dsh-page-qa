// DSH 页面问答 — action popup：两个入口
"use strict";

PageQAI18n.applyStatic();
PageQAI18n.subscribe(() => PageQAI18n.applyStatic());

const langSel = document.getElementById("langSel");
function syncLangSel() { if (langSel) langSel.value = PageQAI18n.getPreference(); }
syncLangSel();
PageQAI18n.subscribe(syncLangSel);
if (langSel) langSel.addEventListener("change", () => PageQAI18n.setPreference(langSel.value, "popup"));

// 出厂默认连本地 Desktop 桥；服务器桥在设置里切换。
const DEFAULTS = { bridgeHost: "127.0.0.1", bridgePort: 7210, dshUrl: "http://127.0.0.1:3084" };

async function getCfg() {
  return { ...DEFAULTS, ...(await chrome.storage.local.get(DEFAULTS)) };
}

// 本地桥（回环 host）缺省 dshUrl 时回退到本地 Desktop GUI，避免跳错 https://127.0.0.1:3083
function dshUrlOf(cfg) {
  if (cfg.dshUrl) return cfg.dshUrl;
  const h = (cfg.bridgeHost || "").toLowerCase();
  if (h === "127.0.0.1" || h === "localhost" || h === "::1") return "http://127.0.0.1:3084";
  return "";
}

// 本地 DSH Desktop 是 Electron 桌面应用，无可供浏览器打开的网页；回环地址一律视为本地模式
function isLocalDshMode(cfg) {
  const u = ((cfg && cfg.dshUrl) || "").trim();
  if (!u) return true;
  try {
    const h = new URL(u).hostname.toLowerCase().replace(/^\[|\]$/g, "");
    return h === "127.0.0.1" || h === "localhost" || h === "::1";
  } catch (e) { return true; }
}

async function openSidePanel() {
  try {
    await chrome.sidePanel.open({ windowId: chrome.windows.WINDOW_ID_CURRENT });
  } catch (e) {
    try { await chrome.sidePanel.open({}); } catch {}
  }
}

document.getElementById("side").onclick = async () => {
  await openSidePanel();
  window.close();
};

document.getElementById("page").onclick = async () => {
  const cfg = await getCfg();
  if (isLocalDshMode(cfg)) {
    // 本地 DSH Desktop 无网页可开：打开侧栏看引导（Desktop 侧栏「浏览器」面板才是提问入口）
    await openSidePanel();
    window.close();
    return;
  }
  chrome.tabs.create({ url: dshUrlOf(cfg) || `https://${cfg.bridgeHost}:3083/` });
  // 若侧栏还开着，自动收回（background 多级 close：真实 windowId → tabId → setOptions 强制隐藏）
  try { await chrome.runtime.sendMessage({ type: "closePanel" }); } catch {}
  window.close();
};
