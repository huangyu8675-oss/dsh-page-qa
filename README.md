# dsh-page-qa — Let your AI see what you see

[English](README.md) | [简体中文](README.zh-CN.md)

[![Stars](https://img.shields.io/github/stars/huangyu8675-oss/dsh-page-qa.svg?style=for-the-badge)](https://github.com/huangyu8675-oss/dsh-page-qa/stargazers)
![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=for-the-badge)
![Node](https://img.shields.io/badge/Node-%3E%3D18-green.svg?style=for-the-badge)
![Chrome MV3](https://img.shields.io/badge/Chrome-MV3-blue.svg?style=for-the-badge)
![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg?style=for-the-badge)

I built this for a simple reason. Most of what I need to look at during the day lives in the browser: reports, admin panels, documents, other people's product pages. When something looks off and I want to ask an AI about it, I select, copy, switch to the chat window, paste, switch back. If it is visual, I take a screenshot and then spend a paragraph explaining which part I mean.

Dozens of times a day. The count is not the annoying part. The annoying part is that every time I switch windows, whatever I was in the middle of thinking slips away.

So I built `dsh-page-qa`: it lets the AI see the page I am looking at. Click the gray D in the toolbar and the page you are on enters the Chrome side panel as `P1`, wired to your own DSH session.

![dsh-page-qa side panel demo](docs/demo.gif)

> The page and side panel in this clip are real screenshots; the browser toolbar and cursor are drawn for the demo, and the online status and sample answer come from a local test bridge. For the architecture diagram, see [docs/effect.svg](docs/effect.svg).

## How it works

It is a Chrome extension. It has no model of its own and stores none of your data. Click the gray D in the toolbar and a side panel opens. The text and screenshot of the current page are read and sent through a local bridge on port 7210 into your own DSH session. What the page looks like to you is what the agent gets, with no retelling.

The bridge is local because your DSH sessions, memory and knowledge base already live on your machine. It does one thing: hand the page over. No third-party service in between, and no API key to configure.

Capture is read-only: it does not edit the page or submit a form. You can send the current tab, all tabs, or just the index. Collected pages are cleared when the panel closes, the browser restarts, or the page count hits its limit.

## What you can do with it

On a report or an admin list, ask why two columns do not match or what a row means. On a long document, a paper, or someone else's product page, have it take notes as you read and keep asking in the same session. Stuck on a step, ask which button comes next or what goes in a field; it answers from the page in front of you, and you still do the clicking. Internal panels, legacy ERP, browser-only query pages with no API: it sees the same interface you do.

Learning a tool, checking a fact, reconciling numbers: it is the same thing in the end. You and the AI are looking at one page, so the conversation can continue.

It does not click for you or submit forms. It puts you and the AI on the same page; the judgment and the actions stay with you.

If you spend the day in a browser, what you save is the window switching, the copying, the explaining, and the bit of context that usually gets lost in between.

Open source under MIT, currently version 0.4.16. Install it, try one page, and see if it fits.

## Architecture

### Language / 界面语言

The host settings page, the Chrome extension side panel / popup, and the built-in bridge Q&A UI are all bilingual. Switch between **Follow DSH (auto)**, **简体中文**, and **English** in **Settings → Interface language** (DSH web Settings, or the extension side panel's ⚙ gear); the choice is stored in `dsh_ui_lang` and applies immediately without reinstalling.

宿主设置页、Chrome 扩展侧边栏/弹窗与内置桥问答界面均支持中英双语。在 **设置 → 界面语言**（DSH Web 设置，或扩展侧栏的 ⚙ 按钮）中选择 **跟随宿主 / 简体中文 / English** 即可即时切换，偏好保存在 `dsh_ui_lang`。

When the server has `pageqa-server` deployed, the extension's ⚙ Settings also shows a **Server setup page** link (pairing URL, client certificate, Nginx config, extension package). It appears only after `/pageqa/api/info` responds with the expected server info.

服务器端部署了 `pageqa-server` 时，扩展 ⚙ 设置里还会出现 **服务器部署页** 链接（配对链接、客户端证书、Nginx 配置、扩展包）；仅当 `/pageqa/api/info` 返回预期的服务器信息时显示。

```
Browser page (current tab / all tabs)
        │  read-only text or screenshot
        ▼
Chrome MV3 extension  ──fetch──▶  Host bridge :7210
(side-panel UI)                        │
                                       ▼
                          DSH session + knowledge base
                                       │
                                       ▼
                          answer echoed back to side panel
```

It ships as **one repo, two halves, both required**:

| Path | What it is | Installed in |
|---|---|---|
| `browser-extension/` | Chrome MV3 extension (side-panel UI + page capture) | your browser |
| `lib/` + `cordis.patch.yml` | Host-side plugin (bridge `:7210` + optional TLS proxy `:3083` + settings page) | your DSH web profile |

### Two ways to use it

The extension adapts to how you run DSH:

- **Web / server mode** — the side panel embeds the DSH web UI; the captured page goes into your DSH session and the answer shows inside the panel. (Needs TLS + the SameSite cookie patch for cross-site iframe.)
- **Local Desktop mode** — the panel uses its own built-in Q&A UI; your question and the captured pages are relayed through the local bridge to a DSH Desktop session, and the answer is mirrored back. No iframe / cookie patch needed.

## 60-second Quick Start

**Prerequisites:** a working DSH web profile, Node ≥ 18, `openssl`, Chrome/Chromium ≥ 114.

1. **Host side** — clone this repo and register the plugin with the root `cordis.patch.yml` in your DSH web profile. On DSH start it launches the bridge (default `:7210`) and TLS proxy (default `:3083`, auto-skipped if that port is taken).
2. **Browser side** — open `chrome://extensions` → enable **Developer mode** → **Load unpacked** → select this repo's `browser-extension/` directory.
3. Open the toolbar icon → side panel → **Settings**: confirm the bridge address (`127.0.0.1:7210` locally, or your server address) and the DSH URL.
4. Open `https://<host>/pageqa/` to check status and download/trust the self-signed cert.
5. Open any web page → in the panel click **send this page to DSH** → ask your question. The answer appears in the panel.

**DSH 0.3.0-rc.4+ upgrade note:** DSH's launch token is exchangeable only at the root path `GET /?token=...` for a signed session cookie (303 redirect to `./`); using the token on other API paths returns 401. Newer DSH also checks Host/Origin trust, so the browser authority must be listed in `dsh web --trusted-host`. Extension `0.4.13` probes the full DSH launch URL you configured and reports `token valid` / `logged in` / `token invalid` instead of a false `DSH unreachable`. After a DSH upgrade, paste the freshly printed `?token=` launch URL into the extension settings if the status is off.

**`Failed to fetch` and the two-certificate trap (fixed in 0.4.14):** MV3 `fetch()` cannot ignore self-signed TLS errors, so an untrusted 3083 certificate yields `Failed to fetch`. Furthermore, when nginx terminates TLS on 3083, its cert (e.g. `/etc/ssl/dsh-3083/cert.pem`) is different from the bundled `pageqa-server` cert (`lib/server/cert.pem`); installing the latter from `/pageqa/` does not fix the former. Since `0.4.14`, the bridge exposes `GET /dsh-probe`, which probes only the controlled local launch link in `~/.dsh/latest-token.txt` with pinned local CAs (TLS verification stays on) and returns the real `303/200/401` plus the **actual server certificate**. The test button then reports `token valid (browser does not trust the self-signed cert)` with a **Download actual server TLS certificate** link; install it and restart the browser.

If cross-site iframe cookie carrying is needed, apply `browser-extension/scripts/patch-dsh-samesite-none.sh` (confirm with the maintainer before modifying DSH).

**Side panel shows `forbidden` (DSH 0.3.0-rc.4+ / 0.4.15 deployment note):** if "Test connection" reports "bridge OK · DSH token valid" while the embedded DSH iframe returns `forbidden`, DSH's newer `api-request-trust` rejects `Sec-Fetch-Site: cross-site` and non-http(s) `Origin` (`chrome-extension://` from the extension iframe) *before* authentication. This is unrelated to certificates or tokens, and no extension upgrade is required. On the trusted HTTPS entry (nginx on 3083), blank out the forwarded `Sec-Fetch-Site` / `Sec-Fetch-Mode` / `Sec-Fetch-Dest` / `Origin` / `Referer` headers in `location /`, then `nginx -t && nginx -s reload` and refresh the side panel. Full config and verification commands are in [CHANGELOG.md](CHANGELOG.md) under `0.4.15`.

### Configure

Ports, bind address, and cert SAN are all env-overridable:

| Variable | Purpose |
|---|---|
| `PAGEQA_BRIDGE_PORT` | bridge port (default `7210`) |
| `PAGEQA_PORT` / `PAGEQA_BIND` | TLS settings page port / bind address |
| `PAGEQA_SAN` | cert SAN (hostnames/IPs) |
| `PAGEQA_DSH` / `PAGEQA_BRIDGE` / `PAGEQA_BRIDGE_PATH` | DSH and bridge addresses |

A self-signed cert is generated on first run and never committed.

### Agent deployment prompt

Hand this to a coding agent to set it up for you:

```
Deploy dsh-page-qa on this machine (both halves: browser extension + Host-side bridge):
1. Confirm a DSH web profile, Node>=18, openssl and Chrome/Chromium are available.
2. Register the Host-side plugin via the root cordis.patch.yml.
3. The plugin auto-starts the bridge (7210) and TLS server (3083); it skips 3083 if occupied.
4. In Chrome chrome://extensions enable Developer mode, load unpacked, point to the repo's browser-extension/ directory.
5. Open the extension side-panel settings; confirm bridge address (localhost 127.0.0.1:7210) and DSH URL.
6. Open https://<host>/pageqa/ to check status and trust the cert; if cross-site iframe is needed, apply browser-extension/scripts/patch-dsh-samesite-none.sh (confirm before changing DSH).
7. Report readiness of both halves and any failures.
```

## Comparison

| | dsh-page-qa | Copy-paste to AI | General AI sidebar |
|---|---|---|---|
| What the agent sees | current tab or all tabs, text and screenshots, same as on your screen | whatever you copied | depends on how the service reads the page |
| Changing the old system | no API needed; if a browser can open it, it works | no, but a human has to copy | often needs per-site adaptation |
| Can modify the page | no, execution stays with you | no | depends on the tool |
| Extra API key | no, reuses your DSH session | no | usually yes |
| Where context goes | your DSH session and knowledge base, follow-ups keep it | re-paste every time | depends on the service |

## Scope and boundaries

Capture is strictly read-only; nothing is written back to the page and no form is submitted. Text and screenshots go browser → local bridge → your DSH session and knowledge base. You can clear collected pages on panel close, browser start, or after a page-count threshold. Runtime certificates, logs and captured context are git-excluded.

It does not click, fill or submit anything for you, and it does not convert video or Office files. For an end-to-end workflow, follow the guidance it gives and do the actions yourself.

## Contributing / Roadmap

Issues and PRs are welcome. Small things on the list for a later release (the current 0.4.16 is unchanged):

- [x] A demo GIF for the README (added; a real desktop screencast is still welcome)
- [ ] One-command install script for the Host bridge
- [ ] Auto-name sessions, copy session ID, and restore the last session
- [ ] Strip tokens and signatures from URLs before sending them to the bridge
- [ ] Firefox MV3 / Edge support

See [NEXT-RELEASE-IDEAS.md](NEXT-RELEASE-IDEAS.md) for the full list and why we're leaving the heavier features out.

## AI Toolbox

There is also a Chinese page for this project in the **AI Toolbox** on [全球 AI 智讯 (ai520.net)](https://ai520.net/tools/dsh-page-qa/?utm_source=github&utm_medium=readme&utm_campaign=toolbox_readme). It carries the same demo GIF, a Chinese introduction, install notes and release history. If you came here from ai520, this README is the place for full setup steps and troubleshooting.

## License

MIT — see [LICENSE](LICENSE).
