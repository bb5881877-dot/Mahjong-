# Panduan Deployment & Integrasi ADELLATOTO Mahjong

Dokumen ini menjelaskan cara kerja integrasi login lintas domain antara website utama **ADELLATOTO** (`https://adellatoto.web1337.net`) dan game **Mahjong** (`https://mahjong2-mauve.vercel.app`) pada Firebase Project ID `sos-pro-cd66d`.

## 1. Environment Variables Wajib

Nama variabel di kode cocok persis dengan daftar berikut:

### Server-Side (tanpa prefix `VITE_`)
- `FIREBASE_PROJECT_ID` (`sos-pro-cd66d`)
- `FIREBASE_DATABASE_URL` (`https://sos-pro-cd66d-default-rtdb.firebaseio.com`)
- `FIREBASE_SERVICE_ACCOUNT_JSON` *(mendukung JSON mentah, JSON ber-quote, atau Base64)* **atau**
- `FIREBASE_CLIENT_EMAIL` + `FIREBASE_PRIVATE_KEY`
- `ALLOWED_ORIGINS` (`https://adellatoto.web1337.net,https://mahjong2-mauve.vercel.app`)

### Client-Side (Firebase Web Config)
- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN` (`sos-pro-cd66d.firebaseapp.com`)
- `VITE_FIREBASE_DATABASE_URL` (`https://sos-pro-cd66d-default-rtdb.firebaseio.com`)
- `VITE_FIREBASE_PROJECT_ID` (`sos-pro-cd66d`)
- `VITE_FIREBASE_APP_ID`
- `VITE_ADELLATOTO_LOGIN_URL` (`https://adellatoto.web1337.net`)

## 2. Pemasangan Tombol Mahjong di `beranda.html` (`https://adellatoto.web1337.net`)

Karena file `beranda.html` berada di server website utama `https://adellatoto.web1337.net` (di luar repository game ini), pasang script bridge berikut pada `beranda.html`:

```html
<script src="https://mahjong2-mauve.vercel.app/adellatoto-mahjong-sso.js"></script>
```

Lalu pasang atribut `data-adellatoto-mahjong` pada tombol Mahjong di `beranda.html`:

```html
<button
  type="button"
  data-adellatoto-mahjong
  onclick="window.AdellatotoMahjongSSO.launchMahjong()"
>
  Main Mahjong
</button>
```

Atau jika menggunakan handler kustom pada `beranda.html`:

```html
<script>
  async function bukaGameMahjong() {
    const user = firebase.auth().currentUser;
    if (!user) {
      window.location.href = '/login.html';
      return;
    }

    const idToken = await user.getIdToken(true);
    const res = await fetch('https://mahjong2-mauve.vercel.app/api/auth/exchange-code', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + idToken,
        'Content-Type': 'application/json',
      },
    });
    const data = await res.json();
    if (!res.ok || !data.code) {
      alert(data.error || 'Gagal memulai sesi Mahjong');
      return;
    }
    window.location.href = 'https://mahjong2-mauve.vercel.app/?code=' + encodeURIComponent(data.code);
  }
</script>
```

## 3. Firebase Realtime Database Rules (`/database.rules.json`)

Deploy atau salin aturan dari `/database.rules.json` ke Firebase Realtime Database `sos-pro-cd66d` agar pengguna hanya bisa membaca `users/{uid}/saldo` miliknya sendiri sementara seluruh penulisan saldo dan kode pertukaran dilakukan secara eksklusif oleh backend Admin SDK.

## 4. Endpoint Backend

- `GET /api/health` — Status inisialisasi Firebase Admin SDK dan daftar `allowedOrigins`.
- `POST /api/auth/exchange-code` — Memverifikasi Firebase ID Token pengguna dari ADELLATOTO dan menerbitkan kode pertukaran sekali pakai (berlaku 60 detik).
- `POST /api/auth/redeem-code` — Menukarkan kode sekali pakai menjadi Firebase Custom Token dengan UID yang sama.
- `GET /api/auth/session` & `GET /api/user/profile` — Memverifikasi ID Token dan membaca profil + `users/{uid}/saldo`.
- `GET /api/user/history` — Riwayat transaksi putaran milik UID terautentikasi.
- `POST /api/game/spin` — Validasi taruhan, kalkulasi putaran server-side, dan transaksi atomik pada `users/{uid}/saldo`.
