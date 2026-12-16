# dsh-page-qa

A DSH page-Q&A plugin that sends the current browser page's text or screenshot **read-only** to DSH so it can answer questions about that page using the session and knowledge base. It only does "read page → ask".

## Two halves, both required

This is one feature split in two, both in this repo — neither half works alone:

| Path | What it is | Installed in |
|---|---|---|
| `browser-extension/` | Chrome MV3 extension (side-panel UI + page content capture) | the browser |
| `lib/` + `cordis.patch.yml` | Host-side plugin (bridge `:7210` + TLS proxy `:3083` + DSH side panel) | the DSH web profile |

The extension reads the current page and sends it to the bridge; the Host side receives it, forwards it into the DSH session, and shows the answer back in the DSH sidebar.

![dsh-page-qa effect](docs/effect.png)

## AI Toolbox

This project is featured in the **AI Toolbox** channel of [全球 AI 智讯 (ai520.net)](https://ai520.net/tools/?utm_source=github&utm_medium=readme&utm_campaign=toolbox_readme) — one website with two channels: **NEWS** (curated AI dispatch) and **TOOLBOX** (self-built and hand-picked DSH tools). Browse the full [AI Toolbox](https://ai520.net/tools/?utm_source=github&utm_medium=readme&utm_campaign=toolbox_readme) for more tools and install guides.

## What to install

| Component | Purpose | Required |
|---|---|---|
| DSH web profile | provides the sidebar and session | ✅ |
| Chrome / Chromium | loads the MV3 extension | ✅ |
| Node 18+ | runs the Host-side bridge (built-in modules only) | ✅ |
| `openssl` | generates a self-signed cert on first run | ✅ |

## How to use

1. **Host side**: register the plugin in the DSH web profile via the root `cordis.patch.yml`; on start it launches the bridge (default `7210`) and TLS proxy (default `3083`, skipped if occupied).
2. **Browser side**: in Chrome open `chrome://extensions` → enable Developer mode → "Load unpacked" → select this repo's `browser-extension/` directory.
3. Click the toolbar icon to open the side panel; in settings confirm the bridge address (localhost `127.0.0.1:7210`, or your server address) and DSH URL.
4. Open `https://<host>/pageqa/` to check status or download the cert for browser trust.
5. In the panel, send the current page's text/screenshot into the session and ask your question.

Ports, bind address and cert SAN are env-overridable: `PAGEQA_BRIDGE_PORT`, `PAGEQA_PORT`, `PAGEQA_BIND`, `PAGEQA_SAN`, `PAGEQA_DSH`, `PAGEQA_BRIDGE`, `PAGEQA_BRIDGE_PATH`. A self-signed cert is generated on first run (never committed). Cross-site iframe cookie carrying needs the SameSite=None patch — see `browser-extension/scripts/patch-dsh-samesite-none.sh` (ask the user for approval before changing DSH).

## Agent deployment prompt

```
Deploy dsh-page-qa on this machine (both halves: browser extension + Host-side bridge):
1. Confirm DSH web profile, Node>=18, openssl and Chrome/Chromium are available.
2. Register the Host-side plugin via the root cordis.patch.yml.
3. The plugin auto-starts the bridge (7210) and TLS server (3083); it skips 3083 if occupied.
4. In Chrome chrome://extensions enable Developer mode, load unpacked, point to the repo's browser-extension/ directory.
5. Open the extension side panel settings; confirm bridge address (localhost 127.0.0.1:7210) and DSH URL.
6. Open https://<host>/pageqa/ to check status and trust the cert; if cross-site iframe is needed, apply browser-extension/scripts/patch-dsh-samesite-none.sh (ask the user before changing DSH).
7. Report readiness of both halves and any failures.
```

## License

MIT — see [LICENSE](LICENSE).
