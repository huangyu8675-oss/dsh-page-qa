# dsh-page-qa

A DSH web side-panel plugin that sends the current browser page's text or screenshot **read-only** to DSH so it can answer questions about that page using the session and knowledge base. It is unrelated to browser automation or human-in-the-loop control — it only does "read page → ask".

## What to install

| Component | Purpose | Required |
|---|---|---|
| DSH web profile | provides the sidebar and session | ✅ |
| Node 18+ | runs the bridge (built-in modules only) | ✅ |
| `openssl` | generates a self-signed cert on first run | ✅ |

## How to use

1. Register the plugin in the DSH web profile via the root `cordis.patch.yml`.
2. On start it launches the bridge (default `7210`) and a built-in TLS reverse proxy (default `3083`, skipped if occupied).
3. Open `/pageqa/` to see status, the pairing link, or to download the cert.
4. Open the "Page Q&A" panel in the DSH sidebar and send the current page's text/screenshot into the session.

Ports, bind address and cert SAN are env-overridable: `PAGEQA_BRIDGE_PORT`, `PAGEQA_PORT`, `PAGEQA_BIND`, `PAGEQA_SAN`, `PAGEQA_DSH`, `PAGEQA_BRIDGE`, `PAGEQA_BRIDGE_PATH`. A self-signed cert is generated on first run (never committed); the settings page lets you download it for browser trust.

## Agent deployment prompt

```
Deploy the dsh-page-qa plugin on this machine:
1. Confirm the DSH web profile is available.
2. Confirm Node>=18 and openssl are installed.
3. Register the plugin via the root cordis.patch.yml.
4. The plugin auto-starts the bridge (7210) and TLS server (3083); it skips 3083 if occupied.
5. Open https://<host>/pageqa/ to check status and download/trust the cert in your browser.
6. Report readiness and any failures.
```

## License

MIT — see [LICENSE](LICENSE).
