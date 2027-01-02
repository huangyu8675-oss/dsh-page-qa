window.__ModuleLoader__.load({
  id: "dsh-page-qa",
  factory: (require) => {
    "use strict";
    var module = { exports: {} };
    var exports = module.exports;

    var jsx = require("react/jsx-runtime").jsx;
    var jsxs = require("react/jsx-runtime").jsxs;
    var useState = require("react").useState;
    var useEffect = require("react").useEffect;
    var useRef = require("react").useRef;
    var i18n = require("dsh-page-qa-i18n");
    var t = i18n.t;

    // 桥端口 7210（避开 wps :7200 / KG :8090 / 看板 :8091 / VNC :6080）
    // 桥地址候选：直连 http://host:7210 优先（壳 webview 已 allowRunningInsecureContent，
    // 混合内容可放行）；HTTPS 网页环境（普通浏览器打开 3083）直连会被混合内容拦截，
    // 自动 fallback 到同源 /page-qa/（nginx 反代到 7210）。
    function bridgeCandidates() {
      var direct = "http://" + location.hostname + ":7210";
      var same = location.origin + "/page-qa";
      return location.protocol === "https:" ? [direct, same] : [direct];
    }
    var _cand = bridgeCandidates();
    var SHORT_URL_LEN = 42;

    /* ---------- 工具 ---------- */

    function hostOf(u) {
      try { return new URL(u).hostname; } catch (e) { return u || ""; }
    }

    function shortUrl(u) {
      if (!u) return t("noUrl");
      return u.length > SHORT_URL_LEN ? u.slice(0, SHORT_URL_LEN) + "…" : u;
    }

    function fmtTime(ts) {
      if (!ts) return "";
      try {
        var d = new Date(ts < 1e12 ? ts * 1000 : ts);
        if (isNaN(d.getTime())) return "";
        var p = function (n) { return String(n).padStart(2, "0"); };
        return p(d.getHours()) + ":" + p(d.getMinutes());
      } catch (e) { return ""; }
    }

    // 浏览器 / 地球图标
    function BrowserGlyph(props) {
      var size = props.size || 14;
      return jsx("svg", {
        width: size, height: size, viewBox: "0 0 16 16", fill: "none",
        "aria-hidden": true, style: { display: "block" },
        children: [
          jsx("circle", { cx: "8", cy: "8", r: "6", stroke: "currentColor", strokeWidth: "1.1" }),
          jsx("path", { d: "M2 8h12M8 2c2 1.6 2 10.4 0 12M8 2C6 3.6 6 12.4 8 14", stroke: "currentColor", strokeWidth: "1" }),
          jsx("circle", { cx: "8", cy: "8", r: "2.2", stroke: "currentColor", strokeWidth: "1" })
        ]
      });
    }

    /* ---------- 样式：全部使用 DSW 设计令牌，自动跟随主界面深浅色 ---------- */

    var S = {
      wrap: { height: "100%", boxSizing: "border-box", display: "flex", flexDirection: "column", background: "var(--dsw-alias-bg-base)", color: "var(--dsw-alias-label-primary)", fontSize: "13px" },
      addrRow: { display: "flex", gap: 6, padding: "8px 10px 6px", alignItems: "center", borderBottom: "0.5px solid var(--dsw-alias-border-l3)" },
      input: { fontSize: "12.5px", padding: "6px 10px", borderRadius: "var(--dsw-radius-sm)", border: "0.5px solid var(--dsw-alias-border-l2)", background: "var(--dsw-alias-bg-layer-1)", color: "var(--dsw-alias-label-primary)", width: "100%", boxSizing: "border-box", outline: "none" },
      btn: { fontSize: "12px", padding: "6px 11px", borderRadius: "var(--dsw-radius-sm)", border: "0.5px solid var(--dsw-alias-border-l2)", background: "var(--dsw-alias-bg-layer-2)", color: "var(--dsw-alias-label-secondary)", cursor: "pointer", whiteSpace: "nowrap" },
      btnPrimary: { fontSize: "12px", padding: "6px 13px", borderRadius: "var(--dsw-radius-sm)", border: "0.5px solid var(--dsw-alias-state-business-primary)", background: "var(--dsw-alias-state-business-primary)", color: "#fff", cursor: "pointer" },
      btnGhost: { fontSize: "12px", padding: "5px 9px", borderRadius: "var(--dsw-radius-sm)", border: "0.5px solid var(--dsw-alias-border-l2)", background: "var(--dsw-alias-bg-layer-2)", color: "var(--dsw-alias-label-tertiary)", cursor: "pointer", whiteSpace: "nowrap" },
      btnStar: { fontSize: "14px", padding: "5px 9px", borderRadius: "var(--dsw-radius-sm)", border: "0.5px solid var(--dsw-alias-border-l2)", background: "var(--dsw-alias-bg-layer-2)", color: "var(--dsw-alias-label-secondary)", cursor: "pointer", whiteSpace: "nowrap" },
      btnDanger: { fontSize: "11.5px", padding: "3px 8px", borderRadius: "var(--dsw-radius-sm)", border: "0.5px solid var(--dsw-alias-state-error-primary)", background: "color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent)", color: "var(--dsw-alias-state-error-primary)", cursor: "pointer" },
      iconBtn: { fontSize: "13px", padding: "6px 8px", borderRadius: "var(--dsw-radius-sm)", border: "0.5px solid var(--dsw-alias-border-l2)", background: "var(--dsw-alias-bg-layer-2)", color: "var(--dsw-alias-label-secondary)", cursor: "pointer", whiteSpace: "nowrap" },
      frame: { flex: "1 1 auto", minHeight: 0, width: "100%", border: "0", background: "var(--dsw-alias-bg-base)", display: "block" },
      bmStrip: { display: "flex", gap: 6, flexWrap: "wrap", padding: "5px 10px", borderBottom: "0.5px solid var(--dsw-alias-border-l3)", background: "var(--dsw-alias-bg-layer-1)" },
      bmChip: { fontSize: "11.5px", padding: "3px 9px", borderRadius: 999, background: "var(--dsw-alias-bg-layer-2)", border: "0.5px solid var(--dsw-alias-border-l2)", color: "var(--dsw-alias-label-secondary)", cursor: "pointer", maxWidth: 180, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
      pagesPane: { borderBottom: "0.5px solid var(--dsw-alias-border-l3)", background: "var(--dsw-alias-bg-layer-1)", padding: "6px 10px", maxHeight: 200, overflowY: "auto" },
      pageRow: { display: "flex", alignItems: "center", gap: 6, padding: "4px 2px", borderBottom: "0.5px solid var(--dsw-alias-border-l3)", fontSize: "11.5px" },
      codeTag: { fontWeight: "700", color: "var(--dsw-alias-label-primary)", minWidth: 22 },
      pageTitle: { flex: "1 1 auto", color: "var(--dsw-alias-label-secondary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
      pageUrl: { fontSize: "10px", color: "var(--dsw-alias-label-quaternary)" },
      curTag: { fontSize: "10px", color: "var(--dsw-alias-state-business-primary)", border: "0.5px solid color-mix(in srgb, var(--dsw-alias-state-business-primary) 30%, transparent)", borderRadius: 6, padding: "0 5px" },
      askBar: { display: "flex", alignItems: "center", gap: 8, padding: "7px 10px", borderTop: "0.5px solid var(--dsw-alias-border-l3)", background: "var(--dsw-alias-bg-layer-1)", cursor: "pointer" },
      askPane: { padding: "10px 10px 12px", borderTop: "0.5px solid var(--dsw-alias-border-l3)", background: "var(--dsw-alias-bg-layer-1)", display: "flex", flexDirection: "column", gap: 8 },
      textarea: { fontSize: "12.5px", padding: "8px 9px", borderRadius: "var(--dsw-radius-sm)", border: "0.5px solid var(--dsw-alias-border-l2)", background: "var(--dsw-alias-bg-base)", color: "var(--dsw-alias-label-primary)", width: "100%", boxSizing: "border-box", outline: "none", resize: "vertical", minHeight: 60 },
      label: { fontSize: "11.5px", color: "var(--dsw-alias-label-tertiary)" },
      select: { fontSize: "11.5px", padding: "4px 6px", borderRadius: "var(--dsw-radius-sm)", border: "0.5px solid var(--dsw-alias-border-l2)", background: "var(--dsw-alias-bg-base)", color: "var(--dsw-alias-label-primary)" },
      empty: { textAlign: "center", color: "var(--dsw-alias-label-quaternary)", fontSize: "12px", padding: "12px 8px" },
      err: { color: "var(--dsw-alias-state-error-primary)", fontSize: "11.5px", wordBreak: "break-all", padding: "0 10px 6px" },
      tip: { color: "var(--dsw-alias-state-business-primary)", fontSize: "11.5px", padding: "0 10px 6px" },
      hint: { fontSize: "11.5px", color: "var(--dsw-alias-label-secondary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: "1 1 auto" }
    };

    /* ---------- 主面板组件 ---------- */

    function makeBody(panel, ctx) {
      function BrowserTab() {
        var _pref = useState(i18n.getPreference()), localePref = _pref[0], setLocalePref = _pref[1];
        useEffect(function () {
          return i18n.subscribe(function (pref) { setLocalePref(pref); });
        }, []);
        var _a = useState(""), urlInput = _a[0], setUrlInput = _a[1];
        var _b = useState(""), currentUrl = _b[0], setCurrentUrl = _b[1];
        var _c = useState([]), bookmarks = _c[0], setBookmarks = _c[1];
        var _d = useState([]), pages = _d[0], setPages = _d[1];
        var _e = useState(""), session = _e[0], setSession = _e[1];
        var _f = useState(""), current = _f[0], setCurrent = _f[1];
        var _g = useState(""), question = _g[0], setQuestion = _g[1];
        var _h = useState(false), busy = _h[0], setBusy = _h[1];
        var _i = useState(""), err = _i[0], setErr = _i[1];
        var _j = useState(""), tip = _j[0], setTip = _j[1];
        var _k = useState(false), showPages = _k[0], setShowPages = _k[1];
        var _l = useState(false), showAsk = _l[0], setShowAsk = _l[1];
        var _m = useState("current"), attachMode = _m[0], setAttachMode = _m[1];
        var _n = useState(""), lastAuto = _n[0], setLastAuto = _n[1];
        var _o = useState(true), bridgeOnline = _o[0], setBridgeOnline = _o[1];
        // 扩展侧边栏推送的「Chrome 当前活动标签 URL」：使「当前页」模式以发消息那一刻的活动标签为准，
        // 而非桥里「最后采进的页」，避免切走标签页后提问带错页（截图/文字均按各自产生页绑定，不会冲突）。
        var _p = useState(""), activeUrl = _p[0], setActiveUrl = _p[1];
        var ref_iframe = useRef(null);

        function api(path, opts) {
          // 候选地址逐个尝试：直连 http://host:7210 失败（如混合内容拦截）时
          // fallback 到同源 /page-qa/（nginx 反代）。缓存可用项减少重复探测。
          var tryAt = function (i) {
            if (i >= _cand.length) return Promise.reject(new Error(t("bridgeUnreachable")));
            return fetch(_cand[i] + path, opts).then(function (r) { return r.json(); }).catch(function (e) { return tryAt(i + 1); });
          };
          return tryAt(0);
        }

        // 读取当前会话全部页面（P1..Pn，按打开顺序）
        function refreshCtx() {
          return api("/context").then(function (j) {
            if (j.code === 0 && j.data) {
              setBridgeOnline(true);
              setPages(j.data.pages || []);
              setSession(j.data.session || "");
              setCurrent(j.data.current || "");
            } else {
              setBridgeOnline(false);
            }
            return j;
          }).catch(function () { setBridgeOnline(false); });
        }

        function loadBookmarks() {
          return api("/bookmarks").then(function (j) {
            if (j.code === 0) setBookmarks(j.data || []);
          }).catch(function () {});
        }

        useEffect(function () {
          refreshCtx();
          loadBookmarks();
          var t = setInterval(function () { refreshCtx(); }, 20000);
          // 扩展侧边栏推送「当前活动标签 URL」：使「当前页」模式对齐发消息那一刻的活动页
          function onPanelMessage(e) {
            try {
              var d = e.data;
              if (d && d.__pageqaActiveUrl !== undefined) {
                var u = typeof d.__pageqaActiveUrl === "string" ? d.__pageqaActiveUrl : "";
                setActiveUrl(u);
              }
            } catch (_) {}
          }
          if (typeof window !== "undefined" && window.addEventListener) {
            window.addEventListener("message", onPanelMessage);
          }
          return function () {
            clearInterval(t);
            if (typeof window !== "undefined" && window.removeEventListener) {
              window.removeEventListener("message", onPanelMessage);
            }
          };
        }, []);

        function go(raw) {
          var u = (raw || "").trim();
          if (!u) return;
          if (!/^https?:\/\//i.test(u)) u = "https://" + u;
          setCurrentUrl(u);
          setErr(""); setTip("");
        }

        function readFrameDom() {
          try {
            var f = ref_iframe.current;
            if (!f || !f.contentDocument || !f.contentDocument.body) return null;
            var text = f.contentDocument.body.innerText || f.contentDocument.body.textContent || "";
            if (text.trim().length < 10) return null;
            return { title: f.contentDocument.title || "", text: text.trim(), url: f.src || currentUrl };
          } catch (e) { return null; }
        }

        // 采集一页：同源读 DOM，跨域走服务端 /fetch-url；自动去重（同 URL 不新增编号）
        function capture(url, force) {
          url = url || currentUrl;
          if (!url || url === "about:blank") return;
          var dom = force ? null : readFrameDom();
          var req;
          if (dom) {
            req = api("/snapshot", {
              method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ source: "iframe", url: dom.url || url, title: dom.title || t("iframe"), text: dom.text })
            });
          } else {
            req = api("/fetch-url", {
              method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ url: url })
            });
          }
          req.then(function (j) {
            if (j.code === 0) {
              var code = j.data && j.data.code ? j.data.code : "";
              setLastAuto(t("captured", {
                code: code, host: hostOf(url),
                truncated: j.data && j.data.truncated ? t("truncatedSuffix") : ""
              }));
              return refreshCtx();
            }
            setLastAuto(t("captureFailed", { error: j.error || "" }));
          }).catch(function (e) { setLastAuto(t("captureFailed", { error: (e && e.message) || e })); });
        }

        // iframe 加载完成即自动采集（无需手动点击）
        function onFrameLoad() {
          if (!currentUrl || currentUrl === "about:blank") return;
          capture(currentUrl, false);
        }

        // 在系统真实浏览器打开（新标签页，原生渲染，可正常显示拒绝被内嵌的站点如百度）
        // 说明：DSH 网页端侧栏的 iframe 与内置浏览器 Web 模式都是 iframe，受 X-Frame-Options / frame-ancestors 限制，
        // 无法渲染反嵌套站点；window.open 走操作系统真实浏览器，不受此限。
        function openBuiltIn() {
          if (!currentUrl || currentUrl === "about:blank") { setErr(t("enterUrl")); return; }
          try {
            var w = window.open(currentUrl, "_blank");
            if (w) setTip(t("openedSystem"));
            else setErr(t("popupBlocked"));
          } catch (e) { setErr(t("openFailed", { error: (e && e.message) || e })); }
        }

        function addBookmark() {
          if (!currentUrl) { setErr(t("needOpenFirst")); return; }
          var title = "";
          try { var d = ref_iframe.current && ref_iframe.current.contentDocument; if (d) title = d.title || ""; } catch (e) {}
          api("/bookmarks", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ url: currentUrl, title: title || "" })
          }).then(function (j) {
            if (j.code === 0) { setTip(j.data.existed ? t("bookmarkExists") : t("bookmarkAdded")); loadBookmarks(); }
            else setErr(j.error);
          }).catch(function (e) { setErr(t("bookmarkFailed", { error: (e && e.message) || e })); });
        }

        function removeBookmark(url) {
          api("/bookmarks", {
            method: "DELETE", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ url: url })
          }).then(function (j) {
            if (j.code === 0) { setTip(t("bookmarkRemoved")); loadBookmarks(); }
            else setErr(j.error);
          }).catch(function (e) { setErr(t("bookmarkRemoveFailed", { error: (e && e.message) || e })); });
        }

        function clearSession() {
          setBusy(true); setErr("");
          api("/context", { method: "DELETE" }).then(function () {
            setPages([]); setCurrent(""); setSession(""); setLastAuto(t("newSessionDone"));
          }).catch(function (e) { setErr(t("clearFailed", { error: (e && e.message) || e })); })
            .then(function () { setBusy(false); });
        }

        function currentPage() {
          if (activeUrl) {
            // 扩展侧边栏推送的活动标签优先：与「发消息那一刻用户正在看的页」对齐
            for (var i = 0; i < pages.length; i++) if (pages[i].url === activeUrl) return pages[i];
          }
          for (var k = 0; k < pages.length; k++) if (pages[k].code === current) return pages[k];
          return pages.length ? pages[pages.length - 1] : null;
        }

        // 组装消息：统一页码 P1..Pn + 来源（网址/标题）+ 可区分当前页 + 工作记忆可引用
        // 把一页的截图引用拼成多行文本（图片不进消息 base64，仅给引用 URL，
        // 由模型侧按 URL 拉图做视觉/OCR；缺 url 字段时按 code+seq 重建桥地址）。
        function shotLines(p) {
          if (!p || !p.shots || !p.shots.length) return "";
          var br = _cand[0];
          var lines = p.shots.map(function (s) {
            var u = s.url ||
              (br + "/shot?code=" + encodeURIComponent(p.code) + "&seq=" + encodeURIComponent(s.seq));
            return "  " + (s.seq != null ? t("shotItem", { seq: s.seq }) + " " : "") + u +
              (s.bytes ? " (" + s.bytes + " bytes)" : "");
          });
          return "\n" + t("shotHeader") + "\n" + lines.join("\n");
        }

        function buildMessage(q) {
          var head = t("ctxHead", { session: session || t("none"), count: pages.length }) + "\n";
          head += pages.map(function (p) {
            return "  [" + p.code + "] " + (p.title || t("noTitle")) + "  " + (p.url || "");
          }).join("\n");

          var cur = currentPage();
          var body = "";
          if (attachMode === "current" && cur) {
            body = "\n" + t("ctxCurrent", {
              code: cur.code, tokens: cur.tokens,
              truncated: cur.truncated ? t("truncatedInline") : "",
              url: cur.url ? " · " + cur.url : ""
            }) + "\n```\n" + cur.text + "\n```\n" + shotLines(cur);
          } else if (attachMode === "all") {
            body = pages.map(function (p) {
              return "\n[" + p.code + "] " + (p.title || "") + "  " + (p.url || "") +
                "\n" + t("ctxPage", { tokens: p.tokens, truncated: p.truncated ? t("truncatedInline") : "" }) +
                "\n```\n" + p.text + "\n```" + shotLines(p);
            }).join("\n");
          } else {
            body = "\n" + t("ctxNoBody") + "\n" + pages.map(shotLines).filter(Boolean).join("");
          }
          return head + body + "\n" + t("ctxQuestion") + "\n" + q;
        }

        function send() {
          var q = question.trim();
          if (!q) { setErr(t("enterQuestion")); return; }
          setBusy(true); setErr(""); setTip("");
          Promise.resolve()
            .then(function () {
              if (!ctx.conversation) throw new Error(t("convUnavailable"));
              var conv = ctx.conversation;
              var session = conv.scopedSession("send");
              // 重新拉一次 /context 拿最新的截图列表（避免闭包 pages 旧值）
              return api("/context").then(function (j) {
                var freshPages = (j.data && j.data.pages) || [];
                var msg = buildMessageWith(freshPages, q);  // 用最新数据重建消息
                // 收集所有页的截图 shots，按顺序取 blob → File → createDrafts → sendSession
                var shotPromises = freshPages.flatMap(function (p) {
                  return (p.shots || []).map(function (s) {
                    var u = s.url || (_cand[0] + "/shot?code=" + encodeURIComponent(p.code) + "&seq=" + encodeURIComponent(s.seq));
                    return fetch(u).then(function (r) { return r.blob(); }).then(function (blob) {
                      return new File([blob], "shot-" + p.code + "-" + s.seq + ".png", { type: "image/png" });
                    });
                  });
                });
                return Promise.all(shotPromises).then(function (files) {
                  if (!files.length) {
                    // 无截图时回退纯文本发送
                    return ctx.conversation.send(msg);
                  }
                  var ids = conv.createDrafts(undefined, files).map(function (d) { return d.id; });
                  return conv.sendSession(session, msg, ids, "queue");
                });
              });
            })
            .then(function () {
              setQuestion("");
              setTip(t("sentTip"));
              setTimeout(function () { setTip(""); }, 4000);
            })
            .catch(function (e) {
              // 回退：若 scopedSession 或 createDrafts/sendSession/fetch 失败，则改发纯文本 URL
              setErr(t("sendFailed", { error: (e && e.message) || e }));
            })
            .then(function () { setBusy(false); });
        }

        function buildMessageWith(freshPages, q) {
          var pages = freshPages;
          var session = pages.length ? pages[0].session : t("none");  // session 在 pages 里
          var cur = currentPage();
          var head = t("ctxHead", { session: session || t("none"), count: pages.length }) + "\n";
          head += pages.map(function (p) {
            return "  [" + p.code + "] " + (p.title || t("noTitle")) + "  " + (p.url || "");
          }).join("\n");
          var body = "";
          if (attachMode === "current" && cur) {
            body = "\n" + t("ctxCurrent", {
              code: cur.code, tokens: cur.tokens,
              truncated: cur.truncated ? t("truncatedInline") : "",
              url: cur.url ? " · " + cur.url : ""
            }) + "\n```\n" + cur.text + "\n```\n" + shotLines(cur);
          } else if (attachMode === "all") {
            body = pages.map(function (p) {
              return "\n[" + p.code + "] " + (p.title || "") + "  " + (p.url || "") +
                "\n" + t("ctxPage", { tokens: p.tokens, truncated: p.truncated ? t("truncatedInline") : "" }) +
                "\n```\n" + p.text + "\n```\n" +
                shotLines(p);
            }).join("\n");
          } else {
            body = "\n" + t("ctxNoBody") + "\n" +
              pages.map(shotLines).filter(Boolean).join("");
          }
          return head + body + "\n" + t("ctxQuestion") + "\n" + q;
        }

        function onKeyDown(e) {
          if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); send(); }
        }

        /* ---- 渲染 ---- */

        var pagesPane = null;
        if (showPages) {
          var rows = pages.map(function (p, i) {
            return jsxs("div", { key: String(i), style: S.pageRow, children: [
              jsx("span", { style: S.codeTag, children: p.code }),
              jsx("div", { style: { flex: "1 1 auto", minWidth: 0 }, children: [
                jsx("div", { style: S.pageTitle, title: p.url, children: (p.title || t("noTitle")) }),
                jsx("div", { style: S.pageUrl, children: shortUrl(p.url) })
              ]}),
              p.code === current ? jsx("span", { style: S.curTag, children: t("currentTag") }) : null,
              jsx("button", { style: S.btnGhost, title: t("rereadTitle"), onClick: function () { capture(p.url, true); }, children: t("reread") })
            ]});
          });
          pagesPane = jsxs("div", { style: S.pagesPane, children: [
            jsxs("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }, children: [
              jsx("span", { style: S.label, children: t("pagesLabel", { count: pages.length }) }),
              jsx("button", { style: S.btnDanger, onClick: clearSession, title: t("newSessionTitle"), children: t("newSessionBtn") })
            ]}),
            pages.length ? jsx("div", { children: rows }) : jsx("div", { style: S.empty, children: t("emptyPages") })
          ]});
        }

        var bmStrip = bookmarks.length
          ? jsxs("div", { style: S.bmStrip, children: [
              bookmarks.map(function (b, i) {
                return jsx("span", { key: String(i), style: S.bmChip, title: b.url, onClick: function () { go(b.url); }, children: (b.title || b.url) });
              })
            ]})
          : null;

        var askArea = showAsk
          ? jsxs("div", { style: S.askPane, children: [
              jsxs("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center" }, children: [
                jsx("span", { style: S.label, children: t("askLabel") }),
                jsxs("label", { style: { fontSize: "11.5px", color: "var(--dsw-alias-label-tertiary)", display: "inline-flex", alignItems: "center", gap: 6 }, children: [
                  jsx("span", { style: S.label, children: t("attach") }),
                  jsx("select", { style: S.select, value: attachMode, onChange: function (e) { setAttachMode(e.target.value); }, children: [
                    jsx("option", { value: "current", children: t("attachCurrent") }),
                    jsx("option", { value: "all", children: t("attachAll") }),
                    jsx("option", { value: "none", children: t("attachNone") })
                  ]})
                ]})
              ]}),
              jsx("textarea", {
                style: S.textarea,
                placeholder: t("askPlaceholder"),
                value: question,
                onChange: function (e) { setQuestion(e.target.value); },
                onKeyDown: onKeyDown
              }),
              jsxs("div", { style: { display: "flex", justifyContent: "flex-end", gap: 8 }, children: [
                jsx("button", { style: S.btnGhost, onClick: function () { setShowAsk(false); }, children: t("collapse") }),
                jsx("button", { style: S.btnPrimary, onClick: send, disabled: busy, children: busy ? t("sending") : t("send") })
              ]})
            ]})
          : jsxs("div", { style: S.askBar, onClick: function () { setShowAsk(true); }, children: [
              jsx("span", { style: { fontSize: "14px" }, children: "💬" }),
              jsx("span", { style: S.hint, children: (lastAuto || (pages.length ? t("askHint", { count: pages.length }) : t("askEmptyHint"))) }),
              jsx("span", { style: { fontSize: "11.5px", color: "var(--dsw-alias-label-quaternary)" }, children: t("askCta") })
            ]});

        return jsxs("div", { style: S.wrap, children: [
          jsxs("div", { style: S.addrRow, children: [
            jsx("input", {
              style: S.input, placeholder: t("urlPlaceholder"),
              value: urlInput,
              onChange: function (e) { setUrlInput(e.target.value); },
              onKeyDown: function (e) { if (e.key === "Enter") { go(urlInput); } }
            }),
            jsx("button", { style: S.btnPrimary, onClick: function () { go(urlInput); }, children: t("go") }),
            jsx("button", { style: S.iconBtn, onClick: openBuiltIn, title: t("openSystemTitle"), children: "↗" }),
            jsx("button", { style: S.btnStar, onClick: addBookmark, title: t("bookmarkTitle"), children: "★" }),
            jsx("button", { style: S.iconBtn, onClick: function () { setShowPages(!showPages); }, title: t("pagesTitle"), children: "📑" }),
            !bridgeOnline ? jsx("span", { style: { color: "var(--dsw-alias-state-error-primary)", fontSize: "11px" }, children: t("bridgeOffline") }) : null
          ]}),
          bmStrip,
          pagesPane,
          jsx("iframe", {
            ref: ref_iframe,
            src: currentUrl || "about:blank",
            style: S.frame,
            referrerPolicy: "no-referrer",
            onLoad: onFrameLoad
          }),
          askArea,
          err ? jsx("div", { style: S.err, children: err }) : null,
          tip ? jsx("div", { style: S.tip, children: tip }) : null
        ]});
      }
      return BrowserTab;
    }

    // Tab chip title：glyph + 当前语言标签
    function makeTitle(panel) {
      function EmbedTitle() {
        var _p = useState(i18n.getPreference()), pref = _p[0], setPref = _p[1];
        useEffect(function () { return i18n.subscribe(setPref); }, []);
        return jsxs("span", {
          style: { display: "inline-flex", alignItems: "center", gap: 5 },
          children: [jsx(BrowserGlyph, { size: 13 }), t("tab.label")]
        });
      }
      return EmbedTitle;
    }

    // 设置行：语言切换（跟随宿主 / 简体中文 / English），与宿主 locale 双向同步
    function LanguageRow() {
      var useState = require("react").useState;
      var useEffect = require("react").useEffect;
      var Menu = require("@deepseek-ai/dsh-client-ui-primitives/client").Menu;
      var pref = useState(i18n.getPreference())[0];
      var _s = useState(pref), selected = _s[0], setSelected = _s[1];
      var _o = useState(false), open = _o[0], setOpen = _o[1];
      useEffect(function () { return i18n.subscribe(setSelected); }, []);
      var options = [
        { id: "auto", label: t("settings.language.auto") },
        { id: "zh", label: t("settings.language.zh") },
        { id: "en", label: t("settings.language.en") }
      ];
      var chosen = options.filter(function (o) { return o.id === selected; })[0] || options[0];
      return jsxs("div", {
        style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, padding: "16px 0", borderBottom: ".5px solid var(--dsw-alias-border-l2)" },
        children: [
          jsxs("div", { style: { display: "flex", flexDirection: "column", flex: 1, gap: 4, minWidth: 0 }, children: [
            jsx("span", { style: { fontSize: "14px", color: "var(--dsw-alias-label-primary)" }, children: t("settings.language") }),
            jsx("span", { style: { fontSize: "12px", color: "var(--dsw-alias-label-tertiary)" }, children: t("settings.language.hint") })
          ]}),
          jsx(Menu, {
            open: open,
            onClose: function () { setOpen(false); },
            items: options,
            selectedId: chosen.id,
            onSelect: function (id) {
              var locale = i18n.setPreference(id, "settings-row");
              if (ctx.locale && typeof ctx.locale.setLocale === "function" && (locale === "zh" || locale === "en")) {
                ctx.locale.setLocale(locale);
              }
              setOpen(false);
            },
            align: "end",
            portal: true,
            anchor: jsx("button", {
              type: "button",
              style: { borderRadius: "var(--dsw-radius-md)", background: "var(--dsw-alias-bg-module-platform)", height: 36, padding: "0 14px", font: "inherit", fontSize: "14px", color: "var(--dsw-alias-label-primary)", cursor: "pointer", border: "none", display: "inline-flex", alignItems: "center", gap: 12 },
              "aria-haspopup": "menu",
              "aria-expanded": open,
              onClick: function () { setOpen(function (v) { return !v; }); },
              children: chosen.label
            })
          })
        ]
      });
    }

    /* ---------- apply：注册右侧栏 tab 三件套 ---------- */

    // 壳模式（本地桌面壳 URL 带 shell=1）：壳自带真实浏览器面板（Electron webview），
    // 此时不注册 DSH 侧边栏「浏览器」tab，避免两套浏览器重复、省侧边栏空间。
    var isShellMode = typeof location !== "undefined" && /[?&]shell=1/.test(location.search || "");

    function apply(ctx) {
      var panel = {
        kind: "browser",
        typeId: "dsh-page-qa/panel",
        entryId: "dsh-page-qa-entry",
        label: t("tab.label"),
        desc: t("tab.desc"),
        title: t("tab.title"),
        order: 30
      };
      var Glyph = BrowserGlyph;

      if (isShellMode) {
        // 壳模式：不注册侧边栏浏览器 tab（壳内已有 Electron 真实浏览器面板）
        return;
      }

      ctx.effect(
        function () {
          ctx.sidebarRightTabs.register({
            id: panel.typeId,
            kind: panel.kind,
            priority: "builtin",
            keepMounted: true,
            title: function () { return panel.title; },
            guide: [
              {
                id: panel.entryId,
                order: panel.order,
                title: function () { return panel.label; },
                description: function () { return panel.desc; },
                icon: Glyph
              }
            ]
          });
        },
        "dsh-page-qa: type " + panel.kind
      );

      ctx.effect(
        function () {
          ctx.slots.inject("sidebar.right.pane.tab", function () {
            return ctx.slots.register(
              { name: "sidebar.right.pane.tab", key: panel.typeId },
              makeBody(panel, ctx)
            );
          });
        },
        "dsh-page-qa: body " + panel.kind
      );

      ctx.effect(
        function () {
          ctx.slots.inject("sidebar.right.pane.tab.title", function () {
            return ctx.slots.register(
              { name: "sidebar.right.pane.tab.title", key: panel.typeId },
              makeTitle(panel)
            );
          });
        },
        "dsh-page-qa: title " + panel.kind
      );

      // 宿主通用设置 → 通用 → 语言行（order 1，紧跟宿主自带语言行 order 0）
      ctx.slots.inject("settings.general.item", function () {
        return ctx.slots.register(
          { name: "settings.general.item", id: "dsh-page-qa-language", order: 1 },
          LanguageRow
        );
      });
    }

    exports.inject = ["slots", "sidebarRightTabs", "sidebarRight", "conversation"];
    exports.apply = apply;
    return module.exports;
  }
});
