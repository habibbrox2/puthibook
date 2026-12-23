# PuthiBook Update Feed — Cloudflare Worker

অ্যাপের in-app updater যাতে ব্যবহারকারীর কাছে কোনো GitHub ডাউনলোড URL
দেখায় না, সেজন্য update feed (`latest.yml` + installer) এখন একটি
Cloudflare Worker থেকে serve করা হয়। এই ডকুমেন্টটি সেই সেটআপের
স্থায়ী রেকর্ড — কী deploy করা আছে, কীভাবে কাজ করে, কীভাবে যাচাই
করবেন, আর সমস্যা হলে কী করবেন।

## লাইভ এন্ডপয়েন্ট

| আইটেম | মান |
|---|---|
| Feed base URL | `https://puthibook-updates.hrhabib.workers.dev/` |
| Worker নাম | `puthibook-updates` |
| Worker সোর্স (রেপো) | `cloudflare/puthibook-updates/worker.js` |
| Wrangler config | `cloudflare/puthibook-updates/wrangler.toml` |
| অ্যাপে configured URL | `src/update-feed.json` → `{"url": "https://puthibook-updates.hrhabib.workers.dev/"}` |
| প্রথম deploy commit | `d701628` (2026-12-23) |

## আর্কিটেকচার

```
PuthiBook app (electron-updater, generic provider)
        │  GET  https://puthibook-updates.hrhabib.workers.dev/latest.yml
        ▼
Cloudflare Worker "puthibook-updates"
        │  fetch (stream) https://github.com/habibbrox2/puthibook/releases/latest/download/<file>
        ▼
GitHub latest release asset (latest.yml / PuthiBook-Setup-<ver>.exe[.blockmap])
```

Worker যা করে:

1. `latest.yml` এবং `PuthiBook-Setup-<semver>.exe[.blockmap]` প্যাটার্নের
   ফাইল ছাড়া সব request-এ `404` দেয়; অন্য method-এ `405`।
2. অনুমোদিত ফাইলটি GitHub-এর **latest** release থেকে stream করে
   (`releases/latest/download/<name>`), `Range` header forward করে —
   electron-updater-এর জন্য partial download কাজ করে।
3. `Cache-Control`: `latest.yml`-এর জন্য 300s, installer-এর জন্য 3600s।

ফলে **নতুন GitHub release প্রকাশ হলেই feed অটোমেটিক আপডেট হয়** —
Worker-এ আলাদা কিছু deploy বা upload করতে হয় না।

## কেন Worker (Pages/R2 নয়)

- **Cloudflare Pages**: স্ট্যাটিক ফাইল সীমা 25 MiB/file, কিন্তু
  installer প্রায় 115 MB — সরাসরি হোস্ট করা যায় না।
- **Cloudflare R2**: অ্যাকাউন্টে এখনো enable করা হয়নি
  (API error 403: "Please enable R2 through the Cloudflare Dashboard")।
  ভবিষ্যতে R2 চালু করলে Worker-কে R2 binding থেকে serve করানো যাবে,
  তখন GitHub বাইটের সোর্স থাকবে না।
- **Workers**: ঠিক এই কাজের জন্য যথেষ্ট — স্থায়ী `*.workers.dev`
  hostname দেয়, কোনো মেশিন সবসময় অনলাইন রাখতে হয় না (named
  tunnel-এর বিপরীতে), আর নতুন release এলে নিজে নিজে নতুন ফাইল দেয়।

> সতর্কতা: Cloudflare **quick tunnel** (`trycloudflare.com`) URL
> প্রতি restart-এ বদলে যায়, তাই অ্যাপে baked-in feed URL হিসেবে তা
> ব্যবহারযোগ্য নয়। named tunnel বিকল্প হিসেবে
> `docs/cloudflare-tunnel-updates.md`-এ documented আছে।

## অ্যাপে feed URL কীভাবে কাজ করে

1. `src/update-feed.js` — `resolveUpdateFeedUrl()`:
   - `PUTHIBOOK_UPDATE_FEED_URL` env var থাকলে সেটি জেতে (dev/testing)।
   - না থাকলে `src/update-feed.json`-এর `url` ব্যবহৃত হয়।
   - দুটোই খালি/অবৈধ হলে `null` → electron-builder-এর packaged
     GitHub feed-ই থাকে (আগের আচরণ)।
   - শুধুমাত্র credential-free `https:` URL গ্রহণযোগ্য; query/fragment
     বাদ দেওয়া হয়, trailing slash নিশ্চিত করা হয়।
2. `src/main.js` startup-এ resolved URL `createUpdater({ feedUrl })`-এ
   পাঠায়।
3. `src/updater.js` `configure()`-এ
   `autoUpdater.setFeedURL({ provider: "generic", url: feedUrl })`
   কল করে; updater state-এ শুধু **host** (`feedHost`) প্রকাশিত হয়।

## নতুন release দেওয়ার ফ্লো

1. Production workflow চালান (`.github/workflows/production-release.yml`,
   `main` থেকে manual dispatch, patch/minor/major)।
2. Release publish হলে Worker অটোমেটিক নতুন `latest.yml` ও installer
   সার্ভ করা শুরু করে — **অতিরিক্ত কোনো ধাপ নেই**।
3. অ্যাপের পরের build-এ feed URL baked-in থাকে (`src/update-feed.json`
   থেকে); পুরনো build-গুলোও একই Worker URL-এ চেক করে।

## যাচাই (verification)

```powershell
# latest.yml আসছে কিনা (version মিলিয়ে দেখুন)
(Invoke-WebRequest -UseBasicParsing https://puthibook-updates.hrhabib.workers.dev/latest.yml).Content

# installer HEAD (size যেন release asset-এর সাথে মেলে)
(Invoke-WebRequest -UseBasicParsing -Method Head https://puthibook-updates.hrhabib.workers.dev/PuthiBook-Setup-<version>.exe).Headers["Content-Length"]

# অপ্রত্যাশিত path 404 দেয় কিনা
(Invoke-WebRequest -UseBasicParsing https://puthibook-updates.hrhabib.workers.dev/secret.txt -ErrorAction SilentlyContinue).StatusCode
```

## Worker redeploy (প্রয়োজন হলে)

```powershell
cd cloudflare\puthibook-updates
npx wrangler deploy   # CLOUDFLARE_API_TOKEN env প্রয়োজন
```

অথবা Cloudflare MCP টুল দিয়ে `workers_legacy_scripts_update`
(`script_name: puthibook-updates`, account:
`fbd542a23718907703e259bc49d3dbb1`) — সোর্সটি `worker.js` ফাইল হিসেবে
পাঠাতে হবে, `metadata.main_module: "worker.js"` সহ।

## Troubleshooting

| লক্ষণ | সম্ভাব্য কারণ ও সমাধান |
|---|---|
| অ্যাপে "Could not reach the update server" | Worker বা GitHub release অফলাইন/অনুপলব্ধ; উপরের যাচাই কমান্ডগুলো চালান। অ্যাপ নিজে প্রভাবিত হয় না। |
| `latest.yml` পুরনো version দেখাচ্ছে | GitHub-এ নতুন release এখনো publish হয়নি, অথবা 300s cache — কয়েক মিনিট অপেক্ষা করুন। |
| Installer download মাঝপথে থামে | Range forward হচ্ছে কিনা দেখুন; Worker কোডে `Range` পাস করা আছে — redeploy-এর পর যাচাই করুন। |
| ভুল ফাইল 404 হচ্ছে না | Worker শুধু `latest.yml` ও `PuthiBook-Setup-<semver>.exe[.blockmap]` অনুমোদন করে; অন্য নাম হলে `FILE_RE` আপডেট করে redeploy করুন। |
| Feed বন্ধ করতে চাইলে | `src/update-feed.json`-এ `"url": ""` করে rebuild — অ্যাপ আগের GitHub feed-এ ফিরে যাবে। |

## সীমাবদ্ধতা

- বাইটগুলো এখনো GitHub release থেকে stream হয় — Worker শুধু প্রক্সি।
  GitHub asset সরালে feed ভাঙবে।
- Feed সবসময় **latest** release-এর দিকে নির্দেশ করে (version
  pinning নেই), কারণ `latest.yml`-ই latest release থেকে আসে।
- পুরোপুরি Cloudflare-নির্ভর হতে চাইলে: dashboard থেকে R2 enable
  করে bucket বানিয়ে Worker-কে R2 binding-এ সরানো সবচেয়ে ভালো
  পরবর্তী ধাপ।
