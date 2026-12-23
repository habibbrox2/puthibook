# In-app updates through a Cloudflare Tunnel

> **Current setup (implemented):** see `docs/update-feed-cloudflare.md`
> for the full record of the deployed Worker feed. Summary: the feed is served by a Cloudflare
> **Worker** at `https://puthibook-updates.hrhabib.workers.dev/` (source:
> `cloudflare/puthibook-updates/worker.js`). It proxies `latest.yml` and
> the installer from the latest GitHub release, so users only ever see
> the workers.dev hostname and no machine has to stay online. Pages
> cannot host the installer (115 MB > 25 MiB/file) and R2 is not enabled
> on the account. `src/update-feed.json` already points at the Worker.
> The named-tunnel setup below remains documented as an alternative.

By default the packaged app checks GitHub releases for updates
(electron-builder `publish: github`), so the download URL shown during
an update points at github.com. To serve updates from your own domain
instead, host `latest.yml` + the installer behind a **named**
Cloudflare Tunnel and point the app's generic feed at it.

> Do **not** use a Cloudflare *quick* tunnel (`trycloudflare.com`):
> its URL changes on every restart, so an installed app could never
> find the feed again. A named tunnel with a fixed hostname is
> required, and the machine running the tunnel + feed server must
> stay online while users update.

## 1. Create the named tunnel (one-time)

```powershell
cloudflared tunnel login
cloudflared tunnel create puthibook-updates
cloudflared tunnel route dns puthibook-updates updates.yourdomain.com
```

`~/.cloudflared/config.yml`:

```yaml
tunnel: <tunnel-id>
credentials-file: C:\Users\<you>\.cloudflared\<tunnel-id>.json
ingress:
  - hostname: updates.yourdomain.com
    service: http://localhost:8787
  - service: http_status:404
```

## 2. Prepare and serve a release feed

After building the installer (`npm run dist`):

```powershell
node scripts/prepare-update-feed.mjs     # copies installer + latest.yml to updates/
node scripts/serve-update-feed.mjs       # loopback-only static server on :8787
cloudflared tunnel run puthibook-updates # in another terminal, keep running
```

Verify: `https://updates.yourdomain.com/latest.yml` shows the new
version, and the installer URL path below it resolves to the `.exe`.

## 3. Point the app at the tunnel hostname

Set `url` in `src/update-feed.json`:

```json
{ "url": "https://updates.yourdomain.com/" }
```

Then rebuild (`npm run dist` or the production workflow). At startup
the app calls `autoUpdater.setFeedURL({ provider: "generic", url })`,
so checks and downloads go through the tunnel hostname only — no
GitHub URL is shown to users. Leave `url` empty to keep the previous
GitHub-feed behaviour. `PUTHIBOOK_UPDATE_FEED_URL` (env) overrides the
bundled value for dev/testing.

## Notes

- `latest.yml` file entries are relative, so they resolve against the
  tunnel hostname automatically — no manifest rewriting needed.
- Every new release: rebuild, re-run step 2 on the tunnel host, done.
  Old versions keep working because the feed is just a file swap.
- If the tunnel host goes offline, updates simply fail with the
  existing "could not reach the update server" message; the app
  itself is unaffected.
