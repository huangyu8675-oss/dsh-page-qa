window.__ModuleLoader__.load({
  id: "dsh-page-qa-i18n",
  factory: () => {
    "use strict";

    var STORAGE_KEY = "dsh_ui_lang";
    var LOCALE_CHANGE = "dsh-page-qa:locale-change";

    var DICT = {
      zh: {
        "settings.language": "界面语言",
        "settings.language.auto": "跟随宿主",
        "settings.language.zh": "简体中文",
        "settings.language.en": "English",
        "settings.language.hint": "切换立即生效，并同步 DSH 宿主语言；扩展侧边栏与网页设置页使用同一偏好。",
        "tab.label": "浏览器",
        "tab.title": "浏览器",
        "tab.desc": "侧栏浏览器 · 收藏夹 · 页面自动记录为上下文（被拒内嵌的站点用 ↗ 在系统浏览器打开）",
        "noUrl": "(无 URL)",
        "noTitle": "(无标题)",
        "none": "(无)",
        "bridgeUnreachable": "桥不可达（已尝试全部候选）",
        "iframe": "(iframe)",
        "captured": "已记录 {code} · {host}{truncated}",
        "truncatedSuffix": "（已截断）",
        "captureFailed": "采集失败：{error}",
        "enterUrl": "请先输入网址",
        "openedSystem": "已在系统浏览器新标签页打开（可正常渲染被拒绝内嵌的站点，如百度）",
        "popupBlocked": "弹窗被拦截，请允许本页弹出窗口后重试",
        "openFailed": "打开失败：{error}",
        "needOpenFirst": "请先打开一个页面再收藏",
        "bookmarkExists": "该网址已在收藏夹",
        "bookmarkAdded": "已加入收藏夹",
        "bookmarkFailed": "收藏失败：{error}",
        "bookmarkRemoved": "已移除收藏",
        "bookmarkRemoveFailed": "移除失败：{error}",
        "newSessionDone": "已开启新会话，页码重新从 P1 计",
        "clearFailed": "清空失败：{error}",
        "shotHeader": "截图引用（可让模型按 URL 读取图像 / OCR）：",
        "shotItem": "截图#{seq}",
        "ctxHead": "【浏览器页面上下文】\n会话 {session}，本次已浏览 {count} 个页面（编号 P1..P{count}，按打开顺序，可引用编号提问）：",
        "ctxCurrent": "当前页 [{code}] 正文（{tokens} tokens{truncated}{url}）：",
        "ctxPage": "正文（{tokens} tokens{truncated}）：",
        "ctxNoBody": "（未附带页面正文，可让模型按上述编号引用）",
        "ctxQuestion": "【问题】",
        "truncatedInline": "·已截断",
        "enterQuestion": "请输入问题",
        "convUnavailable": "conversation 服务不可用",
        "sentTip": "已发送到主会话，回答将出现在对话区",
        "sendFailed": "发送失败：{error}（可手动把问题粘贴到主输入框重试）",
        "currentTag": "当前",
        "rereadTitle": "重新解读（内容缺失时重读）",
        "reread": "重读",
        "pagesLabel": "本次会话页面（{count}）· 工作记忆可引用",
        "newSessionBtn": "新会话",
        "newSessionTitle": "清空并开启新会话（页码重置 P1）",
        "emptyPages": "还没有浏览记录，打开网页后会自动记录",
        "askLabel": "提问（发送到主会话，回答结合页面+记忆+知识库）",
        "attach": "附带",
        "attachCurrent": "当前页",
        "attachAll": "全部页面",
        "attachNone": "仅编号索引",
        "askPlaceholder": "针对当前页面提问，可引用 P1/P2 编号；Ctrl/⌘+Enter 发送…",
        "collapse": "收起",
        "sending": "发送中…",
        "send": "发送",
        "askHint": "已记录 {count} 个页面，点此提问",
        "askEmptyHint": "打开网页即可自动记录上下文，点此提问",
        "askCta": "提问 ›",
        "urlPlaceholder": "输入网址回车打开（无需记网址）",
        "go": "转到",
        "openSystemTitle": "在系统浏览器新标签页打开（可正常渲染被拒绝内嵌的站点）",
        "bookmarkTitle": "收藏当前页",
        "pagesTitle": "页面记录（P1..Pn）",
        "bridgeOffline": "桥离线"
      },
      en: {
        "settings.language": "Interface language",
        "settings.language.auto": "Follow DSH",
        "settings.language.zh": "简体中文",
        "settings.language.en": "English",
        "settings.language.hint": "Applies immediately and syncs the DSH host language; the extension side panel and web settings share the same preference.",
        "tab.label": "Browser",
        "tab.title": "Browser",
        "tab.desc": "Sidebar browser · Bookmarks · Pages are captured as context (sites blocking embedding can be opened with ↗ in your system browser)",
        "noUrl": "(no URL)",
        "noTitle": "(untitled)",
        "none": "(none)",
        "bridgeUnreachable": "Bridge unreachable (all candidates tried)",
        "iframe": "(iframe)",
        "captured": "Captured {code} · {host}{truncated}",
        "truncatedSuffix": " (truncated)",
        "captureFailed": "Capture failed: {error}",
        "enterUrl": "Enter a URL first",
        "openedSystem": "Opened in a new system browser tab (renders sites that block embedding, e.g. Baidu)",
        "popupBlocked": "Popup blocked. Allow popups for this page and retry",
        "openFailed": "Open failed: {error}",
        "needOpenFirst": "Open a page before bookmarking it",
        "bookmarkExists": "This URL is already bookmarked",
        "bookmarkAdded": "Added to bookmarks",
        "bookmarkFailed": "Bookmark failed: {error}",
        "bookmarkRemoved": "Bookmark removed",
        "bookmarkRemoveFailed": "Remove failed: {error}",
        "newSessionDone": "New session started; page numbering resets to P1",
        "clearFailed": "Clear failed: {error}",
        "shotHeader": "Screenshot references (the model can read the image / OCR by URL):",
        "shotItem": "screenshot #{seq}",
        "ctxHead": "[Browser page context]\nSession {session}, {count} page(s) visited (numbered P1..P{count} in opening order; cite a number in your question):",
        "ctxCurrent": "Current page [{code}] body ({tokens} tokens{truncated}{url}):",
        "ctxPage": "Body ({tokens} tokens{truncated}):",
        "ctxNoBody": "(No page body attached; the model can cite the numbers above)",
        "ctxQuestion": "[Question]",
        "truncatedInline": " · truncated",
        "enterQuestion": "Enter your question",
        "convUnavailable": "conversation service unavailable",
        "sentTip": "Sent to the main conversation; the answer will appear there",
        "sendFailed": "Send failed: {error} (paste the question into the main input to retry)",
        "currentTag": "Current",
        "rereadTitle": "Re-read page (use when content is missing)",
        "reread": "Re-read",
        "pagesLabel": "Session pages ({count}) · citable in working memory",
        "newSessionBtn": "New session",
        "newSessionTitle": "Clear and start a new session (reset numbering to P1)",
        "emptyPages": "No browsing history yet; pages are captured automatically",
        "askLabel": "Ask (sent to main conversation with pages + memory + knowledge base)",
        "attach": "Attach",
        "attachCurrent": "Current page",
        "attachAll": "All pages",
        "attachNone": "Index only",
        "askPlaceholder": "Ask about the current page, cite P1/P2 numbers; Ctrl/⌘+Enter to send…",
        "collapse": "Collapse",
        "sending": "Sending…",
        "send": "Send",
        "askHint": "{count} page(s) captured, click to ask",
        "askEmptyHint": "Open a page to capture context automatically, click to ask",
        "askCta": "Ask ›",
        "urlPlaceholder": "Enter a URL and press Enter to open",
        "go": "Go",
        "openSystemTitle": "Open in a new system browser tab (renders sites that block embedding)",
        "bookmarkTitle": "Bookmark current page",
        "pagesTitle": "Page history (P1..Pn)",
        "bridgeOffline": "Bridge offline"
      }
    };

    function browserLang() {
      try {
        var langs = (typeof navigator !== "undefined" && (navigator.languages || [navigator.language])) || [];
        var first = (Array.isArray(langs) ? langs[0] : langs) || "";
        return /^en/i.test(first) ? "en" : "zh";
      } catch (e) { return "zh"; }
    }

    function getPreference() {
      try {
        var v = localStorage.getItem(STORAGE_KEY);
        if (v === "zh" || v === "en" || v === "auto") return v;
      } catch (e) {}
      return "auto";
    }

    function setPreference(value, source) {
      var pref = value === "zh" || value === "en" ? value : "auto";
      try { localStorage.setItem(STORAGE_KEY, pref); } catch (e) {}
      try {
        window.dispatchEvent(new StorageEvent("storage", {
          key: STORAGE_KEY,
          newValue: pref,
          url: typeof location !== "undefined" ? location.href : ""
        }));
      } catch (e) {}
      try {
        window.dispatchEvent(new CustomEvent(LOCALE_CHANGE, { detail: { preference: pref, source: source || "" } }));
      } catch (e) {}
      return resolveLocale();
    }

    function resolveLocale(pref) {
      var p = pref || getPreference();
      return p === "auto" ? browserLang() : p;
    }

    function t(key, vars) {
      var lang = resolveLocale();
      var text = (DICT[lang] && DICT[lang][key]) || DICT.zh[key] || key;
      if (!vars) return text;
      return String(text).replace(/\{(\w+)\}/g, function (_, name) {
        return vars[name] == null ? "" : String(vars[name]);
      });
    }

    function subscribe(fn) {
      function handler(e) {
        if (!e || e.key === STORAGE_KEY || e.key === null) fn(getPreference());
      }
      window.addEventListener("storage", handler);
      window.addEventListener(LOCALE_CHANGE, function (e) { fn(getPreference()); });
      return function () { window.removeEventListener("storage", handler); };
    }

    return {
      STORAGE_KEY: STORAGE_KEY,
      getPreference: getPreference,
      setPreference: setPreference,
      resolveLocale: resolveLocale,
      t: t,
      subscribe: subscribe
    };
  }
});
