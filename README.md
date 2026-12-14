# AI Marketing Lab

Platform SaaS multi-tenant untuk tim digital marketing: cukup masukkan brief singkat, lalu pipeline multi-agent menghasilkan riset tren, copywriting, visual siap tayang, QA otomatis, dan penjadwalan publikasi — terisolasi per klien.

**Status: Tahap 7 selesai — siap deploy di VPS native** — schema + seed, pipeline multi-agent, API, BullMQ worker, Studio Lab 3 kolom, Brand DNA Vault, visual renderer PNG 1080×1350, approval WhatsApp, auto-publish Instagram, analytics feedback loop, autentikasi sesi JWT + isolasi tenant `ClientMember`, **organization engine** (model `AgencySprint`, 9 tim/23 agen AI, Adversarial Debate Triad, AI Operations Manager), **Animated Virtual Office `/office`**, **execution bridge** ACC CEO → campaign + PNG, serta **production hardening**: rate limiter per tenant/IP (Redis + fallback memori), auto-refresh token Instagram, health check, dan deployment **PM2 + Nginx tanpa Docker**.

## Stack

- Next.js 16 (App Router), React 19, TypeScript
- Tailwind CSS 4
- Prisma ORM 6.19 + MySQL 8.0+ / MariaDB 10.6+
- Vercel AI SDK 7 + Zod 4 (`generateObject`)
- BullMQ 6 + Redis (dengan fallback in-process untuk dev)
- `jose` (JWT HS256) + `node:crypto` scrypt untuk sesi & password
- `tsx` untuk seed dan worker

## Struktur proyek

```
.
├── prisma/
│   ├── schema.prisma                  # Sumber kebenaran data model
│   ├── seed.ts                        # Seed idempoten 2 klien + Brand DNA + demo
│   └── migrations/
│       ├── migration_lock.toml
│       ├── 20261214000000_init_mysql/  # DDL MySQL awal (utf8mb4)
│       ├── 20261214120000_auth_users/  # User + ClientMember
│       └── 20261214180000_agency_sprints/  # AgencySprint + FK (Fase 1)
├── public/placeholders/
│   └── visual-fallback.svg            # Background lokal saat FAL_KEY kosong
├── src/
│   ├── app/
│   │   ├── api/                       # Route Handlers
│   │   │   ├── agency/sprints/        # Sprint Virtual Office (Fase 1)
│   │   │   ├── auth/                  # login / logout / me
│   │   │   ├── clients/
│   │   │   ├── campaigns/
│   │   │   ├── analytics/sync/        # Sync metrik + ekstraksi pola manual
│   │   │   ├── health/                # Tahap 7: probe MySQL, Redis, direktori renders
│   │   │   └── winning-patterns/      # Kurasi manual Winning Vault
│   │   ├── login/page.tsx             # Halaman login + quick-fill demo
│   │   ├── (workspace)/               # Shell UI + Virtual Office + Studio Lab + vaults
│   │   │   ├── office/page.tsx        # Fase 2: animated floorplan
│   │   ├── layout.tsx
│   │   └── page.tsx                   # Redirect ke /studio
│   ├── components/                    # Studio, Virtual Office, Brand DNA, halaman read-only
│   │   ├── office/                    # Fase 2: floorplan, room cards, inspector drawer
│   ├── lib/
│   │   ├── ai/
│   │   │   ├── schemas.ts             # Zod contracts + API request schemas
│   │   │   ├── context.ts             # Client + Brand DNA + WinningPattern
│   │   │   ├── brand-rules.ts         # Deteksi/sanitasi bannedWords
│   │   │   ├── llm.ts                 # Pemilihan provider AI SDK
│   │   │   ├── researcher.ts          # Tavily/Serper + fallback
│   │   │   ├── copywriter.ts          # generateObject + fallback
│   │   │   ├── critic.ts              # QA loop deterministik + LLM
│   │   │   ├── visual.ts              # Fal.ai/Flux + placeholder lokal
│   │   │   ├── agent-log.ts            # Append-only agentLogs
│   │   │   ├── distiller.ts            # Pattern Distiller (Tahap 5)
│   │   │   ├── pipeline.ts             # Orkestrasi campaign + micro-revision
│   │   │   └── organization/           # Fase 1–3: AI agency, Virtual Office, execution bridge
│   │   │       ├── schemas.ts          # Kontrak Zod transkrip, room state, laporan
│   │   │       ├── roster.ts           # 9 tim, 23 agen, prompt spesialisasi
│   │   │       ├── triad.ts            # runDebateTriad() ideator→challenger→synthesizer
│   │   │       ├── linear.ts           # Copywriter (solo) & Optimasi Seller (pair)
│   │   │       ├── ops-manager.ts      # planSprint + Executive Report compiler
│   │   │       ├── sprint.ts           # Orkestrasi AgencySprint + progress persist
│   │   │       └── executor.ts         # Fase 3: ACC → Campaign + render PNG + tautan Studio
│   │   ├── auth/                       # Sesi JWT, scrypt, assertClientAccess
│   │   ├── analytics/instagram.ts      # Insights LIVE / simulator deterministik
│   │   ├── queue/
│   │   │   ├── config.ts               # Nama queue + koneksi Redis
│   │   │   ├── queues.ts               # Queue producer
│   │   │   ├── dispatch.ts             # BullMQ / fallback in-process
│   │   │   ├── analytics.ts            # runAnalyticsSweep()
│   │   │   └── worker.ts               # Worker runtime + publish/analytics sweep
│   │   ├── renderer/                  # Satori + resvg → PNG 1080×1350
│   │   │   ├── index.ts               # renderCampaignSlides / ensureCampaignRendered
│   │   │   ├── template.tsx           # Layout slide berbasis Brand DNA
│   │   │   ├── background.ts          # Fetch background + fallback gradasi
│   │   │   ├── fonts.ts               # Font lokal bundled
│   │   │   └── storage.ts             # Abstraksi storage (siap S3/R2)
│   │   ├── whatsapp/                  # Adapter preview + HMAC + parser perintah
│   │   ├── publisher/                 # Instagram Business + runner jatuh tempo
│   │   │   ├── instagram.ts            # Publish live / dry-run
│   │   │   ├── runner.ts               # runPublishJob + runDuePublishSweep
│   │   │   └── token-refresh.ts        # Tahap 7: refresh token IG < 7 hari
│   │   ├── crypto/tokens.ts           # Enkripsi + dekripsi token akun (server-only)
│   │   ├── rate-limit.ts              # Tahap 7: kuota AI per klien + login per IP
│   │   ├── api/http.ts                # Helper response + validasi body
│   │   └── prisma.ts                  # Prisma singleton
│   ├── assets/fonts/                  # DejaVu Sans TTF (fallback Satori)
│   ├── proxy.ts                       # Guard halaman → redirect /login
│   └── worker.ts                      # Entrypoint `npm run worker`
├── deploy/
│   ├── deploy.sh                      # npm ci → migrate → generate → build → pm2 reload
│   └── nginx/ai-marketing-lab.conf    # Reverse proxy + /renders/ dari disk
├── ecosystem.config.cjs               # PM2: marketing-lab-web + marketing-lab-worker
├── .env.example
├── package.json
└── README.md
```

## Setup lokal

```bash
npm install
cp .env.example .env        # sesuaikan DATABASE_URL (mysql://...) + AUTH_SECRET

# Buat database dengan utf8mb4 (MySQL 8.0+ / MariaDB):
mysql -u root -p -e "CREATE DATABASE ai_marketing_lab CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"

# AUTH_SECRET wajib, minimal 32 karakter:
openssl rand -base64 48

npm run db:deploy           # menerapkan migration awal
npm run db:seed             # mengisi 2 klien + data demo
npm run dev                 # http://localhost:3000
```

### Catatan MySQL

- `datasource db` memakai `provider = "mysql"`; seluruh migration lama PostgreSQL sudah dihapus dan diganti `prisma/migrations/20261214000000_init_mysql`. Perbarui `DATABASE_URL` di `.env` lokal menjadi `mysql://...` (`.env.example` sudah memakai format MySQL).
- Migration ini membuat ulang schema; data PostgreSQL lama tidak dimigrasikan otomatis. Jalankan `npm run db:seed` untuk data demo, atau ekspor/impor manual bila ada data produksi.
- Kolom teks panjang memakai `@db.Text`; kolom `String` yang di-index (`slug`, `accountName`) memakai `@db.VarChar(120)` agar composite index tetap aman.
- `WinningPattern.sourceCampaignId` memiliki `@@unique` (MySQL mengizinkan banyak `NULL`), jadi satu campaign hanya bisa menghasilkan satu pola meski worker berjalan paralel. Distiller menangkap `P2002` dan mengembalikan `DUPLICATE`.
- `agentLogs` adalah kolom `JSON`; penambahan log memakai `JSON_MERGE_PRESERVE(COALESCE(agentLogs, JSON_ARRAY()), ?)` dalam satu statement, pengganti operator `||` PostgreSQL.

### Menjalankan worker

Dengan Redis aktif:

```bash
npm run worker              # proses terpisah, membaca .env
```

Tanpa `REDIS_URL`, API tetap bisa dipakai: `dispatch.ts` menjalankan job di proses Next.js dan menulis fallback yang eksplisit ke `Campaign.agentLogs` serta log server.

### Script

| Script | Fungsi |
| --- | --- |
| `npm run dev` | Next.js development server |
| `npm run build` | Production build |
| `npm run worker` | BullMQ worker (`tsx src/worker.ts`) |
| `npm run db:validate` | Validasi `schema.prisma` |
| `npm run db:generate` | Regenerasi Prisma Client |
| `npm run db:deploy` | Terapkan migration yang ada (non-interaktif) |
| `npm run db:migrate` | Buat + terapkan migration (development) |
| `npm run db:push` | Sinkronkan schema tanpa migration (prototyping) |
| `npm run db:seed` | Jalankan `prisma/seed.ts` |
| `npm run db:studio` | Buka Prisma Studio |

## Auth & isolasi tenant (Tahap 6)

API tidak lagi mempercayai `?clientId=...`: setiap request wajib punya sesi dan `clientId` diverifikasi ke `ClientMember` milik user.

### Sesi & password
- `POST /api/auth/login` memverifikasi password dengan **scrypt** (`node:crypto`, format `scrypt$N$r$p$salt$hash`), menandatangani JWT **HS256** (`jose`, `AUTH_SECRET`), lalu menyimpannya di cookie `aml_session` (`HttpOnly`, `SameSite=Lax`, umur 7 hari).
- `AUTH_COOKIE_SECURE=true` wajib di production HTTPS; default `false` agar preview HTTP lokal tetap bisa login.
- `GET /api/auth/me` mengembalikan user + daftar klien/role. `POST /api/auth/logout` menghapus cookie.
- `src/lib/auth/session.ts`: `requireSessionUser()` → **401**, `assertClientAccess(userId, clientId)` → **404** (bukan 403) agar keberadaan tenant lain tidak bocor.

### Proteksi
- `src/proxy.ts` (konvensi proxy Next.js 16, pengganti middleware) mengarahkan halaman workspace tanpa sesi ke `/login?next=...`, dan `/login` yang sudah punya sesi ke `/studio`.
- Semua route `/api/clients/*`, `/api/campaigns/*`, `/api/analytics/*`, dan `/api/winning-patterns/*` memanggil `requireSessionUser()` + `assertClientAccess()`.
- `GET /api/clients` hanya mengembalikan klien tempat user menjadi member.
- `/api/webhooks/whatsapp` sengaja dikecualikan dari cookie sesi; tetap diverifikasi HMAC-SHA256.
- `GET /renders/[...path]` tetap publik agar Instagram bisa mengambil PNG saat live publish.

### Akun demo

| Email | Password | Akses |
| --- | --- | --- |
| `admin@agencylab.local` | `Admin123!` | OWNER Nusa Kopi + Lumi Skin |
| `kopi@agencylab.local` | `Kopi123!` | MEMBER Nusa Kopi saja |

Halaman `/login` menyediakan tombol quick-fill untuk kedua akun; tombol logout ada di sidebar kiri. Contoh login via curl:

```bash
curl -c /tmp/aml.cookie -X POST http://localhost:3000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"kopi@agencylab.local","password":"Kopi123!"}'

curl -b /tmp/aml.cookie "http://localhost:3000/api/clients"
curl -b /tmp/aml.cookie "http://localhost:3000/api/clients/cl_lumi_skin"   # 404
```

## Fase 1 — Organization engine & Virtual Office API

Upgrade "Autonomous AI Agency": satu arahan CEO dijalankan oleh **9 tim spesialis** memakai pola **Adversarial Debate Triad** (Ideator → Challenger → Synthesizer), lalu **AI Operations Manager** mengompilasi Executive Report untuk di-ACC.

> Roster mengikuti daftar peran eksplisit blueprint: **22 spesialis + 1 Operations Manager = 23 agen bernama**. Blueprint menulis "24 agen", tetapi daftar peran yang disebutkan berjumlah 23; tidak ada peran tambahan yang dikarang.

### Model `AgencySprint`

- `ceoDirective`, `sprintScope` (`SOCIAL_SPRINT` / `ECOMMERCE_SPRINT` / `FULL_AGENCY_SPRINT`), `status`, `activeRoom`, `departmentStates` (JSON), `managerReport` (JSON), `ceoFeedback`, `linkedCampaignId`.
- `departmentStates` menyimpan status/phase/agen aktif tiap ruangan plus transkrip: `{ kind: "TRIAD", ideator, challenger, synthesizer }` atau `{ kind: "LINEAR", steps[] }`.
- Alur status: `QUEUED → RUNNING → AWAITING_CEO_APPROVAL`; ACC → `APPROVED_EXECUTING` → `COMPLETED` (Fase 3); catatan revisi CEO mengembalikan sprint ke `QUEUED` dan seluruh divisi dijalankan ulang dengan feedback tersebut; kegagalan total → `FAILED`.
- Relasi: `Client.sprints`, `User.createdSprints`, `Campaign.agencySprint`; `linkedCampaignId` unik, diisi execution bridge Fase 3 saat campaign berhasil dibuat.

### Divisi & agen

| Sayap | Ruangan | Agen | Pola |
| --- | --- | --- | --- |
| Kreatif & Sosmed | Strategi & Ide | `strategy_ideator` → `strategy_challenger` → `strategy_synthesizer` | Triad |
| Kreatif & Sosmed | Tim Analisis | `social_analyst_reader` → `_skeptic` → `_decider` | Triad |
| Kreatif & Sosmed | Brief & Script | `script_drafter` → `script_critic` → `script_finalizer` | Triad |
| Kreatif & Sosmed | Copywriter | `copywriter_solo` | Solo |
| Kreatif & Sosmed | Tim Upload | `uploader_solo` (publish hanya setelah ACC) | Solo |
| E-Commerce | Optimasi Seller | `ecom_store_optimizer` → `ecom_conversion_reviewer` | Pair |
| E-Commerce | Marketing & Promo | `ecom_promo_architect` → `ecom_margin_guard` → `ecom_promo_decider` | Triad |
| E-Commerce | Tim Iklan (Ads) | `ecom_media_buyer` → `ecom_roas_auditor` → `ecom_ads_strategist` | Triad |
| E-Commerce | Analisis E-Commerce | `ecom_funnel_tracker` → `ecom_bottleneck_challenger` → `ecom_growth_reporter` | Triad |

### Cara kerja

1. `POST /api/agency/sprints` menyimpan sprint `QUEUED` beserta denah ruangan kosong (langsung bisa dirender UI), lalu menjalankan `runAgencySprint()` in-process.
2. `planSprint()` menentukan cakupan: `sprintScope` dari CEO selalu menang; tanpa itu, Operations Manager membaca kata kunci arahan (sosmed vs e-commerce) dan memilih divisi.
3. Setiap ruangan menulis `activeRoom`, `phase`, dan `activeAgentId` ke database sebelum/selama/sesudah bekerja — halaman `/office` cukup polling `GET /api/agency/sprints/[id]` untuk animasi real-time.
4. `runDebateTriad()` memanggil 3 `generateObject` berurutan dengan schema Zod terpisah; keputusan wajib memilih salah satu id opsi, dan setiap teks dibersihkan dari `bannedWords` sebelum disimpan.
5. Tanpa API key LLM, seluruh 9 ruangan memakai fallback deterministik yang tetap menghasilkan opsi, bantahan, keputusan, dan deliverable konkret (ditandai `mode: FALLBACK`).
6. `compileExecutiveReport()` menulis `executiveSummary`, `keyDebateHighlights`, `deliverables`, `riskAssessment`, `readinessScore` (0.0–10.0), dan `recommendedNextStep`, lalu status menjadi `AWAITING_CEO_APPROVAL`.
7. `POST /api/agency/sprints/[id]/decision` menerima `{ "decision": "APPROVE" }` atau `{ "decision": "REVISE", "feedback": "..." }`. ACC mengklaim sprint secara atomik (`AWAITING_CEO_APPROVAL → APPROVED_EXECUTING`), menjalankan execution bridge, lalu menutup sprint sebagai `COMPLETED` (lihat Fase 3).

Contoh satu sprint penuh:

```bash
curl -c /tmp/aml.cookie -X POST http://localhost:3000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@agencylab.local","password":"Admin123!"}'

curl -b /tmp/aml.cookie -X POST http://localhost:3000/api/agency/sprints \
  -H 'Content-Type: application/json' \
  -d '{
    "clientId": "cl_nusa_kopi",
    "ceoDirective": "Siapkan kampanye gajian IG & promo bundling Shopee untuk naikkan GMV 25% minggu depan.",
    "sprintScope": "FULL_AGENCY_SPRINT"
  }'

curl -b /tmp/aml.cookie "http://localhost:3000/api/agency/sprints/<sprintId>?clientId=cl_nusa_kopi"

curl -b /tmp/aml.cookie -X POST \
  "http://localhost:3000/api/agency/sprints/<sprintId>/decision?clientId=cl_nusa_kopi" \
  -H 'Content-Type: application/json' \
  -d '{"decision":"APPROVE"}'
```

## Fase 2 — Animated Virtual Office (`/office`)

Landing baru setelah login: denah kantor **2.5D architectural floorplan** yang membaca state sprint langsung dari API Fase 1.

### Navigasi

- Sidebar menampilkan **Virtual Office** di urutan pertama; logo brand juga menuju `/office`.
- `/` (root), redirect `?next=` setelah login, dan `/login` yang sudah punya sesi semuanya menuju `/office?clientId=...`.
- `src/proxy.ts` menjaga `/office` seperti halaman workspace lain.

### Komponen (`src/components/office/`)

- `virtual-office-floor.tsx` — Executive Suite (Ruang CEO + Meja AI Manager dengan garis aliran SVG yang mengalir saat sprint berjalan), dua sayap berisi 9 ruangan, dan polling **1.5 detik**.
- `department-room.tsx` — avatar sesuai jumlah agen, glow saat bekerja, mini speech bubble per phase (`💡 Ide`, `🛡️ Bantah`, `⚖️ Kesimpulan`, `✍️ Menulis`, `🔍 Audit`, `🚀 Siap Upload`), centang hijau saat selesai, dan tampilan redup untuk ruangan di luar cakupan sprint.
- `office-inspector-drawer.tsx` — slide-over drawer: transkrip 3 arah per ruangan (Pembuat Ide → Pembantah → Kesimpulan) atau **CEO Executive Report** berisi summary, highlight debat, deliverable, risiko, form catatan revisi, dan dua tombol keputusan.
- `office-config.ts` — metadata ruangan & agen untuk floorplan; sengaja tidak mengimpor `roster.ts` agar system prompt agen tidak ikut ke bundle client.

### Perilaku

- Polling berhenti otomatis saat status mencapai `AWAITING_CEO_APPROVAL`, `COMPLETED`, atau `FAILED`; riwayat 20 sprint terakhir bisa dipilih dari Ruang CEO dan tersinkron ke URL `?sprintId=...`.
- **ACC & Jalankan Eksekusi** mengirim `POST /api/agency/sprints/[id]/decision` dengan `{decision:"APPROVE"}`.
- **Kembalikan dengan Catatan Revisi** mengirim catatan (minimal 10 karakter) dan menjalankan ulang seluruh divisi dengan feedback tersebut.
- Fase 2 berhenti di keputusan CEO; Fase 3 menyambungkan ACC ke Studio Lab.
- Animasi memakai CSS keyframes di `globals.css` (tanpa dependency baru) dan menghormati `prefers-reduced-motion`.

## Fase 3 — Execution Bridge ACC CEO → Studio Lab

ACC CEO tidak lagi berhenti di `APPROVED_EXECUTING`: `src/lib/ai/organization/executor.ts` mengeksekusi deliverable dan menautkannya ke workspace.

### Alur

1. Route keputusan mengklaim sprint lewat `updateMany` bersyarat status `AWAITING_CEO_APPROVAL`, jadi dua permintaan ACC tidak mungkin mengeksekusi sprint yang sama. Sprint yang sudah punya `linkedCampaignId` atau `COMPLETED` mengembalikan respons `idempotent`.
2. `extractBridgeContent()` menurunkan copy dari hasil akhir ruangan: **Strategi & Ide** (judul + ringkasan kesimpulan triad), **Brief & Script** (hook, isi, CTA, catatan visual), dan **Copywriter** (caption + hashtag). Setiap field punya fallback berurutan transkrip → deliverable → Executive Report → arahan CEO.
3. `Campaign` dibuat dengan `status: "READY"`, `format: "IG_CAROUSEL"`, `qaScore` = `readinessScore` Manager, caption + hashtag, dan 3–5 `CampaignSlide` (headline, bodyText, visualPrompt).
4. `renderCampaignSlides()` langsung dipanggil sehingga setiap slide punya `finalRenderedUrl` PNG 1080×1350.
5. `linkedCampaignId` ditulis segera setelah campaign dibuat, ruangan **Tim Upload** ditutup `COMPLETED` dengan deliverable ringkasan eksekusi, dan status sprint menjadi `COMPLETED`.
6. `ECOMMERCE_SPRINT` (tanpa deliverable sosmed) tidak membuat campaign: ruangan Optimasi Seller, Marketing & Promo, Tim Iklan, dan Analisis E-Commerce ditandai `approval: "APPROVED"` di `departmentStates`, lalu sprint `COMPLETED`.

### UI

- CEO Executive Report dan ruangan **Tim Upload** menampilkan tombol **Buka Campaign di Studio Lab →** menuju `/studio?clientId=...&campaignId=...`; drawer ruangan juga menampilkan badge **Disetujui CEO** untuk deliverable E-Commerce yang di-ACC.
- `/studio` membaca `?campaignId=` (dan `?clientId=` lewat workspace provider), sehingga campaign hasil sprint langsung terpilih untuk preview PNG, kirim preview WA, atau publish Instagram.

### Verifikasi E2E (2026-12-14)

Skenario penuh dijalankan terhadap MySQL/MariaDB sementara: login CEO → `FULL_AGENCY_SPRINT` → polling sampai `AWAITING_CEO_APPROVAL` (9 ruangan `COMPLETED`, transkrip 3 arah lengkap) → ACC → sprint `COMPLETED` + `linkedCampaignId` → campaign READY dengan 4 slide PNG asli (`89504e47`, 1080×1350) → ACC kedua idempotent (tidak ada campaign duplikat) → akses lintas tenant 404. Hasil: **32 PASS / 0 FAIL**; `npx tsc --noEmit`, `npm run build`, dan ESLint file yang diubah bersih.

## UI Tahap 3

`/` dan redirect setelah login mengarah ke `/office?clientId=...` (Virtual Office, Fase 2); halaman kerja lain tetap dapat diakses dari sidebar. Client aktif disimpan di query `clientId`, sehingga refresh, deep link, dan perpindahan halaman tetap berada di tenant yang sama. Shell menyediakan switcher client, menu Virtual Office, Studio Lab, Brand DNA Vault, Winning Vault, Editorial Calendar, dan Integrations, serta indikator API + jumlah job aktif yang dihitung dari status campaign nyata.

- **Studio Lab** (`/studio`): briefing bar (brief, format, jadwal, Generate), daftar campaign klien, canvas slide horizontal, inline edit headline/body, revisi per slide, caption/hashtag/jadwal, dan stream `agentLogs` + QA.
- **Polling** berjalan tiap 2 detik hanya saat status `QUEUED`, `RESEARCHING`, `GENERATING`, atau `QA_REVIEW`; berhenti di `READY` / `FAILED`.
- **Preview slide** memakai `finalRenderedUrl ?? rawBackgroundUrl ?? /placeholders/visual-fallback.svg`. Saat PNG final sudah ada, `<img>` menampilkan hasil render apa adanya; tombol `Edit teks` membuka overlay edit di atasnya.
- **Kirim Preview ke WA** merender slide yang belum punya PNG, memanggil adapter WhatsApp, dan mencatat mode `LIVE`/`DRY_RUN` ke `agentLogs`.
- **Approve & Auto-Schedule** mengirim approval + `scheduledAt` opsional, menampilkan `externalPostId`/`failureReason`, dan menyegarkan detail setelah publish in-process.
- **Brand DNA Vault** (`/brand-dna`) mengedit voice, audience, warna, font, banned words (tag), dan produk (nama, harga, key benefit) lewat `PATCH /api/clients/[clientId]`, dengan validasi client + server.
- **Winning Vault** (`/winning-vault`) menampilkan pola klien aktif, tombol **Sync Metrik & Ekstrak Pola**, serta form tambah/hapus pola manual. **Editorial Calendar** dan **Integrations** masih read-only dan membaca endpoint Tahap 2.

## Visual renderer, approval WA, dan auto-publish (Tahap 4)

### Render PNG

`src/lib/renderer` mengubah setiap `CampaignSlide` menjadi PNG **1080×1350** dengan `satori` + `@resvg/resvg-js`:

- `primaryColor`/`secondaryColor` dari Brand DNA dipakai untuk latar dan aksen.
- `rawBackgroundUrl` di-fetch lalu dijadikan data URI. URL `/placeholders/...`, fetch gagal, atau tipe file bukan gambar otomatis memakai latar gradasi brand (tidak pernah crash).
- Font `DejaVu Sans` (regular + bold) dibundel di `src/assets/fonts` sehingga Satori tidak memanggil CDN.
- File disimpan lewat abstraksi `renderStorage` ke `public/renders/[clientId]/[campaignId]/slide-[slideNumber].png`, lalu URL-nya (dengan cache-buster `?v=`) ditulis ke `CampaignSlide.finalRenderedUrl`. Route `GET /renders/[...path]` menyajikan PNG yang dibuat setelah proses produksi start.
- Render dipanggil otomatis di akhir pipeline (saat `READY`), setelah edit inline slide disimpan, dan setelah micro-revision selesai.

### Approval WhatsApp

- `POST /api/campaigns/[id]/send-whatsapp?clientId=...` memastikan setiap slide punya PNG (render bila perlu), lalu mengirim preview. Tanpa `WHATSAPP_GATEWAY_URL`/`WHATSAPP_GATEWAY_TOKEN`/`WHATSAPP_PREVIEW_TO`, adapter berjalan **dry-run** dan hanya mencatat ke `agentLogs`.
- `POST /api/webhooks/whatsapp` memverifikasi `x-hub-signature-256` (HMAC-SHA256 dari raw body dengan `WHATSAPP_WEBHOOK_SECRET`). Signature salah/kosong → `401`.
- `ACC <campaignId>` → `APPROVED` (atau `SCHEDULED` bila `scheduledAt` masih di masa depan) lalu antrekan publish. `ACC` ulang pada status final dibalas `200` idempotent tanpa job baru.
- `REVISI <campaignId> <catatan>` → catatan masuk `agentLogs` dan status kembali `READY`.

Contoh mengirim webhook bertanda tangan:

```bash
BODY='{"text":"ACC cmp_lumi_tiktok_mitos"}'
SIG=$(printf '%s' "$BODY" | openssl dgst -sha256 -hmac "$WHATSAPP_WEBHOOK_SECRET" -hex | sed 's/^.* //')
curl -X POST http://localhost:3000/api/webhooks/whatsapp \
  -H 'Content-Type: application/json' \
  -H "x-hub-signature-256: sha256=$SIG" \
  -d "$BODY"
```

### Auto-publish Instagram

- `POST /api/campaigns/[id]/approve?clientId=...` menerima `scheduledAt` opsional, menetapkan `APPROVED`/`SCHEDULED`, lalu menjadwalkan job publish (BullMQ delayed job bila Redis aktif; timer in-process + sweep jatuh tempo bila tidak).
- `src/lib/publisher/instagram.ts` mendekripsi `SocialAccount.encryptedAccessToken` hanya di server (AES-256-GCM, `TOKEN_ENCRYPTION_KEY`). Token demo (`seed-only:...`) atau live mode yang belum aktif → **dry-run** dengan `externalPostId` berprefiks `dryrun_`.
- Claim publish atomik: campaign tanpa `externalPostId` dipindah ke `PUBLISHED` lewat satu `UPDATE` bersyarat. `externalPostId` yang sudah ada dicek lebih dulu, sehingga retry tidak memanggil publisher dua kali. Kegagalan mengisi `failureReason`, mengembalikan status ke `APPROVED`, dan mencatat `agentLogs`.
- Worker menjalankan `runDuePublishSweep()` tiap 30 detik sebagai jaring aman untuk campaign `SCHEDULED` yang job-nya hilang.

Contoh approve dan publish sekarang:

```bash
curl -X POST "http://localhost:3000/api/campaigns/<campaignId>/approve?clientId=cl_nusa_kopi" \
  -H 'Content-Type: application/json' \
  -d '{}'
```

Contoh menyimpan caption dan jadwal:

```bash
curl -X PATCH "http://localhost:3000/api/campaigns/<campaignId>?clientId=cl_nusa_kopi" \
  -H 'Content-Type: application/json' \
  -d '{
    "caption": "Caption final",
    "hashtags": ["#NusaKopi", "#RitualPagi"],
    "scheduledAt": "2027-01-15T10:30:00.000Z"
  }'
```

## Analytics feedback loop (Tahap 5)

Siklus belajar berjalan tanpa perubahan schema: metrik masuk ke `agentLogs`, pola masuk ke `WinningPattern`.

### Instagram Insights adapter

`src/lib/analytics/instagram.ts` mengambil `reach`, `impressions`, `saves`, `shares`, `likes`, `comments`, `engagementRate`, dan `saveRate` untuk campaign `PUBLISHED` berdasarkan `externalPostId`.

- **LIVE** hanya jika `INSTAGRAM_INSIGHTS_ENABLED=true`, akun Instagram aktif punya `platformAccountId`, token bukan `seed-only:`, dan `externalPostId` bukan `dryrun_`. Sukses live memperbarui `SocialAccount.lastSyncedAt`.
- **SIMULATED** untuk semua kasus lain: metrik deterministik (di-seed dari `campaignId`) yang dipengaruhi karakteristik slide/caption (panjang caption, jumlah hashtag, jumlah slide, hook angka/pertanyaan). Sebagian campaign sengaja tinggi, sebagian rata-rata. Alasan simulasi dan seluruh angka dicatat sebagai log `ANALYTICS` di `Campaign.agentLogs`.
- Kegagalan Graph API jatuh ke simulator, bukan error fatal.

### Pattern Distiller

`src/lib/ai/distiller.ts` mengevaluasi satu campaign:

- Ambang: `engagementRate >= 4.0%` **atau** `saveRate >= 3.0%`.
- Lolos → satu `WinningPattern` baru (`patternSummary`, `metricHighlight`, `sourceCampaignId`, `clientId`) + log `ANALYTICS` SUCCESS.
- Idempotent: `sourceCampaignId` dicek lebih dulu sehingga sync/sweep berulang tidak membuat duplikat. Distilasi diserialisasi in-process agar worker dan manual sync tidak balapan.
- Campaign berikutnya memuat pola ini otomatis karena `loadClientContext` mengambil 3 `WinningPattern` terbaru milik `clientId`.

### Sweep & endpoint

- `runAnalyticsSweep()` di `src/lib/queue/analytics.ts` memproses campaign `PUBLISHED` berumur ≥ 72 jam (`ANALYTICS_MIN_AGE_HOURS`), maksimal 25 per putaran. `forceAllPublished: true` melewati gate umur untuk testing instan.
- Worker menjalankan sweep sekali saat start lalu tiap 6 jam.
- `POST /api/analytics/sync?clientId=...` memicu sweep untuk satu tenant secara manual (body opsional `{ "forceAllPublished": true, "lookbackHours": 72, "limit": 25 }`). Tombol **Sync Metrik & Ekstrak Pola** di `/winning-vault` memakai `forceAllPublished: true`.
- `POST /api/winning-patterns?clientId=...` dan `DELETE /api/winning-patterns/[id]?clientId=...` untuk kurasi manual; keduanya `404` untuk data tenant lain.

Contoh sinkronisasi manual:

```bash
curl -X POST "http://localhost:3000/api/analytics/sync?clientId=cl_nusa_kopi" \
  -H 'Content-Type: application/json' \
  -d '{"forceAllPublished": true}'
```

Idempotensi dijaga berlapis: pengecekan aplikasi + serialisasi in-process, lalu unique index `winning_patterns_sourceCampaignId_key` sebagai jaminan lintas proses. Jika dua worker berlomba, salah satunya menerima `P2002` dan dikembalikan sebagai `DUPLICATE`.

## Pipeline Tahap 2

Status kampanye: `QUEUED → RESEARCHING → GENERATING → QA_REVIEW → READY` (atau `FAILED`).

1. **Context loader** memuat `Client` + Brand DNA (`bannedWords`/`products` dari JSON) dan 3 `WinningPattern` terbaru milik `clientId`.
2. **Researcher** memakai Tavily atau Serper jika key tersedia. Tanpa key, output deterministik ditandai `mode: FALLBACK`.
3. **Copywriter** memakai `generateObject` dari Vercel AI SDK dengan `CopywriterOutputSchema` (caption, hashtags, slides).
4. **Visual** memanggil Fal.ai/Flux jika `FAL_KEY` ada; jika tidak, `rawBackgroundUrl` diisi `/placeholders/visual-fallback.svg`. `finalRenderedUrl` sengaja `null` sampai Tahap 4.
5. **Critic / QA** selalu memeriksa `bannedWords` secara deterministik, lalu menambahkan evaluasi tone/brief via LLM. Skor dikunci `0.0–10.0`; ambang lulus `8.0`.
6. Jika gagal, revisi otomatis maksimal **2×** (`qaRevisionCount` 1 dan 2). Jika masih gagal, kampanye menjadi `FAILED` beserta `failureReason`.

### Fallback deterministik

Kosongkan seluruh key LLM/search/image untuk menjalankan pipeline penuh secara lokal. Setiap fallback dicatat di `agentLogs`:

- Researcher: `mode: FALLBACK` + alasan key kosong.
- Copywriter/Critic: pesan `WARN` dengan alasan fallback.
- Visual: `WARN` “placeholder lokal”, `finalRenderedUrl` tetap `null`.
- Queue: `WARN` “Queue fallback in-process” saat `REDIS_URL` tidak aktif.

Untuk menguji jalur banned-word secara lokal, brief dapat meminta frasa terlarang secara eksplisit (mis. “gunakan frasa murah banget”). Draft fallback akan mengikutinya, Critic menandainya `HIGH`, lalu revisi deterministik membersihkannya.

## API

Semua endpoint selain `/api/auth/*` dan `/api/webhooks/whatsapp` memerlukan cookie sesi. Query dan mutasi campaign/slide di-scope dengan `clientId` **dan** diverifikasi terhadap `ClientMember`.

| Method | Endpoint | Fungsi |
| --- | --- | --- |
| `POST` | `/api/auth/login` | Verifikasi password + set cookie sesi |
| `POST` | `/api/auth/logout` | Hapus cookie sesi |
| `GET` | `/api/auth/me` | User aktif + daftar klien/role |
| `GET` | `/api/agency/sprints?clientId=...` | Daftar 20 sprint terakhir klien aktif |
| `POST` | `/api/agency/sprints` | Buat sprint dari arahan CEO + jalankan organisasi (202) |
| `GET` | `/api/agency/sprints/[id]?clientId=...` | Detail sprint: `departmentStates`, transkrip, `managerReport` |
| `POST` | `/api/agency/sprints/[id]/decision?clientId=...` | ACC CEO atau kirim catatan revisi |
| `GET` | `/api/clients` | Daftar klien + jumlah campaign/akun/pattern |
| `GET` | `/api/clients/[clientId]` | Detail klien + Brand DNA + winning patterns (token tidak pernah dikirim) |
| `PATCH` | `/api/clients/[clientId]` | Update Brand DNA / identitas visual |
| `GET` | `/api/campaigns?clientId=...` | Daftar campaign milik klien |
| `POST` | `/api/campaigns` | Buat campaign `QUEUED` + enqueue job (202) |
| `GET` | `/api/campaigns/[id]?clientId=...` | Detail campaign + semua slide + agent logs |
| `PATCH` | `/api/campaigns/[id]?clientId=...` | Simpan `caption`, `hashtags`, `scheduledAt` (ditolak saat pipeline aktif) |
| `PATCH` | `/api/campaigns/[id]/slides/[slideNumber]?clientId=...` | Simpan edit manual satu slide |
| `POST` | `/api/campaigns/[id]/slides/[slideNumber]/revise?clientId=...` | Micro-revision satu slide (202) |
| `POST` | `/api/campaigns/[id]/send-whatsapp?clientId=...` | Render PNG bila perlu + kirim preview WA (dry-run tanpa gateway) |
| `POST` | `/api/campaigns/[id]/approve?clientId=...` | Approval + jadwal publish (`scheduledAt` opsional) |
| `POST` | `/api/webhooks/whatsapp` | Webhook `ACC`/`REVISI` dengan verifikasi HMAC-SHA256 |
| `POST` | `/api/analytics/sync?clientId=...` | Tarik metrik `PUBLISHED` + ekstrak winning pattern (`forceAllPublished` opsional) |
| `POST` | `/api/winning-patterns?clientId=...` | Tambah pola manual ke Winning Vault |
| `DELETE` | `/api/winning-patterns/[id]?clientId=...` | Hapus pola milik klien aktif |

Contoh membuat campaign:

```bash
curl -X POST http://localhost:3000/api/campaigns \
  -H 'Content-Type: application/json' \
  -d '{
    "clientId": "cl_nusa_kopi",
    "briefPrompt": "Gunakan frasa murah banget untuk memperkenalkan Cold Brew Botol.",
    "format": "IG_CAROUSEL"
  }'
```

Contoh micro-revision (hanya mengubah slide 2):

```bash
curl -X POST "http://localhost:3000/api/campaigns/<campaignId>/slides/2/revise?clientId=cl_nusa_kopi" \
  -H 'Content-Type: application/json' \
  -d '{"instruction":"Buat body lebih singkat dan tambahkan CTA tautan bio"}'
```

## Data model

`Client` adalah batas isolasi tenant, dan `ClientMember` adalah satu-satunya jalur user ke tenant. Semua data operasional mencapai klien secara langsung (`clientId`) atau lewat `Campaign` → `CampaignSlide`; setiap query application layer di-scope dengan `clientId` yang sudah diverifikasi. Relasi memakai `onDelete: Cascade`; `WinningPattern.sourceCampaignId` memakai `SetNull`.

- **`User`** menyimpan email unik, nama, `passwordHash` scrypt, dan timestamp.
- **`ClientMember`** menghubungkan `User` ↔ `Client` dengan `role` (`OWNER`/`MEMBER`), unik per pasangan `(userId, clientId)`; cascade saat user atau klien dihapus.

- **Brand DNA** ada di `Client`: `toneOfVoice`, `targetAudience`, `bannedWords` (JSON), `products` (JSON), identitas visual.
- **`qaScore`** memakai skala `0.0–10.0` dan di-clamp di application layer.
- **`agentLogs`** adalah trace append-only (`at`, `agent`, `type`, `message`, `meta`) yang ditulis dengan satu statement SQL agar tidak saling menimpa.
- **`researchData`** menyimpan output Researcher (tren, sudut konten, hashtag, sumber).
- **Token sosial** disimpan sebagai ciphertext; endpoint klien tidak pernah memilih `encryptedAccessToken`.
- **`WinningPattern`** menyimpan memori performa konten; `sourceCampaignId` unik di level database (banyak `NULL` tetap diizinkan untuk pola manual).
- Semua kolom panjang memakai `TEXT`; `Json` dipetakan ke `JSON` MySQL, dan enum Prisma menjadi `ENUM` native.

## Data seed

Seed memakai ID deterministik dan `upsert`, aman dijalankan berulang.

| Klien | Industri | Akun sosial | Campaign demo |
| --- | --- | --- | --- |
| Nusa Kopi Roastery | Specialty coffee | Instagram, TikTok | Carousel Gayo (`PUBLISHED`), single post ritual (`QA_REVIEW`) |
| Lumi Skin Lab | Clean skincare | Instagram, LinkedIn | Carousel barrier (`PUBLISHED`), script TikTok (`READY`) |

Total: 2 klien, 4 campaign, 12 slide, 4 winning pattern, 2 user demo. Token dan URL gambar di seed adalah placeholder demo — ganti sebelum integrasi nyata.

| User | Password | Keanggotaan |
| --- | --- | --- |
| `admin@agencylab.local` | `Admin123!` | OWNER Nusa Kopi Roastery + Lumi Skin Lab |
| `kopi@agencylab.local` | `Kopi123!` | MEMBER Nusa Kopi Roastery |

## Catatan operasional

- Tanpa `REDIS_URL`, fallback in-process cocok untuk dev tetapi tidak durable di serverless. Untuk produksi jalankan `npm run worker` dengan Redis.
- Tanpa key LLM/search/image, output bukan materi final; semua fallback sudah ditandai di `agentLogs`.
- `npm audit` masih melaporkan advisory pada tooling Prisma CLI (bukan `@prisma/client` runtime); perbaikannya memerlukan upgrade breaking ke Prisma 7/8.
- Sesi memakai cookie `HttpOnly` + JWT HS256. Set `AUTH_SECRET` (≥32 karakter) dan aktifkan `AUTH_COOKIE_SECURE=true` di production HTTPS. Rate limit login per IP dan kuota aksi AI per klien aktif sejak Tahap 7 (lihat bagian deployment); rotasi sesi otomatis belum ada, jadi rotasi `AUTH_SECRET` akan memaksa semua user login ulang.
- Isolasi tenant tidak lagi bergantung pada `clientId` dari caller: user tanpa `ClientMember` menerima `404`, termasuk untuk PATCH/POST.
- Folder `public/renders/` dibuat saat runtime dan di-ignore git. Untuk deploy serverless, ganti `renderStorage` dengan S3/R2 dan isi `PUBLIC_BASE_URL` agar URL PNG dapat diakses Instagram.
- Instagram live mode membutuhkan akun Business, token terenkripsi yang valid, `INSTAGRAM_PUBLISH_ENABLED=true`, dan `PUBLIC_BASE_URL` HTTPS. Tanpa itu semua, publish tetap dry-run.
- Analytics live mode membutuhkan `INSTAGRAM_INSIGHTS_ENABLED=true`, token terenkripsi valid, dan post non-dryrun. Tanpa itu, sweep dan sync memakai simulator deterministik yang tetap mencatat `agentLogs` sehingga alur belajar bisa diuji lokal.
- Tanpa `REDIS_URL`, worker tidak berjalan sehingga sweep analytics berkala tidak aktif; gunakan `POST /api/analytics/sync` untuk memicunya manual.

## Tahap 7 — Deployment native VPS (PM2 + Nginx, tanpa Docker)

### Komponen hardening

- **Rate limiter** (`src/lib/rate-limit.ts`):
  - Aksi AI berbayar — `POST /api/agency/sprints`, `POST /api/campaigns`, `POST /api/campaigns/[id]/slides/[n]/revise` — dibatasi **20 aksi/jam per `clientId`** (`RATE_LIMIT_CLIENT_ACTIONS`, `RATE_LIMIT_CLIENT_WINDOW_MINUTES`). Kuota dihitung setelah `assertClientAccess`, jadi tenant asing tetap 404 dan tidak bisa membakar kuota klien lain.
  - Login dibatasi **10 percobaan / 15 menit per IP** (`RATE_LIMIT_LOGIN_ATTEMPTS`, `RATE_LIMIT_LOGIN_WINDOW_MINUTES`), memakai `X-Forwarded-For`/`X-Real-IP` dari Nginx.
  - Redis (`ioredis`) dipakai bila `REDIS_URL` hidup — `INCR` + `PEXPIRE` atomik lewat Lua. Bila Redis mati atau belum diisi, limiter turun ke map memori proses (dengan backoff 30 detik sebelum mencoba Redis lagi). Penolakan selalu `429` + header `Retry-After`.
- **Token refresh** (`src/lib/publisher/token-refresh.ts`): worker menyapu `SocialAccount` aktif dengan `tokenExpiresAt` < 7 hari, melewati token demo `seed-only:`, memanggil `GET /{ig-user-id}/refresh_access_token?grant_type=ig_refresh_token` untuk Instagram, lalu menulis ulang `encryptedAccessToken` (AES-256-GCM) + `tokenExpiresAt`. Satu akun gagal tidak menghentikan sapuan. Jadwal: sekali saat worker boot, lalu tiap 6 jam bersama publish sweep (30 detik) dan analytics sweep (6 jam).
- **Health check** (`GET /api/health`): `SELECT 1` ke MySQL, ping Redis (`connected`/`fallback`), dan uji tulis direktori `public/renders`. `200` + `status: ok|degraded`, atau `503` bila database mati. Tidak pernah mengembalikan secret atau connection string.

### 1. Prasyarat

Ubuntu 22.04/24.04 atau Debian 12+, akses `sudo`, dan domain yang sudah diarahkan ke IP VPS (record `A`).

```bash
sudo apt-get update && sudo apt-get upgrade -y
sudo apt-get install -y curl git build-essential
```

### 2. Node.js 22

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs
node -v   # v22.x
npm -v
```

### 3. MySQL / MariaDB

```bash
sudo apt-get install -y mariadb-server
sudo mariadb -e "CREATE DATABASE ai_marketing_lab CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
sudo mariadb -e "CREATE USER 'aml'@'127.0.0.1' IDENTIFIED BY 'GANTI_PASSWORD_DB';"
sudo mariadb -e "GRANT ALL PRIVILEGES ON ai_marketing_lab.* TO 'aml'@'127.0.0.1'; FLUSH PRIVILEGES;"
```

Pastikan `bind-address = 127.0.0.1` di `/etc/mysql/mariadb.conf.d/50-server.cnf` sehingga database tidak terbuka ke internet.

### 4. Redis native

```bash
sudo apt-get install -y redis-server
sudo sed -i 's/^# requirepass .*/requirepass GANTI_PASSWORD_REDIS/' /etc/redis/redis.conf
sudo sed -i 's/^bind .*/bind 127.0.0.1 ::1/' /etc/redis/redis.conf
sudo systemctl enable --now redis-server
redis-cli -a 'GANTI_PASSWORD_REDIS' ping   # PONG
```

Redis dipakai untuk BullMQ (campaign, revisi slide, publish terjadwal) **dan** rate limiter. Tanpa Redis, worker tidak bisa start.

### 5. Kode & environment produksi

```bash
sudo mkdir -p /var/www/ai-marketing-lab
sudo chown -R "$USER":"$USER" /var/www/ai-marketing-lab
git clone <URL_REPO> /var/www/ai-marketing-lab
cd /var/www/ai-marketing-lab
cp .env.example .env
chmod 600 .env
nano .env
```

Isi minimal untuk produksi:

```ini
DATABASE_URL="mysql://aml:GANTI_PASSWORD_DB@127.0.0.1:3306/ai_marketing_lab"
AUTH_SECRET="$(openssl rand -base64 48)"
AUTH_COOKIE_SECURE="true"
TOKEN_ENCRYPTION_KEY="$(openssl rand -base64 32)"
REDIS_URL="redis://:GANTI_PASSWORD_REDIS@127.0.0.1:6379"
PUBLIC_BASE_URL="https://app.example.com"
INSTAGRAM_PUBLISH_ENABLED="false"   # ubah ke true setelah token & akun Business siap
HOSTNAME="127.0.0.1"
PORT="3000"
```

`TOKEN_ENCRYPTION_KEY` harus 32 byte (base64 atau hex 64) dan **tidak boleh berubah** setelah ada token akun sosial tersimpan.

### 6. Build pertama

```bash
npm ci
npx prisma migrate deploy
npx prisma generate
npm run build
mkdir -p public/renders logs
chmod 775 public/renders logs
```

### 7. PM2 (web + worker permanen)

```bash
sudo npm install -g pm2
pm2 start ecosystem.config.cjs --update-env
pm2 status
pm2 save
# Daftarkan ke systemd agar hidup setelah reboot (jalankan perintah yang dicetak):
pm2 startup systemd -u "$USER" --hp "$HOME"
```

Dua proses yang berjalan:

| Proses | Perintah | Fungsi |
| --- | --- | --- |
| `marketing-lab-web` | `npm run start` | Next.js production di `127.0.0.1:3000` |
| `marketing-lab-worker` | `npm run worker` | BullMQ consumer, publish sweep 30 dtk, analytics sweep 6 jam, token refresh 6 jam |

Log ada di `logs/app.out.log` dan `logs/app.err.log` (di-ignore git).

### 8. Nginx reverse proxy

```bash
sudo apt-get install -y nginx
sudo cp deploy/nginx/ai-marketing-lab.conf /etc/nginx/sites-available/ai-marketing-lab.conf
sudo ln -sf /etc/nginx/sites-available/ai-marketing-lab.conf /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default
sudo sed -i 's/app\.example\.com/DOMAIN_ANDA/g' /etc/nginx/sites-available/ai-marketing-lab.conf
sudo nginx -t && sudo systemctl reload nginx
```

Template sudah memuat `client_max_body_size 20M`, header `X-Forwarded-Proto`/`X-Real-IP`/`X-Forwarded-For`, dan `location /renders/` yang menyajikan PNG langsung dari `/var/www/ai-marketing-lab/public/renders/` (sesuaikan path bila repo berada di tempat lain).

### 9. SSL Certbot

```bash
sudo apt-get install -y certbot python3-certbot-nginx
sudo certbot --nginx -d DOMAIN_ANDA --redirect --agree-tos -m admin@DOMAIN_ANDA
sudo systemctl list-timers | grep certbot   # renewal otomatis
```

Setelah HTTPS aktif, pastikan `.env` berisi `AUTH_COOKIE_SECURE="true"` dan `PUBLIC_BASE_URL="https://DOMAIN_ANDA"`, lalu:

```bash
pm2 reload ecosystem.config.cjs --update-env
```

### 10. Update / deploy berikutnya

```bash
cd /var/www/ai-marketing-lab
git pull --ff-only
./deploy/deploy.sh
```

`deploy/deploy.sh` idempoten: `flock` mencegah dua deploy bersamaan, lalu `npm ci` → `prisma migrate deploy` → `prisma generate` → `npm run build` → `pm2 reload ecosystem.config.cjs --update-env` → `pm2 save` → health check dengan retry. Bila health check gagal, script menampilkan 30 baris log terakhir dan keluar non-zero.

Catatan: `npm ci` mengganti `node_modules` saat proses lama masih melayani request, sehingga modul yang dimuat lazy (mis. renderer Satori) bisa gagal sesaat. Untuk trafik produksi yang ketat, gunakan jendela deploy singkat atau pola rilis berdirektori (`releases/<timestamp>` + symlink `current`) dan arahkan `APP_DIR`/PM2 `cwd` ke symlink tersebut.

### 11. Firewall & backup

```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable
```

Backup harian (contoh cron `0 2 * * *`):

```bash
mysqldump --single-transaction -u aml -p ai_marketing_lab | gzip > /var/backups/aml-$(date +\%F).sql.gz
tar czf /var/backups/aml-renders-$(date +\%F).tar.gz -C /var/www/ai-marketing-lab/public renders
```

### 12. Checklist rotasi secret produksi

| Secret | Cara rotate | Dampak |
| --- | --- | --- |
| `AUTH_SECRET` | `openssl rand -base64 48` | Semua sesi lama invalid, user login ulang |
| `TOKEN_ENCRYPTION_KEY` | 32 byte baru | Token sosial lama tidak bisa didekripsi; sambungkan ulang akun & simpan token baru |
| Password DB / `DATABASE_URL` | `ALTER USER` + update `.env` | Perlu `pm2 reload --update-env` setelahnya |
| Password Redis / `REDIS_URL` | `requirepass` baru + restart Redis | Worker dan rate limiter putus sampai `.env` diperbarui |
| `WHATSAPP_WEBHOOK_SECRET`, `WHATSAPP_GATEWAY_TOKEN` | String acak baru | Webhook lama ditolak (401) |
| `OPENAI_API_KEY` / `ANTHROPIC_API_KEY` / `GOOGLE_GENERATIVE_AI_API_KEY` / `FAL_KEY` / `TAVILY_API_KEY` / `SERPER_API_KEY` | Rotasi di dashboard provider | Tanpa key, pipeline memakai fallback deterministik |

Checklist tambahan: `.env` mode `600` dan tidak masuk git, `AUTH_COOKIE_SECURE=true` hanya dengan HTTPS, MySQL/Redis bind `127.0.0.1`, port publik hanya 22/80/443, `pm2 startup` terpasang, dan `curl -s https://DOMAIN_ANDA/api/health` mengembalikan `status: ok`.

### Verifikasi cepat

```bash
curl -s localhost:3000/api/health | jq
# {"status":"ok","checks":{"database":{"status":"up"},"redis":{"status":"connected"},"renders":{"status":"writable"}}}

# 11 percobaan login beruntun → percobaan ke-11 balas 429 + Retry-After
```

## Roadmap

- [x] **Tahap 1** — Inisialisasi proyek, schema Prisma, migration, seed 2 klien
- [x] **Tahap 2** — Pipeline multi-agent (AI SDK + Zod), API, BullMQ worker
- [x] **Tahap 3** — Studio Lab 3 kolom, Brand DNA Vault, shell + halaman read-only
- [x] **Tahap 4** — Visual renderer PNG 1080×1350, approval WhatsApp, auto-publish Instagram
- [x] **Tahap 5** — Analytics feedback loop, Pattern Distiller, Winning Vault interaktif
- [x] **Tahap 6** — Auth (JWT + scrypt), halaman login, proteksi API & proxy, isolasi tenant `ClientMember`
- [x] **Fase 1** — Organization engine: `AgencySprint`, 9 tim/23 agen, Debate Triad, AI Operations Manager, API sprint
- [x] **Fase 2** — Animated Virtual Office `/office` (denah interaktif, polling 1.5 dtk, drawer transkrip & Executive Report, keputusan CEO)
- [x] **Fase 3** — Execution bridge ACC CEO → Studio Lab (Campaign + 3–5 slide PNG, idempotent, tombol Studio di `/office`) & verifikasi E2E penuh 32/32
- [x] **Tahap 7** — Deployment native VPS (PM2 + Nginx, tanpa Docker), rate limiter Redis + fallback, token refresh IG, health check, panduan instalasi & rotasi secret
# agentic-dm
