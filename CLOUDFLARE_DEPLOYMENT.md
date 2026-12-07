# TechnoLabs — GitHub to Cloudflare Pages Deployment Guide (`technolabs.online`)

This guide documents the complete, production-ready deployment pipeline for **TechnoLabs v3.5 Pro** from GitHub to **Cloudflare Pages** with Cloudflare Pages Functions (`/api/*`), D1 SQL (`technolabs_db`), KV cache (`TECHNOLAB_KV`), and custom domain mapping for `technolabs.online`.

---

## 1. Cloudflare Pages Build Command Settings

When creating or inspecting the Cloudflare Pages project (`technolabs-online`), use these exact build settings:

| Setting | Value | Notes |
| --- | --- | --- |
| **Project name** | `technolabs-online` | Generates `technolabs-online.pages.dev` |
| **Production branch** | `main` | Every push to `main` deploys to production |
| **Framework preset** | `Vite` | Or `None` if entering commands manually |
| **Build command** | `npm run build` | Runs `node scripts/build-technolabs-css.mjs && vite build` |
| **Build output directory** | `dist` | Matches `pages_build_output_dir = "dist"` in `wrangler.toml` |
| **Root directory** | `/` (empty) | Repository root |
| **Node.js version** | `22` | Automatically read from `.node-version` (or set `NODE_VERSION=22`) |
| **Functions directory** | `functions` | Auto-detected; scoped exclusively to `/api/*` via `public/_routes.json` |

### Local Pre-Deploy Verification

```bash
npm run cf:verify   # Validates wrangler.toml, .node-version, _routes.json, _headers, _redirects, CNAME, workflows
npm run lint        # TypeScript strict typecheck (tsc --noEmit)
npm test            # Automated unit test suite
npm run build       # Compiles TechnoLabs CSS + Vite production bundle into dist/
```

---

## 2. `wrangler.toml` Configuration Summary

The root `wrangler.toml` configures Cloudflare Pages, runtime compatibility, D1, KV, and public variables:

- **Project**: `name = "technolabs-online"`
- **Output directory**: `pages_build_output_dir = "dist"`
- **Compatibility**: `compatibility_date = "2026-01-01"`, `compatibility_flags = ["nodejs_compat"]`
- **KV Namespace**: `binding = "TECHNOLAB_KV"` (`id = "b0e860d5e58b4afca66f933e414d1e2f"`)
- **D1 Database**: `binding = "DB"`, `database_name = "technolabs_db"` (`database_id = "4d5e6848-d0ed-4ae8-83ae-6c2ff1251374"`)
- **Edge Routing Optimization**: `public/_routes.json` limits Pages Functions execution strictly to `/api/*`, serving static assets and `/technolabs/*` directly from Cloudflare CDN.

### Required Encrypted Secrets

Never commit secrets into `wrangler.toml` or Git. Configure them in two places:

1. **Cloudflare Pages Runtime Secrets** (*Cloudflare Dashboard → Workers & Pages → `technolabs-online` → Settings → Variables and Secrets*, or via `npx wrangler pages secret put <NAME> --project-name=technolabs-online`):
   - `GEMINI_API_KEY` *(Required for AI Vision / Clinical Assistant inside `/api/worker` & `/api/chat`)*
   - `ADMIN_RECOVERY_KEY` *(Optional — server-side recovery key for Admin account `32726`)*
   - `RESEND_API_KEY` *(Optional — automated critical-result and monthly quality KPI emails)*
   - `WHATSAPP_API_TOKEN` *(Optional — if using Meta Cloud / UltraMsg gateway)*

2. **GitHub Repository Secrets** (*GitHub Repo → Settings → Secrets and variables → Actions*):
   - **Required for deploy & DNS/SSL**:
     - `CLOUDFLARE_API_TOKEN` — Scoped token with **Account → Cloudflare Pages:Edit**, **Account → D1:Edit**, **Zone → DNS:Edit**, and **Zone → Zone Settings:Edit** (keep **Client IP Address Filtering** empty so GitHub Actions runners are not blocked).
     - `CLOUDFLARE_ACCOUNT_ID` — Your Cloudflare Account ID.
     - `CLOUDFLARE_ZONE_ID` — Zone ID for `technolabs.online`.
   - **Optional (automatically synced to Cloudflare Pages on deploy if provided)**:
     - `GEMINI_API_KEY`, `ADMIN_RECOVERY_KEY`, `RESEND_API_KEY`, `WHATSAPP_API_TOKEN` (synced to Pages Functions runtime secrets via `wrangler pages secret put`)
     - `VITE_GOOGLE_MAPS_API_KEY` (injected at Vite build time)

---

## 3. Automated Deployment Upon Code Push

Two automated deployment paths are pre-configured; **Option A (GitHub Actions)** is recommended because it runs typechecks, unit tests, D1 schema migrations, Pages deployment, and email-safe DNS/SSL synchronization automatically on every push.

### Option A — GitHub Actions Pipeline (Recommended)

1. Push this repository to GitHub on the `main` branch:
   ```bash
   git init -b main
   git add .
   git commit -m "Configure TechnoLabs GitHub to Cloudflare Pages deployment"
   git remote add origin https://github.com/<your-org>/<your-repo>.git
   git push -u origin main
   ```
2. Add `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, and `CLOUDFLARE_ZONE_ID` in **GitHub → Settings → Secrets and variables → Actions**.
3. On every push:
   - **Push to `main`**: `.github/workflows/deploy-cloudflare.yml` runs `cf:verify` → `lint` → `test` → `build` → D1 migration (`schema.sql`) → deploys `dist/` + `functions/` to Cloudflare Pages production → runs `scripts/configure-cloudflare-dns.mjs` → probes live health endpoints.
   - **Pull requests / feature branches**: `.github/workflows/ci.yml` and `deploy-cloudflare.yml` verify tests and publish an isolated Cloudflare Pages preview URL.

### Option B — Native Cloudflare Pages Git Integration

If you prefer Cloudflare Pages to pull directly from GitHub without GitHub Actions:
1. Open **Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git**.
2. Authorize GitHub and select your Technolabs repository.
3. Enter the build settings from Section 1 (`main`, `npm run build`, `dist`, `NODE_VERSION=22`).
4. Click **Save and Deploy**. Cloudflare automatically reads `wrangler.toml` bindings (`DB` and `TECHNOLAB_KV`) and `functions/api/*`.
5. Run the one-time D1 migration locally if needed:
   ```bash
   npm run cf:d1:migrate
   ```

*(Tip: Avoid running both Native Git auto-deploy and GitHub Actions production deploys simultaneously unless you disable automatic production builds in Pages Settings, so each push triggers a single clean deployment.)*

---

## 4. Exact Steps to Map `technolabs.online` to Cloudflare Pages

### Step 1: Bind Custom Domains to the Pages Project
- **Automated (recommended)**: Run `npm run cf:dns` (or let `.github/workflows/deploy-cloudflare.yml` execute it automatically on push to `main`).
- **Manual via Cloudflare Dashboard**:
  1. Go to **Workers & Pages → `technolabs-online` → Custom domains → Set up a custom domain**.
  2. Add `technolabs.online` and click **Activate domain**.
  3. Add `www.technolabs.online` and click **Activate domain**.

### Step 2: Verify Email-Safe DNS Records (`technolabs.online` Zone)
Open **Cloudflare Dashboard → Websites → `technolabs.online` → DNS → Records** and confirm:

| Type | Name | Target / Content | Proxy Status | Notes |
| --- | --- | --- | --- | --- |
| `CNAME` | `@` (`technolabs.online`) | `technolabs-online.pages.dev` | **Proxied** (Orange Cloud) | Uses Cloudflare CNAME Flattening at apex |
| `CNAME` | `www` | `technolabs-online.pages.dev` | **Proxied** (Orange Cloud) | Routes `www.technolabs.online` to Pages |

- **Remove placeholder records**: Delete any dummy `AAAA` record pointing to `100::` on `technolabs.online` (automated by `npm run cf:dns`).
- **Preserve email DNS records**: Do **not** delete existing `MX`, `TXT` (SPF/DMARC), `*_domainkey` (DKIM), `rsend.`, or `send.` records (`scripts/configure-cloudflare-dns.mjs` explicitly protects all email records).
- **Verify active nameservers**: Ensure the zone status is `Active` and domain registrar nameservers match the two Cloudflare nameservers assigned to your zone.

### Step 3: Enforce SSL/TLS Security
Open **Cloudflare Dashboard → `technolabs.online` → SSL/TLS**:
1. **Overview**: Set encryption mode to **Full (strict)**.
2. **Edge Certificates**:
   - **Always Use HTTPS**: `On`
   - **Minimum TLS Version**: `TLS 1.2`
   - **Automatic HTTPS Rewrites**: `On`
3. Wait 1–5 minutes for the Universal SSL certificate and Pages custom-domain certificate status to show **Active**.

### Step 4: Verify Live Production Deployment

```bash
curl -fsSL https://technolabs.online/api/health
curl -fsSL "https://technolabs.online/api/worker?meta=1"
curl -sSI https://technolabs.online | head -n 10
```

Confirm:
- `/api/health` returns `"ok": true`, `"domain": "technolabs.online"`, and `"kv": true`, `"d1": true`.
- `https://technolabs.online` and `https://technolabs.online/technolabs/` return HTTP `200` over TLS with HSTS (`Strict-Transport-Security`) headers from `public/_headers`.
- Open **Security → Settings** and confirm **Security Level** is set to **Medium** (not **I'm Under Attack**), so visitors are not blocked by a `403 Performing security verification` challenge screen.

---

## 5. الدليل الإرشادي الكامل بالعربية — ربط `technolabs.online` وتفعيل DNS و SSL على Cloudflare

### أولاً: ملفات الإعداد الجاهزة في المشروع
جميع ملفات النشر والأمان مضبوطة وجاهزة داخل المستودع ولا تحتاج لتعديل يدوي:
- `wrangler.toml`: يضبط مشروع Cloudflare Pages (`technolabs-online`) مع ربط قاعدة البيانات D1 (`technolabs_db`) وذاكرة KV (`TECHNOLAB_KV`) والمتغيرات البيئية للنطاق `technolabs.online`.
- `public/_routes.json`: يوجّه طلبات `/api/*` إلى Cloudflare Pages Functions ويقدّم ملفات التطبيق مباشرة عبر CDN.
- `public/_redirects`: يحافظ على المسارات المباشرة `/technolabs` و `/lot` و `/kpi` دون إعادة توجيه متكررة.
- `public/_headers`: يفعّل ترويسة الأمان `Strict-Transport-Security (HSTS)` و `X-Content-Type-Options` وسياسات التخزين المؤقت للـ PWA.
- `public/CNAME` و `.node-version`: يثبتان الدومين `technolabs.online` وإصدار Node.js `22`.
- `.github/workflows/deploy-cloudflare.yml` و `scripts/configure-cloudflare-dns.mjs`: يبنيان المشروع وينشرانه تلقائياً ويضبطان سجلات DNS و SSL مع حماية سجلات البريد الإلكتروني.

### ثانياً: إضافة سجلات DNS الصحيحة (مع حماية بريد iCloud)
من لوحة **Cloudflare Dashboard → Websites → `technolabs.online` → DNS → Records**:

| النوع (Type) | الاسم (Name) | الهدف (Target / Content) | حالة البروكسي (Proxy) | ملاحظة |
| --- | --- | --- | --- | --- |
| `CNAME` | `@` | `technolabs-online.pages.dev` | **Proxied** (السحابة البرتقالية) | ربط النطاق الرئيسي `technolabs.online` |
| `CNAME` | `www` | `technolabs-online.pages.dev` | **Proxied** (السحابة البرتقالية) | ربط `www.technolabs.online` |

**تنبيهات مهمة جداً:**
1. احذف أي سجل وهمي من نوع `AAAA` يشير إلى `100::` أو أي سجل `A` قديم للنطاق الرئيسي `@`.
2. **لا تحذف** سجلات البريد الإلكتروني الموجودة (`MX` و `TXT` مثل `apple-domain=` و `v=spf1 include:icloud.com ~all` وسجلات `DKIM / DMARC`).
3. تأكد أن حالة النطاق في الصفحة الرئيسية لـ Cloudflare هي **Active** وليست `Invalid nameservers`.

### ثالثاً: ربط النطاق المخصص بمشروع Cloudflare Pages
1. ادخل إلى **Workers & Pages → `technolabs-online` → Custom domains**.
2. اضغط **Set up a custom domain** وأضف `technolabs.online` ثم **Activate domain**.
3. كرّر نفس الخطوة لإضافة `www.technolabs.online` وانتظر 1–5 دقائق حتى تصبح الحالة **Active**.

### رابعاً: تفعيل شهادة SSL/TLS وإعدادات الأمان
من لوحة **Cloudflare Dashboard → `technolabs.online`**:
1. **SSL/TLS → Overview**: اختر وضع التشفير **Full (strict)** (لضمان التشفير الكامل من المتصفح إلى Cloudflare وحتى خادم Pages).
2. **SSL/TLS → Edge Certificates**:
   - فعّل **Always Use HTTPS** = `On` (لتحويل أي رابط `http://` تلقائياً إلى `https://`).
   - اجعل **Minimum TLS Version** = `TLS 1.2`.
   - فعّل **Automatic HTTPS Rewrites** = `On`.
   - تأكد أن شهادة **Universal SSL** حالتها **Active**.
3. **Security → Settings**:
   - اجعل **Security Level** = **Medium** (وأوقف **Under Attack Mode** حتى لا تظهر شاشة `Verify you are human` للزوار).

### خامساً: النشر التلقائي والتحقق النهائي
- عند ربط المستودع على GitHub وإضافة الأسرار (`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_ZONE_ID`) في **Settings → Secrets and variables → Actions**، سيتم النشر وتحديث DNS و SSL تلقائياً مع كل `git push` على فرع `main`.
- للتشغيل الفوري من جهازك:
  ```bash
  npm run cf:verify
  npm run cf:d1:migrate
  npm run cf:deploy
  npm run cf:dns
  ```
- بعد اكتمال النشر، افتح `https://technolabs.online` و `https://technolabs.online/api/health` للتأكد من عمل الشهادة الخضراء (`HTTPS`) والاتصال بقاعدة البيانات بنجاح.

