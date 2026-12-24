# dsh-page-qa — Turn the page you're reading into AI context

[![Stars](https://img.shields.io/github/stars/huangyu8675-oss/dsh-page-qa.svg?style=for-the-badge)](https://github.com/huangyu8675-oss/dsh-page-qa/stargazers)
![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=for-the-badge)
![Node](https://img.shields.io/badge/Node-%3E%3D18-green.svg?style=for-the-badge)
![Chrome MV3](https://img.shields.io/badge/Chrome-MV3-blue.svg?style=for-the-badge)
![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg?style=for-the-badge)

> Ever read a long article, doc, or paper and wished you could just **ask your AI about it** — without copying paragraphs or uploading screenshots? `dsh-page-qa` reads the current page **read-only** in a browser side panel and feeds it into your own [DSH](https://github.com/deepseek-ai/DeepSeek-V3) session and knowledge base, so you can ask questions right there and get answers back in the same panel.

- **Zero copy-paste** — the page you're viewing *is* the context. Capture current tab or all tabs, automatically or on demand.
- **Private by design** — read-only capture, a local bridge you control, no third-party cloud, configurable auto-clear (on panel close / browser start / after N pages).
- **No API key** — reuses your existing DSH session and knowledge base; works fully offline against a local bridge.

![dsh-page-qa architecture and effect sketch](docs/effect.png)

> The image above is an **architecture / effect sketch**. A real screencast GIF is on the roadmap (see [Contributing](#contributing--roadmap)).

## Why this exists

General-purpose AI browser sidebars send your page to *someone else's* cloud, need an API key, and forget context between sessions. Manual copy-paste is slow and error-prone. If you already run DSH — with your own sessions, memory, and knowledge base — the missing piece was a clean way to get "what I'm looking at" into that context. That's all this does: **read page → ask DSH → show answer**. One feature, done narrowly.

## How it works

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

| | dsh-page-qa | Manual copy-paste | Generic AI sidebar |
|---|---|---|---|
| Context source | current page, auto/manual capture | manual selection | paste / upload |
| Where data goes | **your** DSH session + knowledge base, via local bridge | wherever you paste | third-party cloud |
| API key needed | no (reuses DSH session) | no | usually yes |
| Privacy control | read-only, auto-clear, no third party | up to you | data leaves your machine |
| Offline-capable | yes, against local bridge | n/a | no |

## Privacy

Nothing is written back to the page — capture is strictly **read-only**. Data flows browser → local bridge → your DSH session; no third-party service is involved. Auto-clear can wipe collected pages on panel close, browser start, or after a page-count threshold. Runtime certs, logs, and captured context are git-excluded.

## Contributing / Roadmap

Issues and PRs are welcome — especially:

- [ ] A real screencast GIF/MP4 for the README (the current image is a sketch).
- [ ] One-command install script for the Host bridge.
- [ ] Firefox MV3 / Edge support.
- [ ] Docs for using your own DSH knowledge base as answer context.

## AI Toolbox

This project is featured in the **AI Toolbox** channel of [全球 AI 智讯 (ai520.net)](https://ai520.net/tools/?utm_source=github&utm_medium=readme&utm_campaign=toolbox_readme) — one website with two channels: **NEWS** (curated AI dispatch) and **TOOLBOX** (self-built and hand-picked DSH tools). Browse the full [AI Toolbox](https://ai520.net/tools/?utm_source=github&utm_medium=readme&utm_campaign=toolbox_readme) for more tools and install guides.

## License

MIT — see [LICENSE](LICENSE).
