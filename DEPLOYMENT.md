# Panduan Deployment & Integrasi ADELLATOTO Mahjong

Dokumen ini menjelaskan cara deployment backend/frontend serta seluruh environment variables yang wajib diisi agar integrasi login lintas domain (`https://adellatoto.web1337.net` -> `https://mahjong2-mauve.vercel.app`) dan saldo Firebase (`sos-pro-cd66d`) berjalan penuh.

## 1. Environment Variables Wajib

Salin `.env.example` dan isi seluruh nilai asli di platform deployment Anda (jangan pernah menulis secret ke repository):

### Server-Side (Rahasia Backend — Jangan gunakan prefix `VITE_`)
| Variabel | Keterangan | Contoh / Default |
|---|---|---|
| `FIREBASE_PROJECT_ID` | ID proyek Firebase ADELLATOTO | `sos-pro-cd66d` |
| `FIREBASE_DATABASE_URL` | URL Realtime Database ADELLATOTO | `https://sos-pro-cd66d-default-rtdb.firebaseio.com` |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | JSON Service Account Firebase Admin (1 baris) **atau** gunakan 2 variabel di bawah | *(dari Firebase Console -> Service Accounts)* |
| `FIREBASE_CLIENT_EMAIL` | `client_email` dari Service Account (opsional jika sudah mengisi JSON) | `firebase-adminsdk-...@sos-pro-cd66d.iam.gserviceaccount.com` |
| `FIREBASE_PRIVATE_KEY` | `private_key` dari Service Account (opsional jika sudah mengisi JSON) | `"-----BEGIN PRIVATE KEY-----\n..."` |
| `ALLOWED_ORIGINS` | Daftar domain yang diizinkan (dipisah koma) | `https://adellatoto.web1337.net,https://mahjong2-mauve.vercel.app` |
| `APP_URL` | URL domain game yang sedang dideploy | `https://mahjong2-mauve.vercel.app` |

### Client-Side (Konfigurasi Publik Web Firebase)
| Variabel | Keterangan | Default |
|---|---|---|
| `VITE_FIREBASE_API_KEY` | Web API Key proyek `sos-pro-cd66d` dari Firebase Console | *(wajib diisi)* |
| `VITE_FIREBASE_AUTH_DOMAIN` | Domain auth Firebase | `sos-pro-cd66d.firebaseapp.com` |
| `VITE_FIREBASE_DATABASE_URL` | URL Realtime Database | `https://sos-pro-cd66d-default-rtdb.firebaseio.com` |
| `VITE_FIREBASE_PROJECT_ID` | Project ID Firebase | `sos-pro-cd66d` |
| `VITE_FIREBASE_APP_ID` | Web App ID dari Firebase Console | *(wajib diisi)* |
| `VITE_ADELLATOTO_LOGIN_URL` | URL website utama ADELLATOTO | `https://adellatoto.web1337.net` |

## 2. Deployment Backend & Frontend

### Opsi A: Vercel (`https://mahjong2-mauve.vercel.app`)
Project sudah dilengkapi `api/index.ts` dan `vercel.json`:
1. Hubungkan repository ke Vercel.
2. Masukkan seluruh Environment Variables di atas pada menu **Settings -> Environment Variables** di Vercel.
3. Build command: `npm run build` (`vite build`), Output directory: `dist`.
4. Semua endpoint `/api/*` otomatis dilayani oleh Vercel Serverless Function di `api/index.ts`.

### Opsi B: Cloud Run / VPS / Railway / Render (`server.ts`)
1. Jalankan `npm install` dan `npm run build`.
2. Set `NODE_ENV=production` dan `PORT=3000` (atau port platform).
3. Jalankan `npm start` (`node server.ts`). Express akan melayani API `/api/*` sekaligus file statis frontend dari `dist/`.

## 3. Integrasi Tombol "Main Mahjong" di Website `https://adellatoto.web1337.net`

Saat pengguna yang sudah login di `adellatoto.web1337.net` mengklik tombol menuju game Mahjong:

```js
// Jalankan di website utama adellatoto.web1337.net
async function openAdellatotoMahjong() {
  const user = firebase.auth().currentUser;
  if (!user) {
    // Arahkan user login di website utama terlebih dahulu
    return;
  }

  const idToken = await user.getIdToken();
  const res = await fetch('https://mahjong2-mauve.vercel.app/api/auth/exchange-code', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
  });

  const data = await res.json();
  if (res.ok && data.code) {
    window.location.href = `https://mahjong2-mauve.vercel.app/?code=${encodeURIComponent(data.code)}`;
  }
}
```

## 4. Aturan Firebase Authorized Domains & RTDB Rules

1. Di **Firebase Console -> Authentication -> Settings -> Authorized domains**, tambahkan:
   - `adellatoto.web1337.net`
   - `mahjong2-mauve.vercel.app`
2. Di **Firebase Realtime Database Rules**, pastikan pengguna tidak dapat menulis langsung ke `users/{uid}/saldo` dari browser (hanya Firebase Admin SDK backend yang menulis transaksi saldo secara atomik):
```json
{
  "rules": {
    "users": {
      "$uid": {
        "saldo": {
          ".read": "auth != null && auth.uid === $uid",
          ".write": false
        }
      }
    },
    "_game_auth_codes": {
      ".read": false,
      ".write": false
    },
    "game_transactions": {
      "$uid": {
        ".read": "auth != null && auth.uid === $uid",
        ".write": false
      }
    }
  }
}
```
