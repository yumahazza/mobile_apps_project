# Panduan Setup & Instalasi — LabMate (PPK — Presensi Praktikum)

Dokumen ini dirancang agar siapa pun yang melakukan `git clone` pada branch `finishing-finalll` dapat memasang, mengonfigurasi, menguji, dan menjalankan **LabMate** secara penuh dan reproducible tanpa bergantung pada file lokal komputer developer sebelumnya.

---

## A. Persyaratan Awal (Prerequisites)

Pastikan perangkat Anda memiliki komponen berikut sebelum memulai:

1. **Node.js & npm**
   - **Frontend / Expo (root)**: Node.js **`>= 24.12.0`** (mengacu pada `engines.node` di `package.json` dan `eas.json`).
   - **Firebase Cloud Functions (`functions/`)**: Runtime target Node.js **`20`** (mengacu pada `functions/package.json`). Untuk pengujian unit/emulator lokal pada Node 24 tetap dapat dijalankan, tetapi saat deploy ke Firebase Cloud Functions, Google Cloud akan otomatis memakai runtime Node 20.
   - Cek versi lokal:
     ```bash
     node -v
     npm -v
     ```
2. **Git**
   - Cek versi: `git --version`
   - *Catatan Windows*: Jika `git clone` atau `git push` ke GitHub gagal timeout pada `schannel`, gunakan OpenSSL backend:
     ```bash
     git -c http.sslBackend=openssl clone -b finishing-finalll https://github.com/yumahazza/mobile_apps_project.git
     ```
3. **Expo CLI & EAS CLI**
   - Tidak perlu install global; cukup gunakan `npx expo <command>` dan `npx eas-cli@latest <command>`.
4. **Firebase CLI**
   - Dapat dijalankan via `npx firebase-tools` (atau install global `npm i -g firebase-tools`).
   - **Catatan Versi Java untuk Firebase Emulator**:
     - `firebase-tools@15+` mensyaratkan **JDK 21+**.
     - Jika mesin Anda menggunakan **JDK 17**, jalankan emulator dengan `npx firebase-tools@13.35.1`.
5. **Android Studio (Opsional)**
   - Diperlukan **hanya** jika ingin melakukan compile native Android lokal (`npx expo run:android`) atau memakai Android Emulator.
   - Jika tidak menginstall Android Studio, Anda tetap dapat membuat APK Android melalui cloud dengan **EAS Build** (`npx eas-cli@latest build -p android --profile preview`).

---

## B. Clone Repository & Install Dependencies

```bash
# 1. Clone branch rilis final
git clone -b finishing-finalll https://github.com/yumahazza/mobile_apps_project.git
cd mobile_apps_project

# 2. Install dependency frontend (deterministik dari package-lock.json)
npm ci

# 3. Install dependency backend Cloud Functions
cd functions
npm ci
cd ..
```

> **Windows PowerShell**: Jika kebijakan eksekusi script memblokir `npm.ps1` / `npx.ps1`, gunakan `npm.cmd` dan `npx.cmd`.

---

## C. Konfigurasi Firebase

Repository ini **tidak menyimpan** file kredensial Firebase (`google-services.json`, `.env`, maupun `serviceAccountKey.json`). Developer baru wajib menyiapkan proyek Firebase sendiri (atau meminta akses ke proyek tim).

### 1. Buat / Pilih Project Firebase

1. Buka [Firebase Console](https://console.firebase.google.com/) dan buat project baru (atau pilih project yang sudah ada).
2. Login lewat Firebase CLI dan hubungkan project lokal:
   ```bash
   npx firebase login
   npx firebase use --add
   ```
   *(Catatan: `.firebaserc` default merujuk ke project tim; untuk pengembangan mandiri, alihkan ke project ID milik Anda melalui `firebase use`.)*

### 2. Aktifkan Layanan di Firebase Console

- **Authentication**: Aktifkan provider **Email/Password**.
- **Cloud Firestore**: Buat database (disarankan region `asia-southeast2` / Jakarta agar satu wilayah dengan Cloud Functions).
- **Cloud Messaging (FCM)**: Aktifkan Cloud Messaging; untuk notifikasi Web, buat **Web Push Certificate (VAPID Key)** pada *Project Settings → Cloud Messaging → Web configuration*.
- **Cloud Functions (Blaze Plan)**: Diperlukan jika ingin deploy `functions/` ke cloud (tidak diperlukan jika hanya memakai **Firebase Emulator** lokal).

### 3. Deploy Firestore Security Rules

```bash
npx firebase deploy --only firestore:rules
```

File rules berada di [`firestore.rules`](../firestore.rules) dan menegakkan RBAC ketat untuk `praktikan`, `asprak`, dan `aslab`.

### 4. Konfigurasi Frontend Web & Android

1. **Web / Expo (`.env`)**:
   - Di Firebase Console → *Project Settings → General → Your apps*, daftarkan **Web App**.
   - Salin `.env.example` menjadi `.env`, lalu isi seluruh `EXPO_PUBLIC_FIREBASE_*` sesuai config Web App tersebut.
2. **Android Native (`google-services.json`)**:
   - Di Firebase Console → *Project Settings → General → Your apps*, daftarkan **Android App** dengan package name sesuai `app.json` (`com.ppk.presensipraktikum` atau sesuaikan di `app.json`).
   - Unduh `google-services.json` dan letakkan di root project (`./google-services.json`) serta `android/app/google-services.json` bila folder `android/` digunakan.
   - **JANGAN** commit `google-services.json` ke Git (sudah otomatis di-ignore di `.gitignore`).

### 5. Provisioning Role Awal & Kebijakan Presensi Global

Untuk project Firebase baru yang masih kosong, sediakan dokumen awal menggunakan script yang tersedia di `scripts/` (membutuhkan Firebase Admin credential melalui `GOOGLE_APPLICATION_CREDENTIALS` atau `functions/serviceAccountKey.json` lokal):

```bash
# Seed kebijakan presensi global (app_settings/attendance_policy)
node scripts/seed-global-attendance-policy.js

# Provisioning role user (praktikan / asprak / aslab)
node scripts/provision-user-role.js
```

---

## D. Konfigurasi AI (Gemini & Analisis Sentimen EDOM Lokal)

LabMate memiliki dua kemampuan AI yang tetap aman berjalan meskipun layanan eksternal tidak dikonfigurasi:

1. **Validasi Izin Praktikum (AI Leave Analysis)**:
   - Membaca `EXPO_PUBLIC_AI_LEAVE_URL` (endpoint proxy AI) atau `EXPO_PUBLIC_GEMINI_API_KEY` (opsional, hanya untuk uji coba lokal).
   - **Fallback Otomatis**: Jika keduanya kosong atau layanan AI sedang tidak dapat dijangkau, aplikasi secara otomatis menggunakan aturan fallback heuristik lokal tanpa crash.
2. **Analisis Sentimen EDOM Lokal**:
   - Menggunakan model lokal yang sudah tersedia di repository: [`ai/model-edom.json`](../ai/model-edom.json) dan [`ai/sentiment.js`](../ai/sentiment.js).
   - Mendukung override endpoint eksternal opsional melalui `EXPO_PUBLIC_AI_SENTIMENT_URL`, dengan fallback otomatis ke model lokal jika tidak diisi.

> **Praktik Keamanan Terbaik**: Jangan menempatkan API key berbayar dengan hak istimewa tinggi di variabel `EXPO_PUBLIC_*` pada build produksi. Gunakan proxy HTTPS backend bila memakai AI eksternal di produksi.

---

## E. Konfigurasi Midtrans Sandbox (Payment Gateway)

Integrasi pembayaran Sprint 4 (`functions/paymentGateway.js` & `functions/paymentHandlers.js`) **dikunci ke Midtrans Sandbox** dan secara eksplisit **menolak** Server Key Production (`Mid-server-*` tanpa prefix `SB-`).

### 1. Mendapatkan Sandbox Server Key

1. Daftar / login ke [Midtrans Sandbox Dashboard](https://dashboard.sandbox.midtrans.com/).
2. Pastikan mode di pojok kiri atas adalah **Sandbox**.
3. Masuk ke menu **Settings → Access Keys**, lalu salin **Server Key** (diawali `SB-Mid-server-...`).

### 2. Menyimpan Secret di Firebase Cloud Functions Gen 2

**JANGAN PERNAH** menaruh `MIDTRANS_SERVER_KEY` di `.env` frontend, source code, atau GitHub.

- **Untuk Deployment Cloud Functions (Staging/Dev Firebase)**:
  ```bash
  npx firebase functions:secrets:set MIDTRANS_SERVER_KEY
  # Paste nilai SB-Mid-server-... ketika diminta di terminal
  ```
  Setelah secret disimpan, deploy ulang fungsi pembayaran:
  ```bash
  npx firebase deploy --only functions:paymentsApi
  ```

- **Untuk Pengujian Lokal dengan Firebase Emulator**:
  Buat file **`functions/.secret.local`** (file ini sudah di-ignore di `.gitignore`):
  ```dotenv
  MIDTRANS_SERVER_KEY=SB-Mid-server-REPLACE_WITH_YOUR_SANDBOX_KEY
  ```
  Lalu jalankan Firebase Emulator. Cloud Functions Gen 2 (`defineSecret('MIDTRANS_SERVER_KEY')`) akan membaca secret tersebut otomatis dari `functions/.secret.local`.

### 3. Konfigurasi Webhook Notification URL

Di Midtrans Sandbox Dashboard → **Settings → Payment → Notification URL**:

- Isi **Payment Notification URL** dengan endpoint publik fungsi Anda:
  ```text
  https://asia-southeast2-<FIREBASE_PROJECT_ID>.cloudfunctions.net/paymentsApi/payments/webhook
  ```
- Saat pengujian lokal menggunakan Emulator, gunakan tunnel HTTPS sementara (seperti Cloudflare Tunnel atau ngrok) yang meneruskan ke `http://127.0.0.1:5001/<project-id>/asia-southeast2/paymentsApi/payments/webhook`, atau uji simulasi settlement melalui endpoint status/simulator.

### 4. Menguji Transaksi di Midtrans Sandbox Simulator

1. Login sebagai `praktikan` di aplikasi → buka menu **Denda** → pilih tagihan → klik **Bayar dengan Midtrans Sandbox**.
2. Halaman **Midtrans Snap Checkout** (`https://app.sandbox.midtrans.com/snap/v4/redirection/...`) akan terbuka.
3. Pilih metode pembayaran uji (misalnya **Virtual Account BCA / BNI / BRI** atau **QRIS**) untuk mendapatkan nomor VA / kode bayar.
4. Buka [Midtrans Sandbox Payment Simulator](https://simulator.sandbox.midtrans.com/), pilih metode yang sama, masukkan nomor VA, lalu selesaikan pembayaran simulasi.
5. Kembali ke aplikasi LabMate dan tekan **Perbarui Status** (atau tunggu webhook masuk) hingga status tagihan berubah menjadi **Lunas (`paid`)**.

---

## F. Menjalankan Aplikasi

### 1. Menjalankan Expo Dev Server

```bash
npx expo start
```

### 2. Menjalankan Aplikasi di Web Browser

```bash
npm run web
# atau:
npx expo start --web --port 8081
```

Buka `http://localhost:8081` di browser.

### 3. Membuat Build Static Web

```bash
npx expo export --platform web
```

Hasil bundle akan tersimpan di folder `dist/` (di-ignore Git).

### 4. Membuat Build Android APK via EAS Build

Aplikasi menggunakan modul native (`@react-native-firebase/*`, `expo-location`, `react-native-webview`), sehingga untuk perangkat Android fisik disarankan menggunakan **Development Build** atau **Preview APK** (bukan Expo Go):

```bash
# Login akun Expo / EAS
npx eas-cli@latest login

# Build Preview APK (internal distribution)
npx eas-cli@latest build --platform android --profile preview

# Atau Development Client APK
npx eas-cli@latest build --platform android --profile development
```

Profil build telah dikonfigurasi di [`eas.json`](../eas.json). Pastikan `google-services.json` lokal atau EAS File Secret sudah tersedia sebelum build.

### 5. Alternatif Backend Standalone Worker (`functions/worker.js`)

Jika ingin menjalankan backend pembayaran di luar Firebase Cloud Functions (misalnya lokal atau Railway/Render):

```bash
cd functions
# Pastikan functions/.env sudah diisi (salin dari functions/.env.example)
npm run worker
```

---

## G. Menjalankan Firebase Emulator Lokal (Direkomendasikan untuk QA)

Firebase Emulator memungkinkan Anda menguji Auth, Firestore + Security Rules, dan Cloud Functions (termasuk Midtrans Sandbox API) secara penuh tanpa menyentuh database cloud.

### 1. Start Emulator Suite

```bash
# Jika menggunakan JDK 21+:
npx firebase-tools emulators:start --only auth,firestore,functions --project demo-labmate

# Jika menggunakan JDK 17:
npx firebase-tools@13.35.1 emulators:start --only auth,firestore,functions --project demo-labmate
```

Port default (sesuai `firebase.json`):
- **Auth Emulator**: `127.0.0.1:9099`
- **Firestore Emulator**: `127.0.0.1:8080`
- **Functions Emulator**: `127.0.0.1:5001`
- **Emulator UI**: `http://127.0.0.1:4000`

### 2. Jalankan Expo Web Terhubung ke Emulator

Di terminal terpisah (contoh PowerShell Windows):

```powershell
$env:EXPO_PUBLIC_FIREBASE_USE_EMULATOR="true"
$env:EXPO_PUBLIC_FIREBASE_PROJECT_ID="demo-labmate"
$env:EXPO_PUBLIC_USE_LOCAL_BACKEND="true"
$env:EXPO_PUBLIC_LOCAL_BACKEND_URL="http://127.0.0.1:5001/demo-labmate/asia-southeast2"
npx.cmd expo start --web --port 8081
```

Atau macOS/Linux:

```bash
EXPO_PUBLIC_FIREBASE_USE_EMULATOR=true \
EXPO_PUBLIC_FIREBASE_PROJECT_ID=demo-labmate \
EXPO_PUBLIC_USE_LOCAL_BACKEND=true \
EXPO_PUBLIC_LOCAL_BACKEND_URL=http://127.0.0.1:5001/demo-labmate/asia-southeast2 \
npx expo start --web --port 8081
```

### 3. Menjalankan Seluruh Pengujian Otomatis

```bash
npm run typecheck
npm run lint
npm run test:all
npm run test:payments
node src/tests/fritzSprint3Runner.js
node src/tests/lintangSprint3Runner.js
node scripts/test-e2e-uat.js
```

---

## Troubleshooting Singkat

| Gejala | Penyebab & Solusi |
| --- | --- |
| `firebase-tools no longer supports Java version before 21` | Mesin menggunakan JDK 17. Gunakan `npx firebase-tools@13.35.1` atau upgrade ke JDK 21+. |
| `MIDTRANS_SERVER_KEY belum dikonfigurasi di environment server` | Belum mengatur secret. Jalankan `firebase functions:secrets:set MIDTRANS_SERVER_KEY` (cloud) atau buat `functions/.secret.local` (emulator) lalu restart emulator. |
| `Failed to connect to github.com port 443` di Windows | Backend SSL `schannel` bermasalah. Jalankan git dengan `-c http.sslBackend=openssl`. |
| PowerShell menolak `npm` / `npx` (`ExecutionPolicy`) | Gunakan `npm.cmd` dan `npx.cmd`. |
| Status pembayaran masih `PENDING` setelah halaman Snap baru dibuka | Normal sebelum pengguna memilih metode pembayaran & menyelesaikan simulasi di Midtrans Sandbox Simulator. |
