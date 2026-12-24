// DSH 页面问答 · 对话侧边栏 — sidepanel 逻辑（精简版）
"use strict";

const $ = (id) => document.getElementById(id);
// 出厂默认连本地 Desktop 桥（127.0.0.1:7210），设置里可切换到服务器/自定义桥。
// 桥预设列表只由 background 管理，此处 DEFAULTS 不放 bridgeProfiles/activeProfileId，
// 否则 saveCfg 会把空预设写回 storage 冲掉用户自定义目标。
const DEFAULTS = { bridgeHost: "127.0.0.1", bridgePort: 7210, dshUrl: "http://127.0.0.1:3084", autoCapture: true, mode: "current", leftWidth: 270, leftCollapsed: true, clearMode: "off", clearLimit: 50 };
let cfg0 = DEFAULTS; // 当前生效配置（截图引用 URL 等需要）

// ── 桥请求（SW 代发）──
function bridge(path, method, body) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ type: "bridge", path, method, body }, (r) => {
      resolve(r || { code: 1, error: "no response" });
    });
  });
}
function sw(msg) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(msg, (r) => resolve(r || { code: 1, error: "no response" }));
  });
}
function hostOf(u) { try { return new URL(u).host; } catch { return u; } }

// 统一的 DSH 地址解析：本地桥（回环 host）在 dshUrl 缺省时回退到本地 Desktop GUI，
// 避免错误地回退到 https://127.0.0.1:3083（本地实际是 http://127.0.0.1:3084）。
function dshUrlOf(cfg) {
  if (cfg && cfg.dshUrl) return cfg.dshUrl;
  const h = ((cfg && cfg.bridgeHost) || "").toLowerCase().trim();
  if (h === "127.0.0.1" || h === "localhost" || h === "::1") return "http://127.0.0.1:3084";
  return "";
}

// 本地 DSH 模式判定：dshUrl 为空，或指向回环地址（3084 之类）——这类地址不是可加载的网页。
// DSH Desktop 是 Electron 桌面应用，界面无法被 Chrome 扩展 iframe 加载；此时应走引导而非假 iframe。
function isLocalDshMode(cfg) {
  const u = ((cfg && cfg.dshUrl) || "").trim();
  if (!u) return true;
  try {
    const h = new URL(u).hostname.toLowerCase().replace(/^\[|\]$/g, "");
    return h === "127.0.0.1" || h === "localhost" || h === "::1";
  } catch (e) { return true; }
}

let toastTimer = null;
function toast(msg, isErr) {
  const t = $("toast");
  t.textContent = msg;
  t.style.background = isErr ? "#c0392b" : "#333";
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 3200);
}

// ── 配置 ──
async function loadCfg() {
  const cfg = { ...DEFAULTS, ...(await chrome.storage.local.get(DEFAULTS)) };
  // 自愈：本地桥（回环 host）在 dshUrl 为空时补本地 Desktop GUI 地址并落盘。
  // sidepanel 直接读 storage，若不在这里补，每次新开面板都会显示"未配置 DSH"。
  const h = (cfg.bridgeHost || "").toLowerCase().trim();
  if (!cfg.dshUrl && (h === "127.0.0.1" || h === "localhost" || h === "::1")) {
    cfg.dshUrl = "http://127.0.0.1:3084";
    try { await chrome.storage.local.set({ dshUrl: cfg.dshUrl }); } catch (e) {}
  }
  return cfg;
}
async function saveCfg(patch) {
  const cfg = await loadCfg();
  const next = { ...cfg, ...patch };
  await chrome.storage.local.set(next);
  await sw({ type: "saveCfg", cfg: next });
  // 读回验证：确保真的落盘（storage.local.set 是异步的，读回一次可捕获写入失败）
  const verify = await chrome.storage.local.get(["bridgeHost", "bridgePort", "dshUrl"]);
  if (verify.bridgeHost !== next.bridgeHost || verify.dshUrl !== (next.dshUrl || "")) {
    // 再补写一次（极端情况下 event page 重启导致第一次写入丢失）
    await chrome.storage.local.set({ bridgeHost: next.bridgeHost, bridgePort: next.bridgePort, dshUrl: next.dshUrl || "" });
  }
  return next;
}

// ── 桥目标预设切换 ──
async function renderProfiles() {
  const r = await sw({ type: "getProfiles" });
  const sel = $("profileSel");
  const profiles = (r && r.profiles) || [];
  sel.innerHTML = profiles.map((p) =>
    `<option value="${p.id}">${p.name || p.id}（${p.bridgeHost}:${p.bridgePort}）</option>`
  ).join("");
  const activeId = (r && r.activeId) || "local";
  sel.value = activeId;
  // 当前目标标签随下拉同步（切换/新增/删除都会走这里）
  const activeOpt = sel.options[sel.selectedIndex];
  if ($("activeTag")) $("activeTag").textContent = "当前：" + (activeOpt ? activeOpt.text : activeId);
  // 当前生效地址回填到手动编辑框（切换后用户仍可微调并保存）
  const cfg = await loadCfg();
  $("sHost").value = cfg.bridgeHost;
  $("sPort").value = cfg.bridgePort;
  $("sDshUrl").value = cfg.dshUrl;
  return profiles;
}

async function onProfileChange(e) {
  const id = e.target.value;
  const r = await sw({ type: "switchProfile", id });
  if (!r || r.code !== 0) { toast("切换桥目标失败：" + ((r && r.error) || "未知"), true); return; }
  cfg0 = await loadCfg();
  $("sHost").value = cfg0.bridgeHost;
  $("sPort").value = cfg0.bridgePort;
  $("sDshUrl").value = cfg0.dshUrl;
  updateDsh(cfg0);
  const sel = $("profileSel");
  const opt = sel.options[sel.selectedIndex];
  if ($("activeTag")) $("activeTag").textContent = "当前：" + (opt ? opt.text : cfg0.bridgeHost);
  await testBridge();
  refreshPages();
  toast("已切换到：" + ((r.profile && r.profile.name) || id));
}

async function onAddProfile() {
  const host = $("sHost").value.trim();
  let dshUrl = $("sDshUrl").value.trim();
  // 回环 host 且 DSH 链接留空时自动补本地 Desktop GUI，避免存了个永远"未配置"的预设
  const h = host.toLowerCase();
  if (!dshUrl && (h === "127.0.0.1" || h === "localhost" || h === "::1")) dshUrl = "http://127.0.0.1:3084";
  const profile = {
    name: $("sHost").value.trim() || "自定义目标",
    bridgeHost: host,
    bridgePort: parseInt($("sPort").value, 10) || 7210,
    dshUrl,
  };
  if (!profile.bridgeHost) { toast("请先填写服务器地址再存为预设", true); return; }
  const r = await sw({ type: "addProfile", profile });
  if (!r || r.code !== 0) { toast("保存预设失败", true); return; }
  // 去重分支：background 已切到同地址的现有项，这里不再重复新增/切换。
  if (!r.duplicate) await sw({ type: "switchProfile", id: r.item.id });
  await renderProfiles();
  $("profileSel").value = r.item.id;
  cfg0 = await loadCfg();
  $("sHost").value = cfg0.bridgeHost;
  $("sPort").value = cfg0.bridgePort;
  $("sDshUrl").value = cfg0.dshUrl;
  updateDsh(cfg0);
  toast(r.duplicate ? "该地址已存在，已切到现有目标：" + (r.item.name || r.item.id) : "已保存并切换到：" + profile.name);
}

async function onDelProfile() {
  const sel = $("profileSel");
  const id = sel.value;
  if (!id) return;
  const r = await sw({ type: "deleteProfile", id });
  if (!r || r.code !== 0) { toast((r && r.error) || "删除失败（内置目标不可删）", true); return; }
  await renderProfiles();
  cfg0 = await loadCfg();
  $("sHost").value = cfg0.bridgeHost;
  $("sPort").value = cfg0.bridgePort;
  $("sDshUrl").value = cfg0.dshUrl;
  updateDsh(cfg0);
  toast("已删除目标" + (r.switched ? "，已切回本地" : ""));
}

// 在线状态只用一个绿点
function setConn(cls) {
  $("connDot").className = "dot " + cls;
}

async function testBridge() {
  setConn("");
  const r = await sw({ type: "testBridge" });
  setConn(r.code === 0 && r.health && r.health.ok ? "ok" : "err");
}

// ── 当前活动标签卡片（左栏内）──
async function updateCurrent() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true }).catch(() => [null]);
  if (!tab || !tab.id) { $("curTitle").textContent = "（无活动标签）"; $("curUrl").textContent = ""; $("curMeta").textContent = ""; return; }
  $("curTitle").textContent = tab.title || "(无标题)";
  $("curUrl").textContent = tab.url || "";
  $("curTitle").title = tab.title || "";
  $("curUrl").title = tab.url || "";
  if (/^https?:/.test(tab.url || "")) {
    try {
      const res = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => (document.body ? document.body.innerText.length : 0) });
      const n = res && res[0] && res[0].result || 0;
      $("curMeta").textContent = `正文约 ${n} 字`;
    } catch { $("curMeta").textContent = "无法读取正文（非 http 页）"; }
  } else {
    $("curMeta").textContent = "非 http(s) 页面";
  }
  // 把「当前活动标签 URL」推给 DSH iframe：让「当前页」模式对齐发消息那一刻的活动页，
  // 避免切走标签页后提问带错页（截图/正文均按各自产生页绑定，不会冲突）。
  pushActiveUrl(tab.url || "");
}

// 向 DSH 会话 iframe 广播当前活动标签 URL（供 client.js postMessage 监听消费）
function pushActiveUrl(url) {
  const f = $("dsh");
  if (f && f.contentWindow) {
    try { f.contentWindow.postMessage({ __pageqaActiveUrl: url || "" }, "*"); } catch (_) {}
  }
}

// ── 上下文列表 + 当前上下文识别 ──
async function refreshPages() {
  const j = await bridge("/context", "GET");
  const el = $("pages");
  const cur = j.data && j.data.current;
  const pages = (j.data && j.data.pages) || [];
  // 右栏顶部当前上下文（自动识别，来自桥的 current）
  const curPg = pages.find((p) => p.code === cur);
  $("ctxInfo").textContent = curPg
    ? `上下文：${cur} · ${(curPg.title || "(无标题)").slice(0, 48)}`
    : (pages.length ? `上下文：${cur || "—"}` : "上下文：—");
  $("ctxInfo").title = curPg ? (curPg.title || "") + "　" + (curPg.url || "") : "";
  if (!pages.length) {
    el.innerHTML = '<div class="empty">（暂无页面记录，点「采集」开始）</div>';
    $("pgCnt").textContent = "";
    return;
  }
  $("pgCnt").textContent = `· ${pages.length} 页 · ${j.data.session || ""}`;
  el.innerHTML = "";
  pages.forEach((p) => {
    const hasShot = Array.isArray(p.shots) && p.shots.length > 0;
    const d = document.createElement("div");
    d.className = "pg" + (p.code === cur ? " cur" : "") + (hasShot ? " has-shot" : "");
    d.innerHTML = `<span class="copy" title="复制编号">[${p.code}]</span>
      <button class="pgdel" title="删除 ${p.code}（编号将重排）">✕</button>
      <span class="cam" title="查看 ${p.shots ? p.shots.length : 0} 张截图" data-code="${p.code}">📷${p.shots ? p.shots.length : 0}</span>
      <div><span class="c">${p.code}</span> <span class="t">${escapeHtml(p.title || "(无标题)")}</span></div>
      <div class="m">${hostOf(p.url)} · ${p.chars} 字${p.truncated ? " · 已截断" : ""}${hasShot ? " · 含截图" : ""}</div>`;
    d.querySelector(".copy").onclick = (e) => {
      e.stopPropagation();
      navigator.clipboard.writeText(`[${p.code}]`).then(() => toast(`已复制 ${p.code} 引用`));
    };
    d.querySelector(".pgdel").onclick = (e) => {
      e.stopPropagation();
      if (confirm(`删除 ${p.code}「${(p.title || "").slice(0, 20)}」？删除后编号会重排，DSH 对话中对该编号的引用不再对应。`)) {
        clearOne(p.code);
      }
    };
    const cam = d.querySelector(".cam");
    if (cam) cam.onclick = (e) => {
      e.stopPropagation();
      const seq = (p.shots && p.shots.length) ? p.shots[p.shots.length - 1].seq : 1;
      chrome.tabs.create({ url: `${cfg0.bridgeHost ? "http://" + cfg0.bridgeHost : "http://" + DEFAULTS.bridgeHost}:${cfg0.bridgePort || DEFAULTS.bridgePort}/shot?code=${p.code}&seq=${seq}` });
    };
    d.title = p.url;
    el.appendChild(d);
  });
}
function escapeHtml(s) { return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }

// ── 采集指令（按上方模式执行，与壳 v0.3 一致）──
async function captureNow() {
  const cfg = await loadCfg();
  if (cfg.mode === "all") {
    toast("正在遍历全部标签…");
    const r = await sw({ type: "capture", all: true });
    if (r.code === 0) toast(`完成：已加载 ${r.data.added} 个新页面`);
    else toast(`失败：${r.error || "未知"}`, true);
  } else {
    const r = await sw({ type: "capture", force: true });
    if (r.code === 0 && r.data && r.data.ok) toast(`已记录 ${r.data.code} · ${hostOf(r.data.url)}`);
    else toast(`采集失败：${(r.data && r.data.error) || r.error || "未知"}`, true);
  }
  refreshPages();
}

// ── 独立截图采集（按钮）──
async function captureShotNow() {
  const r = await sw({ type: "captureShot" });
  if (r.code === 0 && r.data) toast(`截图已加入 ${r.data.code}（第 ${r.data.seq} 张）`);
  else toast(`截图失败：${r.error || "未知"}`, true);
  refreshPages();
}

// ── 手动清空 ──
async function clearOne(code) {
  const j = await sw({ type: "clearOne", code });
  if (j.code === 0) toast(`已删除 ${code}，编号已重排`);
  else toast(`删除失败：${j.error || "未知"}`, true);
  refreshPages();
}

async function clearAll() {
  const j = await sw({ type: "clearAll" });
  if (j.code === 0) toast("上下文已清空，编号将从 P1 重新开始");
  else toast(`清空失败：${j.error || "未知"}`, true);
  refreshPages();
}

// ── 本地 Desktop 模式：插件自建纯问答界面 ──
// 通道：POST /ask 入队 → Desktop 侧栏转发器取题 → ctx.conversation.send →
//       订阅会话快照取 assistant 回复 → POST /ask/reply → 这里 GET /ask/poll 取回显示。
// 全部桥请求走 bridge()（SW 代发），天然跟随当前选中的本地/服务器桥地址。
const QA = { since: 0, pending: new Map(), metaTimer: null, pollTimer: null, cmdTimer: null, cmdSince: 0, cmds: new Map(), started: false, autoNewDone: false, attachMode: "current" };

function qaScrollBottom() {
  const m = $("qaMsgs");
  if (m) m.scrollTop = m.scrollHeight;
}
function qaAddMsg(role, text, cls) {
  const m = $("qaMsgs");
  if (!m) return null;
  const empty = m.querySelector(".qaEmpty");
  if (empty) empty.remove();
  const wrap = document.createElement("div"); wrap.className = "qaMsg";
  const bubble = document.createElement("div");
  bubble.className = role + (cls ? " " + cls : "");
  bubble.textContent = text;
  wrap.appendChild(bubble); m.appendChild(wrap); qaScrollBottom();
  return bubble;
}
function fillSelect(sel, items, cur, placeholder) {
  if (!sel) return;
  const keep = cur || sel.value || "";
  sel.innerHTML = "";
  const ph = document.createElement("option"); ph.value = ""; ph.textContent = placeholder || "（无）";
  sel.appendChild(ph);
  (items || []).forEach((it) => {
    const o = document.createElement("option"); o.value = it.id; o.textContent = it.title || it.id;
    sel.appendChild(o);
  });
  if (keep) sel.value = keep;
}
async function qaRefreshMeta() {
  const j = await bridge("/meta", "GET");
  const m = (j && j.data) || {};
  // 转发器在线自检：Desktop 侧 client.js 通过 pushMeta 写 relay:true。
  // 若 meta 端点 404（旧桥包）或 relay 标记缺失，说明 Desktop 转发器未生效——
  // 此时提问只会入队无人应答，必须重装新版 pageqa 桥包并重启 Desktop。
  const relay = $("qaRelayStatus") || $("qaRelay");
  if (relay) {
    const age = m.relayTs ? Math.round((Date.now() - m.relayTs) / 1000) : -1;
    // 判定放松：只要 meta 里有 relay:true（或版本印记/心跳字段），就说明 Desktop 转发器确实装上了并在回写。
    // 之前按 20s 心跳判"未上线"会误报——真机两端时钟/心跳节奏不同，明明能回写错误气泡却显示未上线。
    // 版本印记 relayVer 是转发器在跑的铁证，age 只做展示，不再据此判离线。
    const hasRelay = m.relay === true || !!m.relayVer || (typeof m.relayTs === "number" && m.relayTs > 0);
    if (!j || j.code !== 0) {
      relay.textContent = "● 转发器未上线：桥包版本旧（/meta 404），请重装新版 pageqa 便携包并重启 Desktop";
      relay.style.color = "#c0392b";
    } else if (hasRelay) {
      relay.textContent = "● 转发器在线（Desktop 已就绪，可提问）" + (age >= 0 ? " · 心跳 " + age + "s 前" : "");
      relay.style.color = "#1a7f37";
    } else {
      relay.textContent = "● 转发器未上线：请重装新版 pageqa 便携包并重启 Desktop";
      relay.style.color = "#c0392b";
    }
  }
  // 会话下拉直接显示每个会话的名字（可带工作区/预设/模型），不再用"（当前会话）"占位。
  // 当前会话通过 sel.value=m.current 自然选中并显示其名；新建会话后同样能看到新名字。
  const sessions = (m.sessions || []).map((s) => {
    const bits = [s.title || s.id];
    const detail = [s.workspaceId, s.agentPreset, s.model].filter(Boolean);
    return { id: s.id, title: bits.concat(detail.length ? ["[" + detail.join(" · ") + "]"] : []).join(" ") };
  });
  fillSelect($("qaSessionSel"), sessions, m.current, "选择会话");
  fillSelect($("qaWorkspaceSel"), m.workspaces, "", "工作区");
  fillSelect($("qaPresetSel"), m.presets, "", "预设");
  fillSelect($("qaModelSel"), m.models, "", "模型");
  // 首次打开侧栏时若 Desktop 没有任何会话，自动建一个，让下拉和提问立即可用。
  // 只做一次（autoNewDone），避免与转发器收到提问时的 ensureFace 重复创建。
  if (m.relay === true && !QA.autoNewDone && (!m.sessions || m.sessions.length === 0)) {
    QA.autoNewDone = true;
    qaSendCmd("new-session", {});
  }
}
const CMD_LABEL = { "new-session": "新建会话", "open-session": "切换会话", "set-workspace": "切换工作区", "select-model": "切换模型", "set-preset": "切换预设" };
async function qaSendCmd(op, args) {
  const j = await bridge("/cmd", "POST", { op, args: args || {} });
  if (j && j.code === 0 && j.data && j.data.id) {
    // 记住命令 id，等 /cmd/poll 拿到执行结果再 toast——之前只按"下发成功"就静默，
    // 点新建会话按钮实际失败也看不到任何反馈，用户以为按钮无效。
    QA.cmds.set(j.data.id, { op, args: args || {} });
    setTimeout(qaRefreshMeta, 1200);
  } else {
    toast((CMD_LABEL[op] || op) + "下发失败：" + ((j && j.error) || "未知"), true);
  }
}
async function qaPollCmd() {
  const j = await bridge("/cmd/poll?since=" + QA.cmdSince, "GET");
  if (!j || j.code !== 0 || !j.data) return;
  const d = j.data;
  let any = false;
  (d.cmds || []).forEach((c) => {
    if ((c.doneAt || 0) > QA.cmdSince) QA.cmdSince = c.doneAt;
    if (!QA.cmds.has(c.id)) return; // 只反馈本次会话发出的命令，历史命令静默跳过
    const meta = QA.cmds.get(c.id);
    QA.cmds.delete(c.id);
    any = true;
    const label = (meta && CMD_LABEL[meta.op]) || c.op || "命令";
    const target = (meta && meta.args && (meta.args.id || meta.args.title)) || "";
    if (c.status === "error" || c.error) toast(label + "失败：" + (c.error || "未知"), true);
    else toast(label + "成功" + (target ? "：" + target : ""));
  });
  if (any) qaRefreshMeta();
}
async function qaPollReplies() {
  const j = await bridge("/ask/poll?since=" + QA.since, "GET");
  if (!j || j.code !== 0 || !j.data) return;
  const d = j.data;
  (d.asks || []).forEach((a) => {
    if ((a.doneAt || 0) > QA.since) QA.since = a.doneAt;
    const node = QA.pending.get(a.id);
    if (!node) return;
    QA.pending.delete(a.id);
    if (a.status === "error" || a.error) {
      node.className = "a err"; node.textContent = "错误：" + (a.error || "未知");
    } else {
      node.className = "a"; node.textContent = a.reply || "（空回答）";
    }
  });
}
async function qaSend() {
  const inp = $("qaInput");
  const text = (inp.value || "").trim();
  if (!text) { toast("先输入问题", true); return; }
  inp.value = "";
  qaAddMsg("q", text);
  // 带上本次采集的网页：桥 /context 拿到 P1..Pn，转发器会包装成带来源标记的
  // 【浏览器页面上下文】消息，让本地 DSH 知道这条来自侧栏、并附上了页面。
  let pages = null;
  try { const c = await bridge("/context", "GET"); if (c && c.code === 0 && c.data) pages = c.data.pages || []; } catch (e) {}
  const attachLabel = { current: "当前页", all: "全部页", none: "仅索引" }[QA.attachMode] || "当前页";
  const bubble = qaAddMsg("a", "已转发到 DSH Desktop（" + attachLabel + " · " + (pages ? pages.length : 0) + " 个页面），等待回答…", "pending");
  const j = await bridge("/ask", "POST", { text, source: "chrome-local", pages: pages || [], attach: QA.attachMode });
  if (j && j.code === 0 && j.data && j.data.id) QA.pending.set(j.data.id, bubble);
  else if (bubble) { bubble.className = "a err"; bubble.textContent = "入队失败：" + ((j && j.error) || "未知"); }
}
// 刷新"已采集页面数"，让用户在侧栏直接看到缓存多少页，配合"清空"和附带范围决定是否清。
async function qaRefreshPageCount() {
  const el = $("qaPageCount");
  if (!el) return;
  try {
    const c = await bridge("/context", "GET");
    const n = (c && c.code === 0 && c.data && c.data.pages) ? c.data.pages.length : 0;
    el.textContent = "页面 " + n;
    el.title = "桥上已缓存 " + n + " 个网页（超过 30 页自动淘汰最旧）";
  } catch (e) { el.textContent = "页面 ?"; }
}
function qaStart() {
  if (QA.started) { qaRefreshMeta(); qaRefreshPageCount(); return; }
  QA.started = true;
  qaRefreshMeta();
  qaRefreshPageCount();
  QA.metaTimer = setInterval(() => { qaRefreshMeta(); qaRefreshPageCount(); }, 5000);
  QA.pollTimer = setInterval(qaPollReplies, 1000);
  QA.cmdTimer = setInterval(qaPollCmd, 1000);
}
// ── 诊断面板：一键拉取桥上完整转发链路日志 ──
function _qaEsc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }
async function qaShowDiag() {
  const box = $("qaDiag");
  if (!box) return;
  if (!box.hidden) { box.hidden = true; return; }   // toggle
  box.hidden = false;
  box.innerHTML = '<span class="dim">拉取诊断日志中…</span>';
  const j = await bridge("/diag", "GET");
  if (!j || j.code !== 0 || !j.data) { box.innerHTML = '<span class="err">拉取失败：' + _qaEsc((j && j.error) || "桥不可达") + "</span>"; return; }
  const d = j.data;
  const b = d.bridge || {};
  const m = d.meta || {};
  const lines = [];
  const age = m.relayTs ? Math.round((d.now - m.relayTs) / 1000) : -1;
  const relayCls = d.relayOnline ? "ok" : "err";
  lines.push('<span class="' + relayCls + '">转发器' + (d.relayOnline ? "在线" : "未上线") + "</span>" +
    '<span class="dim"> · 心跳 ' + (age >= 0 ? age + "s 前" : "无") + " · " + new Date(d.now).toLocaleTimeString() + "</span>");
  lines.push('<span class="dim">桥：local=' + b.local + " port=" + _qaEsc(b.port) +
    " · 队列 待处理=" + b.pending + " 处理中=" + b.processing + " 完成=" + b.done + " 错误=" + b.error + "</span>");
  lines.push('<span class="dim">meta：会话=' + _qaEsc(m.sessions) + " 当前=" + _qaEsc(m.current || "（空）") + "</span>");
  // 能力情报：真机 Desktop 暴露了哪些服务/方法，直接决定模型/预设/建会话走哪条兜底路。
  lines.push('<span class="' + (/202612(08-(apifallback|openexisting|binding|snapshotfix|historyfix|deepextract|strdiff|streampick|stablefinal|semantic)|09-(streampickfix|contextskill|ctxlimit))/.test(m.relayVer || "") ? "ok" : "dim") + '">转发器版本=' + _qaEsc(m.relayVer || "（旧包）") +
    ' · 工作区=' + _qaEsc(m.workspaces) + " 模型=" + _qaEsc(m.models) + " 预设=" + _qaEsc(m.presets) + "</span>");
  if (m.caps) {
    const capLine = (label, key) => {
      const v = m.caps[key];
      return '<span class="dim">' + label + "=[" + _qaEsc(Array.isArray(v) ? v.join(",") : (v == null ? "（空）" : String(v))) + "]</span>";
    };
    lines.push(capLine("ctx 服务", "ctxKeys"));
    lines.push(capLine("api 方法", "apiKeys"));
    lines.push(capLine("sessions 方法", "sessApiKeys"));
    lines.push(capLine("preset 方法", "agentPresetsKeys"));
    lines.push(capLine("ctx.sessions", "sessCtxKeys"));
    lines.push(capLine("modelDir 方法", "modelDirKeys"));
    lines.push(capLine("workspaces", "workspacesKeys"));
  }
  lines.push('<span class="dim">── 链路日志（最近 ' + (d.log || []).length + " 条）──</span>");
  (d.log || []).forEach((e) => {
    const srcCls = e.source === "bridge" ? "ok" : e.source === "desktop" ? "warn" : "dim";
    let det = e.detail;
    if (det && typeof det !== "string") det = JSON.stringify(det);
    const detail = det ? " " + _qaEsc(det) : "";
    const evCls = /FAIL|BLOCK|MISS|ERR/.test(e.event) ? "err" : /SENT|REPLY|ONLINE|DONE|CLAIMED|FINISH/.test(e.event) ? "ok" : "";
    const ts = e.ts || e.t || 0;
    lines.push('<span class="dim">' + (ts ? new Date(ts).toLocaleTimeString() : "--:--:--") + '</span> <span class="' + srcCls + '">[' + _qaEsc(e.source || "?") + "]</span>" +
      ' <span class="' + evCls + '">' + _qaEsc(e.event) + "</span>" + detail);
  });
  box.innerHTML = lines.join("<br>");
}
function qaStop() {
  if (QA.metaTimer) clearInterval(QA.metaTimer);
  if (QA.pollTimer) clearInterval(QA.pollTimer);
  if (QA.cmdTimer) clearInterval(QA.cmdTimer);
  QA.metaTimer = null; QA.pollTimer = null; QA.cmdTimer = null; QA.started = false;
}

// ── DSH 区域 ──
// 本地 DSH Desktop 是 Electron 桌面应用，界面在原生窗口的 webview 里，
// 不对外暴露可供 Chrome 扩展 iframe 加载的 http(s) 页面；加载 127.0.0.1:3084 只会空白。
// 本地模式改为诚实引导，把用户送回真正可用的闭环：Desktop 侧栏「浏览器」面板。
async function updateDsh(cfg) {
  const f = $("dsh");
  const hint = $("dshHint");
  const qa = $("qaPanel");
  // 服务器网页版 DSH（有真实 http(s) 地址且非回环）才用 iframe 加载
  if (!isLocalDshMode(cfg)) {
    if (qa) { qa.hidden = true; qaStop(); }
    f.style.display = ""; // 服务器模式恢复 iframe（本地模式曾把它隐藏）
    const url = dshUrlOf(cfg);
    if (!url) {
      hint.innerHTML = "未配置 DSH 链接（⚙ 设置里填带 token 的链接）<br><button id='dshHintBtn' class='pri' style='margin-top:8px'>打开设置</button>";
      $("dshHintBtn").onclick = () => { $("settings").hidden = false; };
      hint.classList.add("show");
      f.removeAttribute("src");
      return;
    }
    hint.classList.add("show");
    hint.innerHTML = "DSH 加载中…<br><button id='dshHintBtn' class='pri' style='margin-top:8px'>在新标签打开 DSH</button>";
    $("dshHintBtn").onclick = () => chrome.tabs.create({ url });
    f.onload = () => hint.classList.remove("show"); // 加载完成后收起遮罩，露出真正的 DSH 页面
    f.src = url;
    return;
  }
  // 本地 DSH Desktop：显示插件自建的纯问答面板（问题经本地桥转发到桌面会话，回答镜像回来）
  // 关键：iframe 必须 display:none，否则它 flex:1 仍占满上方，把问答面板挤到下面（留白 bug）。
  f.onload = null;
  f.removeAttribute("src");
  f.style.display = "none";
  hint.classList.remove("show");
  if (qa) { qa.hidden = false; qaStart(); }
}

// ── 事件绑定 ──
async function init() {
  const cfg = await loadCfg();

  $("autoChk").checked = !!cfg.autoCapture;
  $("modeSel").value = cfg.mode;
  if (cfg.leftCollapsed) { $("left").classList.add("hidden"); $("resizer").style.display = "none"; $("foldBtn").textContent = "▶"; }
  else { $("left").classList.remove("hidden"); $("resizer").style.display = ""; $("foldBtn").textContent = "◀"; }
  $("left").style.width = cfg.leftWidth + "px";

  $("autoChk").onchange = async (e) => { await saveCfg({ autoCapture: e.target.checked }); toast(e.target.checked ? "自动采集已开启" : "自动采集已关闭"); };
  $("modeSel").onchange = async (e) => { await saveCfg({ mode: e.target.value }); toast(`采集范围：${e.target.value === "current" ? "当前页" : "全部页"}`); };
  $("capBtn").onclick = captureNow;
  $("shotBtn").onclick = captureShotNow;
  cfg0 = cfg;

  $("setBtn").onclick = async () => {
    $("settings").hidden = !$("settings").hidden;
    if (!$("settings").hidden) {
      // 版本号 + 当前目标：自证装的是新版、当前连的是哪个桥
      try { $("verTag").textContent = "v" + chrome.runtime.getManifest().version; } catch (e) {}
      await renderProfiles();
      const activeSel = $("profileSel");
      const activeOpt = activeSel.options[activeSel.selectedIndex];
      $("activeTag").textContent = "当前：" + (activeOpt ? activeOpt.text : cfg.bridgeHost);
      $("clearSel").value = cfg.clearMode || "off";
      $("clearLimit").value = cfg.clearLimit || 50;
      $("clearLimitRow").hidden = $("clearSel").value !== "count";
    }
  };

  $("profileSel").onchange = onProfileChange;
  $("addProfileBtn").onclick = onAddProfile;
  $("delProfileBtn").onclick = onDelProfile;

  // 自动清空方式联动：选「页面上限」时显示数量输入
  $("clearSel").onchange = () => { $("clearLimitRow").hidden = $("clearSel").value !== "count"; };

  $("saveSet").onclick = async () => {
    const host = $("sHost").value.trim() || "127.0.0.1";
    const port = parseInt($("sPort").value, 10) || 7210;
    const dshUrl = $("sDshUrl").value.trim();
    const clearMode = $("clearSel").value;
    const clearLimit = Math.max(5, Math.min(500, parseInt($("clearLimit").value, 10) || 50));
    if (dshUrl && !/^https?:\/\//i.test(dshUrl)) { $("setMsg").textContent = "DSH 链接需以 http(s):// 开头"; $("setMsg").className = "err"; return; }
    const next = await saveCfg({ bridgeHost: host, bridgePort: port, dshUrl, clearMode, clearLimit });
    // 手动编辑的地址写回当前预设，保证下拉名字与实际地址一致
    const pr = await sw({ type: "getProfiles" });
    if (pr && pr.code === 0) {
      const list = (pr.profiles || []).map((p) =>
        p.id === pr.activeId ? { ...p, bridgeHost: host, bridgePort: port, dshUrl } : p
      );
      await sw({ type: "saveProfiles", profiles: list, activeId: pr.activeId });
      await renderProfiles();
    }
    $("setMsg").textContent = "已保存";
    $("setMsg").className = "";
    setTimeout(() => { $("setMsg").textContent = ""; }, 2000);
    updateDsh(next);
    testBridge();
  };

  $("testBtn").onclick = async () => {
    const r = await sw({ type: "testBridge" });
    const d = await sw({ type: "testDsh" });
    const bridgeOk = !!(r.health && r.health.ok);
    const msg = $("setMsg");
    // 每次测试先清掉上次残留的证书下载按钮
    const oldLink = document.getElementById("certInstallLink");
    if (oldLink) oldLink.remove();
    let dshText;
    if (d.local) {
      // 本地桥：桥健康即 DSH Desktop 可用
      dshText = d.ok ? "本地 DSH 已连接（桥）" : (d.error || "本地桥未就绪");
    } else {
      // 303=启动 token 有效并换发 Cookie；200=已有有效 Cookie；401=token 失效需重开启动链接
      dshText = d.ok ? (d.status === 303 ? "token 有效" : "已登录")
        : d.status === 401 ? "token 无效"
        : (d.error || "不可达");
      if (d.certWarning && d.ok) {
        dshText += "（浏览器未信任自签证书，需装证书）";
        if (d.certDownload) {
          const c = await loadCfg();
          const a = document.createElement("a");
          a.id = "certInstallLink";
          a.className = "cert-link";
          a.href = `http://${c.bridgeHost}:${c.bridgePort}${d.certDownload}`;
          a.textContent = "下载服务器实际 TLS 证书";
          msg.insertAdjacentElement("afterend", a);
        }
      }
    }
    msg.className = bridgeOk && d.ok ? "" : "err";
    msg.textContent = `桥：${bridgeOk ? "OK" : "失败"} · DSH：${dshText}`;
  };

  $("openDshBtn").onclick = async () => {
    const c = await loadCfg();
    if (isLocalDshMode(c)) {
      toast("本地 DSH 是桌面应用，请在 DSH 桌面侧栏的「浏览器」面板里提问", true);
      return;
    }
    chrome.tabs.create({ url: dshUrlOf(c) || `https://${c.bridgeHost}:3083/` });
  };
  $("refresh").onclick = refreshPages;
  $("clearAllBtn").onclick = async () => {
    if (confirm("确定清空全部页面上下文？编号将重新从 P1 开始，DSH 对话里已引用旧编号的内容不再对应。")) clearAll();
  };

  // ── 本地问答面板事件 ──
  $("qaSend").onclick = qaSend;
  $("qaDiagBtn").onclick = qaShowDiag;
  const attachSel = $("qaAttachSel");
  if (attachSel) {
    attachSel.value = QA.attachMode;
    attachSel.onchange = (e) => { QA.attachMode = e.target.value || "current"; toast("附带范围已设为：" + ({ current: "当前页正文", all: "全部页正文", none: "仅索引" }[QA.attachMode] || QA.attachMode)); };
  }
  const clearCtxBtn = $("qaClearCtxBtn");
  if (clearCtxBtn) clearCtxBtn.onclick = async () => {
    if (!confirm("清空已采集的网页上下文？桥上的 P1..Pn 全部删除，下次提问不再附带这些页面。")) return;
    const j = await bridge("/context", "DELETE");
    if (j && j.code === 0) { toast("已清空页面上下文"); qaRefreshPageCount(); }
    else toast("清空失败：" + ((j && j.error) || "未知"), true);
  };
  $("qaInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); qaSend(); }
  });
  $("qaNewBtn").onclick = () => qaSendCmd("new-session", {});
  $("qaSessionSel").onchange = (e) => { if (e.target.value) qaSendCmd("open-session", { id: e.target.value }); };
  $("qaWorkspaceSel").onchange = (e) => { if (e.target.value) qaSendCmd("set-workspace", { id: e.target.value }); };
  $("qaPresetSel").onchange = (e) => { if (e.target.value) qaSendCmd("set-preset", { id: e.target.value }); };
  $("qaModelSel").onchange = (e) => { if (e.target.value) qaSendCmd("select-model", { id: e.target.value }); };

  // 全屏打开网页版 DSH（仅服务器模式）；本地 DSH Desktop 无网页可开，改为引导
  $("fullBtn").onclick = async () => {
    const c = await loadCfg();
    if (isLocalDshMode(c)) {
      toast("本地 DSH 是桌面应用，请在 DSH 桌面侧栏的「浏览器」面板里提问", true);
      return;
    }
    const url = dshUrlOf(c) || `https://${c.bridgeHost}:3083/`;
    chrome.tabs.create({ url });
    const r = await sw({ type: "closePanel" });
    if (!r || !r.ok) {
      // 极老版本无 close API：保底——清空 iframe + 提示可恢复
      const hint = $("dshHint");
      hint.innerHTML = "已在新标签打开网页版 DSH，侧边栏会话已暂停。<br><button id='dshHintBtn' class='pri' style='margin-top:8px'>恢复侧栏会话</button>";
      $("dshHintBtn").onclick = () => {
        hint.classList.remove("show");
        $("dsh").src = url;
      };
      hint.classList.add("show");
      $("dsh").removeAttribute("src");
    }
  };

  // 折叠/展开左栏
  $("foldBtn").onclick = async () => {
    const collapsed = !$("left").classList.contains("hidden");
    $("left").classList.toggle("hidden", collapsed);
    $("resizer").style.display = collapsed ? "none" : "";
    $("foldBtn").textContent = collapsed ? "▶" : "◀";
    await saveCfg({ leftCollapsed: collapsed });
  };

  // DSH 加载完成：隐藏提示，并向 iframe 推送当前活动标签 URL（确保 iframe 就绪后再广播）
  $("dsh").addEventListener("load", () => {
    setTimeout(() => $("dshHint").classList.remove("show"), 600);
    chrome.tabs.query({ active: true, currentWindow: true }).then((tabs) => {
      if (tabs && tabs[0]) pushActiveUrl(tabs[0].url || "");
    }).catch(() => {});
  });

  // ── resizer：横向拉伸左栏（150~420px）──
  const resizer = $("resizer"), left = $("left");
  resizer.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    resizer.setPointerCapture(e.pointerId);
    resizer.classList.add("drag");
    const startX = e.clientX, startW = left.getBoundingClientRect().width;
    const onMove = (ev) => {
      let w = startW + (ev.clientX - startX);
      w = Math.max(150, Math.min(420, w));
      left.style.width = w + "px";
    };
    const onUp = (ev) => {
      resizer.classList.remove("drag");
      resizer.removeEventListener("pointermove", onMove);
      resizer.removeEventListener("pointerup", onUp);
      const w = left.getBoundingClientRect().width;
      chrome.storage.local.set({ leftWidth: Math.round(w) });
    };
    resizer.addEventListener("pointermove", onMove);
    resizer.addEventListener("pointerup", onUp);
  });

  // SW 自动采集事件 → 刷新列表
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.lastEvent) {
      refreshPages();
    }
  });

  // 当前上下文自动识别：轮询桥（5s），即使左栏收起也能在顶部看到
  setInterval(refreshPages, 5000);

  updateDsh(cfg);
  testBridge();
  refreshPages();
  updateCurrent();
  chrome.tabs.onUpdated.addListener(updateCurrent);
  chrome.tabs.onActivated.addListener(updateCurrent);
}

init();
