# Panduan Deployment & Integrasi ADELLATOTO Mahjong

Dokumen ini menjelaskan cara mengaktifkan integrasi login lintas domain antara website utama **ADELLATOTO** (`https://adellatoto.web1337.net`) dan game Mahjong (`https://mahjong2-mauve.vercel.app`) pada Firebase project `sos-pro-cd66d`.

## 1. Environment Variables Wajib

### Server-Side (Vercel / Cloud Run / VPS — tanpa prefix `VITE_`)
| Variabel | Keterangan | Contoh / Default |
|---|---|---|
| `FIREBASE_PROJECT_ID` | ID proyek Firebase ADELLATOTO | `sos-pro-cd66d` |
| `FIREBASE_DATABASE_URL` | URL Realtime Database ADELLATOTO | `https://sos-pro-cd66d-default-rtdb.firebaseio.com` |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | JSON Service Account Firebase Admin (1 baris) **atau** gunakan 2 variabel di bawah | *(dari Firebase Console -> Service Accounts)* |
| `FIREBASE_CLIENT_EMAIL` | `client_email` dari Service Account (opsional jika JSON sudah diisi) | `firebase-adminsdk-...@sos-pro-cd66d.iam.gserviceaccount.com` |
| `FIREBASE_PRIVATE_KEY` | `private_key` dari Service Account (opsional jika JSON sudah diisi) | `"-----BEGIN PRIVATE KEY-----\n..."` |
| `ALLOWED_ORIGINS` | Origin yang diizinkan (dipisah koma) | `https://adellatoto.web1337.net,https://mahjong2-mauve.vercel.app` |
| `APP_URL` | URL deployment aktif | `https://mahjong2-mauve.vercel.app` |

### Client-Side (Konfigurasi Publik Web Firebase)
| Variabel | Keterangan | Default |
|---|---|---|
| `VITE_FIREBASE_API_KEY` | Web API Key proyek `sos-pro-cd66d` | *(wajib diisi)* |
| `VITE_FIREBASE_AUTH_DOMAIN` | Domain auth Firebase | `sos-pro-cd66d.firebaseapp.com` |
| `VITE_FIREBASE_DATABASE_URL` | URL Realtime Database | `https://sos-pro-cd66d-default-rtdb.firebaseio.com` |
| `VITE_FIREBASE_PROJECT_ID` | Project ID Firebase | `sos-pro-cd66d` |
| `VITE_FIREBASE_APP_ID` | Web App ID dari Firebase Console | *(wajib diisi)* |
| `VITE_ADELLATOTO_LOGIN_URL` | URL website utama ADELLATOTO | `https://adellatoto.web1337.net` |

## 2. Mengapa Login Lintas Domain Memerlukan Pemasangan Bridge di `adellatoto.web1337.net`

Karena browser memisahkan penyimpanan IndexedDB Firebase Auth per domain (`adellatoto.web1337.net` vs `mahjong2-mauve.vercel.app`), tombol **Mahjong** di beranda ADELLATOTO harus memicu pertukaran token ke backend game terlebih dahulu.

### Cara Pemasangan Cepat di `https://adellatoto.web1337.net`

1. Muat script bridge resmi langsung dari game Mahjong di halaman ADELLATOTO:
```html
<script src="https://mahjong2-mauve.vercel.app/adellatoto-mahjong-sso.js"></script>
```
2. Tandai tombol atau tautan Mahjong dengan atribut `data-adellatoto-mahjong` (atau arahkan `href="https://mahjong2-mauve.vercel.app"`):
```html
<a href="https://mahjong2-mauve.vercel.app" data-adellatoto-mahjong>
  Main Mahjong
</a>
```
Atau panggil secara manual dari handler tombol:
```js
await window.AdellatotoMahjongSSO.launchMahjong({
  auth: firebaseAuthInstance, // opsional jika memakai firebase.auth() compat
});
```

Alur yang berjalan otomatis:
1. `adellatoto.web1337.net` mengambil `idToken = await currentUser.getIdToken(true)` dan mengirim ke `POST https://mahjong2-mauve.vercel.app/api/auth/exchange-code`.
2. Backend memverifikasi ID token memakai Firebase Admin SDK dan menerbitkan kode acak sekali pakai (berlaku 60 detik).
3. Browser diarahkan ke `https://mahjong2-mauve.vercel.app/?code=<kode>`.
4. Game langsung menukarkan `code` ke `POST /api/auth/redeem-code` untuk menerima Firebase Custom Token dan memanggil `signInWithCustomToken`.
5. Session disimpan di `browserLocalPersistence` sehingga refresh halaman tetap mempertahankan akun, lalu saldo dibaca dari `users/{uid}/saldo`.

## 3. Pengaturan Vercel & Firebase Console

1. **Vercel (`https://mahjong2-mauve.vercel.app`)**: Rute `/api/*` otomatis ditangani oleh `/api/[...route].ts` sesuai `/vercel.json`.
2. **Firebase Console -> Authentication -> Settings -> Authorized domains**: Pastikan `adellatoto.web1337.net` dan `mahjong2-mauve.vercel.app` terdaftar.
3. **Firebase Realtime Database Rules**:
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
