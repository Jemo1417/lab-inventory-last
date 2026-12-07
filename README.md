# TechnoLabs — Clinical Laboratory Operations, Quality KPIs & Inventory PWA

Production-ready full-stack repository for **TechnoLabs** (`technolabs.online`), engineered for automated GitHub → Cloudflare Pages & Edge Functions deployment with Cloudflare D1 SQL and KV state synchronization.

---

## Repository Architecture

```text
.
├── .github/workflows/
│   ├── deploy-cloudflare.yml     # Automated build, test, D1 migrate, Pages deploy & DNS/SSL sync
│   └── ci.yml                    # PR validation & isolated Cloudflare Pages preview deployments
├── functions/api/                # Cloudflare Pages Functions edge backend (/api/*)
│   ├── health.ts                 # Edge health & binding status probe
│   ├── worker.ts                 # Real-time KV/D1 state sync, delta patches & Gemini AI endpoints
│   ├── chat.ts                   # Server-side clinical AI assistant proxy
│   ├── admin/                    # Admin governance & recovery endpoints
│   ├── broadcast/                # Shift handover & broadcast messaging
│   ├── governance/               # Audit & RBAC controls
│   ├── inventory/                # Inventory & GS1 barcode routes
│   ├── sessions/                 # Staff session endpoints
│   └── whatsapp/                 # Shift & critical-result WhatsApp dispatch
├── public/
│   ├── CNAME                     # Custom domain declaration (technolabs.online)
│   ├── _routes.json              # Scopes Cloudflare Pages Functions exclusively to /api/*
│   ├── _headers                  # HSTS, security & PWA cache-control headers
│   ├── _redirects                # Clean routes (/technolabs, /lot, /kpi)
│   └── technolabs/               # Core clinical HTML/JS/CSS modules (v3.5, Lot-to-Lot v2.5, Quality KPIs)
├── scripts/
│   ├── build-technolabs-css.mjs  # Compiles TechnoLabs clinical stylesheet
│   ├── configure-cloudflare-dns.mjs # Idempotent CNAME, Custom Domain & Full Strict SSL configurator
│   ├── verify-cloudflare-config.mjs # Pre-deploy configuration validator (`npm run cf:verify`)
│   └── sync-github.sh            # Verified GitHub push helper (`main` branch)
├── server/                       # Node.js Express backend modules & automated unit tests
├── src/                          # React + Vite + Tailwind + Recharts frontend workspace
├── server.ts                     # Express + Vite server entry point (local/full-stack)
├── worker.js                     # Standalone Cloudflare Worker fallback
├── wrangler.toml                 # Cloudflare Pages, KV (`TECHNOLAB_KV`) & D1 (`DB`) configuration
├── schema.sql                    # Cloudflare D1 SQL schema
├── .node-version                 # Pins Node.js 22 for Cloudflare Pages builds
├── .env.example                  # Documented environment variable template (no secrets)
└── CLOUDFLARE_DEPLOYMENT.md      # Complete DNS, SSL/TLS & CI/CD runbook
```

---

## Quick Start

```bash
npm install
cp .env.example .env
npm run dev
```

### Verification & Build Scripts

```bash
npm run cf:verify      # Validate wrangler.toml, _routes.json, _headers, _redirects, workflows
npm run lint           # TypeScript strict typecheck (tsc --noEmit)
npm test               # Full automated unit test suite
npm run build          # Build TechnoLabs CSS + Vite production bundle into dist/
npm run cf:d1:migrate  # Apply schema.sql to remote Cloudflare D1 (technolabs_db)
npm run cf:dns         # Sync technolabs.online & www CNAMEs + Full (Strict) SSL
npm run cf:deploy      # Manual direct deploy to Cloudflare Pages
```

---

## GitHub Actions & Cloudflare Pages Setup

1. **Configure GitHub Repository Secrets** (*Settings → Secrets and variables → Actions*):
   - Required: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_ZONE_ID`
   - Optional (auto-synced to Cloudflare Pages on deploy): `GEMINI_API_KEY`, `ADMIN_RECOVERY_KEY`, `RESEND_API_KEY`, `WHATSAPP_API_TOKEN`, `VITE_GOOGLE_MAPS_API_KEY`
2. **Push to GitHub (`main` branch)**:
   ```bash
   bash scripts/sync-github.sh https://github.com/<your-org>/<your-repo>.git "Deploy TechnoLabs"
   ```
3. **Custom Domain Mapping (`technolabs.online`)**:
   - Proxied `CNAME` `@` → `technolabs-online.pages.dev`
   - Proxied `CNAME` `www` → `technolabs-online.pages.dev`
   - SSL/TLS mode: **Full (strict)** with **Always Use HTTPS** enabled (preserves all iCloud/Resend `MX`, `TXT`, and `DKIM` records).

See [`CLOUDFLARE_DEPLOYMENT.md`](./CLOUDFLARE_DEPLOYMENT.md) for the complete deployment and troubleshooting guide.
