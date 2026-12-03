# Konfigurasi Environment & Secrets — LabMate (PPK)

Dokumen ini merinci seluruh variabel environment frontend (`.env`), backend (`functions/.env`), dan **Firebase Functions Secrets** yang digunakan di seluruh kode LabMate Sprint 1–4.

---

## 1. Frontend Environment Variables (`.env`)

Salin dari [`.env.example`](../.env.example) menjadi `.env` di root project. Semua variabel di bawah ini menggunakan prefix `EXPO_PUBLIC_` sehingga dibundle ke aplikasi client.

### A. Firebase Client & Web Push

| Variabel | Status | Contoh / Default | Keterangan |
| --- | --- | --- | --- |
| `EXPO_PUBLIC_FIREBASE_API_KEY` | **Wajib (Cloud)** | `AIza...` *(Web API key dari Firebase Console)* | Web API key untuk SDK Firebase Web (`src/compat/firebase-app.web.ts`). Tidak diperlukan jika `EXPO_PUBLIC_FIREBASE_USE_EMULATOR=true`. |
| `EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN` | **Wajib (Cloud)** | `<project-id>.firebaseapp.com` | Auth domain Firebase Web. |
| `EXPO_PUBLIC_FIREBASE_PROJECT_ID` | **Wajib** | `<project-id>` atau `demo-labmate` | Project ID Firebase aktif; dipakai pula untuk menyusun default URL Cloud Functions `asia-southeast2`. |
| `EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET` | **Wajib (Cloud)** | `<project-id>.firebasestorage.app` | Storage bucket Firebase. |
| `EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` | **Wajib (Cloud)** | `123456789012` | Sender ID untuk Firebase Cloud Messaging. |
| `EXPO_PUBLIC_FIREBASE_APP_ID` | **Wajib (Cloud)** | `1:123...:web:abc...` | Web App ID dari Firebase Console. |
| `EXPO_PUBLIC_FIREBASE_MEASUREMENT_ID` | Opsional | `G-XXXXXXXXXX` | Firebase Analytics measurement ID (opsional). |
| `EXPO_PUBLIC_FIREBASE_VAPID_KEY` | Opsional | `B...` | Public Web Push VAPID key untuk FCM di browser web. |

### B. Backend API & Payment Endpoints

| Variabel | Status | Contoh / Default | Keterangan |
| --- | --- | --- | --- |
| `EXPO_PUBLIC_BACKEND_URL` | **Direkomendasikan** | `https://asia-southeast2-<project-id>.cloudfunctions.net` | Base URL HTTPS backend (Cloud Functions atau Railway/Render). |
| `EXPO_PUBLIC_API_BASE_URL` | Opsional | *(kosong)* | Override base URL API umum; jika kosong mengikuti `EXPO_PUBLIC_BACKEND_URL`. |
| `EXPO_PUBLIC_ATTENDANCE_API_URL` | Opsional | *(kosong)* | Override khusus endpoint API presensi/admin Aslab. |
| `EXPO_PUBLIC_PAYMENTS_API_URL` | Opsional | *(kosong)* | Override khusus endpoint API pembayaran Midtrans (`.../paymentsApi`). |

### C. Layanan AI (Opsional dengan Fallback Lokal)

| Variabel | Status | Contoh / Default | Keterangan |
| --- | --- | --- | --- |
| `EXPO_PUBLIC_AI_LEAVE_URL` | Opsional | *(kosong)* | URL proxy HTTPS untuk evaluasi surat/alasan izin praktikum. Jika kosong, fallback heuristik lokal aktif otomatis. |
| `EXPO_PUBLIC_AI_SENTIMENT_URL` | Opsional | *(kosong)* | URL proxy HTTPS untuk analisis sentimen EDOM. Jika kosong, model lokal [`ai/model-edom.json`](../ai/model-edom.json) dipakai otomatis. |
| `EXPO_PUBLIC_GEMINI_API_KEY` | Opsional (Dev saja) | *(kosong)* | Hanya untuk eksperimen lokal. **Jangan** masukkan key berbayar pada build publik; gunakan proxy server. |

### D. Mode Development Lokal & Firebase Emulator

| Variabel | Status | Contoh / Default | Keterangan |
| --- | --- | --- | --- |
| `EXPO_PUBLIC_USE_LOCAL_BACKEND` | Opsional | `false` | Set `true` agar client mengarah ke `EXPO_PUBLIC_LOCAL_BACKEND_URL` alih-alih backend cloud. |
| `EXPO_PUBLIC_LOCAL_BACKEND_URL` | Opsional | `http://127.0.0.1:5001/demo-labmate/asia-southeast2` | URL backend lokal (Firebase Functions Emulator atau `functions/worker.js` di `http://localhost:8080`). |
| `EXPO_PUBLIC_FIREBASE_USE_EMULATOR` | Opsional | `false` | Set `true` untuk menghubungkan Firebase Web Auth & Firestore SDK ke Emulator lokal. |
| `EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL` | Opsional | `http://127.0.0.1:9099` | Endpoint Auth Emulator. |
| `EXPO_PUBLIC_FIREBASE_FIRESTORE_EMULATOR_HOST` | Opsional | `127.0.0.1` | Host Firestore Emulator. |
| `EXPO_PUBLIC_FIREBASE_FIRESTORE_EMULATOR_PORT` | Opsional | `8080` | Port Firestore Emulator. |

---

## 2. Backend Secrets — Firebase Cloud Functions Gen 2 (`functions/index.js`)

Cloud Functions Gen 2 (`firebase-functions@^6.3.2`) mengikat rahasia server melalui `defineSecret('MIDTRANS_SERVER_KEY')`.

| Secret | Status | Format Valid | Cara Konfigurasi |
| --- | --- | --- | --- |
| `MIDTRANS_SERVER_KEY` | **Wajib untuk Pembayaran** | Harus diawali `SB-Mid-server-` (Sandbox only) | **Cloud**: `npx firebase functions:secrets:set MIDTRANS_SERVER_KEY`<br>**Local Emulator**: buat file `functions/.secret.local` (gitignored) berisi `MIDTRANS_SERVER_KEY=SB-Mid-server-...` |

> **Validasi Keamanan Otomatis**: `functions/paymentGateway.js` akan **menolak** setiap key production (`Mid-server-...` tanpa prefix `SB-`) serta selalu mengarahkan transaksi ke endpoint Midtrans Sandbox (`https://app.sandbox.midtrans.com` & `https://api.sandbox.midtrans.com`).

---

## 3. Backend Environment — Standalone Worker (`functions/worker.js`)

Digunakan **hanya** bila Anda menjalankan backend secara mandiri (`cd functions && npm run worker`) atau mendeploy ke Railway/Render. Salin dari [`functions/.env.example`](../functions/.env.example) menjadi `functions/.env`.

| Variabel | Status | Contoh / Default | Keterangan |
| --- | --- | --- | --- |
| `MIDTRANS_SERVER_KEY` | **Wajib** | `SB-Mid-server-...` | Midtrans Sandbox Server Key. |
| `MIDTRANS_IS_PRODUCTION` | Opsional | `false` | Harus tetap `false` untuk Sandbox. |
| `MIDTRANS_SNAP_BASE_URL` | Opsional | `https://app.sandbox.midtrans.com` | Base URL Snap Sandbox. |
| `MIDTRANS_API_BASE_URL` | Opsional | `https://api.sandbox.midtrans.com` | Base URL Core API Sandbox. |
| `MIDTRANS_HTTP_TIMEOUT_MS` | Opsional | `15000` | Timeout request HTTP ke Midtrans (milidetik). |
| `PAYMENT_SERVER_PORT` / `PORT` | Opsional | `8080` | Port HTTP server worker (`PORT` diprioritaskan pada platform PaaS). |
| `HOST` | Opsional | `0.0.0.0` | Interface bind HTTP server worker. |
| `CORS_ALLOWED_ORIGINS` | Opsional | `*` | Daftar origin CORS yang diizinkan (pisahkan dengan koma untuk produksi). |
| `GOOGLE_APPLICATION_CREDENTIALS` | **Wajib (Non-GCP)** | `C:\path\serviceAccountKey.json` | Path file JSON Firebase Admin Service Account (atau simpan lokal di `functions/serviceAccountKey.json`). |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Alternatif PaaS | `{"type":"service_account",...}` | Isi JSON service account satu baris untuk deployment Railway/Render. |

---

## 4. Batas Keamanan (Security Boundaries)

| Jenis Data | Boleh di GitHub? | Boleh di `EXPO_PUBLIC_*`? | Lokasi yang Benar |
| --- | --- | --- | --- |
| `.env.example` & `functions/.env.example` (placeholder) | **Ya** | — | Repository Git |
| Firebase Web Client Config (`API_KEY`, `PROJECT_ID`, dll.) | **Jangan** (simpan di `.env` lokal) | **Ya** | `.env` lokal (gitignored) |
| `google-services.json` | **Tidak** | Tidak relevan | Root / `android/app/` lokal atau EAS Secret |
| `MIDTRANS_SERVER_KEY` (`SB-Mid-server-...`) | **TIDAK PERNAH** | **TIDAK PERNAH** | Firebase Functions Secrets / `functions/.secret.local` (gitignored) |
| Firebase Admin Service Account (`*firebase-adminsdk*.json`) | **TIDAK PERNAH** | **TIDAK PERNAH** | `GOOGLE_APPLICATION_CREDENTIALS` / `functions/serviceAccountKey.json` (gitignored) |
| Keystore Signing Android (`*.jks`, `*.keystore`) | **TIDAK PERNAH** | **TIDAK PERNAH** | Lokal terenkripsi / EAS Credentials |

> **Peringatan Rotasi Key**: Jika suatu Server Key Midtrans Sandbox atau Service Account JSON pernah terbuka di chat, screenshot, atau log terminal, segera lakukan **Regenerate / Rotate Key** dari dashboard Midtrans Sandbox atau Google Cloud IAM dan perbarui secret menggunakan `firebase functions:secrets:set`.
