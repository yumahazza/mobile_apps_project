# LabMate (PPK — Presensi Praktikum)

Aplikasi mobile dan web manajemen praktikum kampus berbasis **Expo (React Native + Expo Router + React Native Web)**, **Firebase (Auth, Firestore, Cloud Functions Gen 2, FCM)**, **AI (Gemini & Model Sentimen EDOM Lokal)**, serta **Midtrans Sandbox Payment Gateway**.

Branch rilis final Sprint 1–4: **`finishing-finalll`**

---

## Ringkasan Fitur (Sprint 1–4)

| Sprint | Cakupan Fitur Utama |
| --- | --- |
| **Sprint 1** | Autentikasi Firebase (Login/Register), Role-Based Access Control (RBAC) 3 peran (`praktikan`, `asprak`, `aslab`), profil pengguna, dan navigasi terpisah per peran. |
| **Sprint 2** | Manajemen jadwal praktikum, presensi berbasis validasi GPS/Geofencing & kode sesi, riwayat kehadiran, dan sinkronisasi status kehadiran real-time di Firestore. |
| **Sprint 3** | Pengajuan izin praktikum & validasi AI (Gemini + fallback heuristik lokal), kuesioner EDOM dengan analisis sentimen lokal (`ai/model-edom.json`), serta sistem notifikasi & push notification FCM (`onFineCreated`, `onAttendanceStatusChanged`, dll.). |
| **Sprint 4** | Master data multi-laboratorium, mata kuliah, kelas, kebijakan presensi global (`app_settings/attendance_policy`), import CSV massal, manajemen denda & dashboard keuangan Aslab, peta lokasi laboratorium (OpenStreetMap/Leaflet), serta pembayaran denda **Midtrans Sandbox** (Snap Checkout, idempotency, webhook verification, dan sinkronisasi status pembayaran). |

---

## Prasyarat Sistem

| Komponen | Versi yang Didukung |
| --- | --- |
| **Node.js (Root / Expo)** | `>= 24.12.0` (mengikuti `engines.node` di `package.json`) |
| **Node.js (Cloud Functions)** | `20` (runtime Firebase Cloud Functions Gen 2 di `functions/package.json`) |
| **npm** | Bundled bersama Node.js (gunakan `npm ci` untuk instalasi deterministik) |
| **Git** | Versi terbaru |
| **Java (JDK)** | Opsional, hanya untuk menjalankan **Firebase Emulator Suite** lokal (JDK 21+ untuk `firebase-tools@15+`, atau JDK 17 dengan `npx firebase-tools@13.35.1`) |
| **EAS CLI** | `npx eas-cli@latest` (untuk cloud build APK Android tanpa perlu Android Studio lokal) |

---

## Quick Start (Clone & Jalankan Lokal)

```bash
# 1. Clone repository pada branch final
git clone -b finishing-finalll https://github.com/yumahazza/mobile_apps_project.git
cd mobile_apps_project

# 2. Install dependency frontend (root) dan backend (functions)
npm ci
cd functions && npm ci && cd ..

# 3. Salin template environment (JANGAN commit file .env asli)
cp .env.example .env
cp functions/.env.example functions/.env
```

> **Windows PowerShell**: Jika perintah `cp` atau `npm` terkendala execution policy, gunakan `Copy-Item .env.example .env` dan `npm.cmd ci` / `npx.cmd`.

### Menjalankan Aplikasi

```bash
# Jalankan Expo Dev Server (Android / iOS / Web)
npx expo start

# Jalankan langsung di Web Browser (http://localhost:8081)
npx expo start --web

# Build static web production bundle
npx expo export --platform web
```

Untuk panduan lengkap konfigurasi Firebase, Midtrans Sandbox Secrets, Firebase Emulator, AI fallback, dan build Android APK, baca:

- **[Panduan Setup & Instalasi Lengkap (`docs/SETUP_AND_INSTALLATION.md`)](./docs/SETUP_AND_INSTALLATION.md)**
- **[Referensi Environment Variables & Secrets (`docs/ENVIRONMENT_CONFIGURATION.md`)](./docs/ENVIRONMENT_CONFIGURATION.md)**

---

## Pengujian & Verifikasi Kualitas

Seluruh perintah berikut dapat dijalankan langsung setelah `npm ci` di root dan `functions/`:

```bash
# TypeScript typecheck & ESLint
npm run typecheck
npm run lint

# Suite unit & integrasi utama (10 suite)
npm run test:all

# Suite khusus Midtrans Sandbox Payment Gateway (11 skenario)
npm run test:payments

# Suite regresi Sprint 3 (Notifikasi, AI & EDOM)
node src/tests/fritzSprint3Runner.js
node src/tests/lintangSprint3Runner.js

# Suite UAT E2E Sprint 1–4 (44 assertion termasuk 76 unit check Fase 1)
node scripts/test-e2e-uat.js
```

---

## Keamanan & File yang Tidak Boleh Di-Commit

Repository ini menerapkan `.gitignore` ketat agar kredensial tidak pernah masuk ke GitHub. **Jangan pernah** menambahkan atau meng-commit:

- `.env`, `.env.*` (kecuali `.env.example`)
- `functions/.env`, `functions/.env.*` (kecuali `functions/.env.example`)
- `functions/.secret.local` atau file `*.secret*`
- `google-services.json` dan `android/app/google-services.json`
- `functions/serviceAccountKey.json` atau file `*firebase-adminsdk*.json`
- Keystore Android (`*.jks`, `*.keystore`, `*.p12`, `*.pem`, `*.key`)
- Midtrans Server Key (`SB-Mid-server-...` maupun `Mid-server-...`)

Gunakan **Firebase Functions Secrets** (`MIDTRANS_SERVER_KEY`) untuk konfigurasi Midtrans di server. Detail lengkap tersedia di [`docs/ENVIRONMENT_CONFIGURATION.md`](./docs/ENVIRONMENT_CONFIGURATION.md).

---

## Struktur Direktori Utama

```text
.
├── ai/                         # Model sentimen EDOM lokal (model-edom.json) & helper
├── docs/                       # Dokumentasi setup & environment publik
├── functions/                  # Firebase Cloud Functions Gen 2 & Midtrans payment backend
│   ├── index.js                # Cloud Functions entrypoint (secret binding MIDTRANS_SERVER_KEY)
│   ├── paymentGateway.js       # Client Midtrans Sandbox API (menolak production key)
│   ├── paymentHandlers.js      # Endpoint POST /payments/create, webhook, GET status
│   ├── aslabAdminHandlers.js   # API administrasi Aslab & manajemen denda/keuangan
│   └── worker.js               # Standalone HTTP server alternatif (Railway/Render/lokal)
├── scripts/                    # Script pengujian (UAT, payment, role, schema) & migrasi/seed
├── src/
│   ├── app/                    # Routing Expo Router
│   ├── compat/                 # Platform compatibility layer (Firebase Web vs Native)
│   ├── components/             # Komponen UI lintas platform (termasuk peta Leaflet/OSM)
│   ├── config/                 # Konfigurasi Firebase & endpoint backend
│   ├── hooks/                  # Custom hooks (auth, lokasi/geofencing, dll.)
│   ├── navigation/             # Navigator per role (Praktikan, Asprak, Aslab)
│   ├── screens/                # Layar Sprint 1–4
│   ├── services/               # Service Firestore, Payment, AI, Notifikasi, Export
│   └── tests/                  # Unit & regression test runners
├── firestore.rules             # Firestore Security Rules (RBAC ketat)
├── firebase.json               # Konfigurasi Firestore, Functions, dan Emulator
└── eas.json                    # Profil EAS Build (development, preview APK, production)
```
