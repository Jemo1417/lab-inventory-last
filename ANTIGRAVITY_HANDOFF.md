# TechnoLabs Pro — Upgraded Mobile-First & Camera Vision Release (2026-12-07)

## What's New in This Release
- **Mobile-First Clinical Shell & PWA:**
  - Unified compact mobile header + native-style 5-slot `MobileBottomNav` (`src/components/MobileBottomNav.tsx`) with elevated center **Quick Barcode Scan** action & **More** Bottom Sheet (`src/lib/mobileNavigation.ts`).
  - Eliminated double headers & overlapping FABs via `tl-embedded` mode in `public/technolabs/index.html` and `lot_verification_app_v2.5.html`, restored compact mobile Shift Handover bar, and added iOS Safe Areas (`viewport-fit=cover`, `100dvh`, `16px` mobile inputs) + PWA App Shortcuts (`vite.config.ts`).
  - Converted Inventory table on mobile (`< md`) into glove-friendly **Smart Reagent Cards** (`44×44px` stock controls) + 2×2 KPI summary grid (`src/components/InventoryDashboard.tsx`).
  - Upgraded `BarcodeScannerModal`, `GeminiChatDrawer`, `WelcomeOverlay`, and `OfflineIndicator` to mobile Bottom Sheets, and code-split secondary React workspaces with `React.lazy`.
- **Upgraded Camera Reagent Recognition:**
  - Full HD (`1920×1080`) rear camera with continuous autofocus, hardware **Torch (Flashlight)** & **Zoom (`1x/1.5x/2x`)** toggles, live sharpness/lighting/glare HUD (`src/lib/reagentImageQuality.ts`), **3-frame burst capture** picking the sharpest frame + adaptive contrast stretch at `1440px / 0.90 JPEG` (`src/lib/reagentVisionClient.ts`), and haptic confirmation.
  - Upgraded Edge Vision prompt (`functions/api/worker.ts`) with ISO 15223-1 clinical label symbols (hourglass EXP vs factory MFG, boxed LOT/REF, thermometer, curved vials, R1/R2), flexible expiry normalization, and resilient `gemini-2.5-flash` 3rd fallback model.
- **Cloudflare Production Readiness:**
  - Fixed Cloudflare Worker Error `10021` (lazy ephemeral secret initialization in `functions/api/_governance.ts`).
  - Added `.npmrc` (`legacy-peer-deps=true`) + `react-is` dependency so GitHub Actions and Cloudflare Pages Git builds succeed cleanly on first try.
  - Configured real Cloudflare KV (`TECHNOLAB_KV`) & D1 (`technolabs_db`) bindings in `wrangler.toml`.

## Live & Deployment URLs
- **Primary Custom Domain (Cloudflare):** https://technolabs.online (and https://www.technolabs.online)
- **Cloudflare Pages Project:** `technolabs-online` (`technolabs-online-dwi.pages.dev`)
- **Cloudflare Edge API Worker:** `technolabs-api` (`https://technolabs.online/api/health`)

## GitHub → Cloudflare Pages Auto-Deploy Setup
1. Create a GitHub repository (e.g., `technolabs-online`) and push this folder to the `main` branch.
2. In **GitHub → Settings → Secrets and variables → Actions**, add:
   - `CLOUDFLARE_API_TOKEN` (scoped to Cloudflare Pages Edit + D1 Edit + Zone DNS Edit)
   - `CLOUDFLARE_ACCOUNT_ID` (`f520ddadd7bad8fc63f4bd070aee6f8c`)
   - `GEMINI_API_KEY` (required for Gemini Vision camera reagent recognition & AI chat)
3. Or connect the GitHub repo directly in **Cloudflare Dashboard → Workers & Pages → `technolabs-online` → Settings → Builds & deployments**:
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
   - **Root directory:** `/`

## Local Quick Start
```bash
cp .env.example .env
npm install
npm run lint
npm test
npm run cf:verify
npm run build
npm run dev
```
