# 🚀 Panduan Deploy MediaSnap ke Koyeb (Backend) + Vercel (Frontend)

Koyeb dipilih karena: **gratis**, mendukung **Docker**, mendukung **WebSocket**
(untuk progress bar realtime), dan deploy otomatis dari GitHub — mirip Render
tapi free tier-nya tidak butuh kartu kredit.

## Gambaran

| Bagian     | Hosting | Kenapa                                          |
| ---------- | ------- | ----------------------------------------------- |
| `backend/` | Koyeb   | Butuh Docker + yt-dlp + FFmpeg + WebSocket       |
| `frontend/`| Vercel  | File statis, gratis, cepat                       |

---

## Langkah 1 — Upload Project ke GitHub

Kalau sudah pernah push sebelumnya, lewati ke Langkah 2.

```bash
git init
git add .
git commit -m "MediaSnap"
git branch -M main
git remote add origin https://github.com/USERNAME/mediasnap.git   # ganti USERNAME
git push -u origin main
```

✅ **Cek:** folder `backend/` dan `frontend/` muncul di GitHub.

---

## Langkah 2 — Deploy Backend ke Koyeb

### 2.1 Daftar
1. Buka [app.koyeb.com](https://app.koyeb.com) → **Sign up with GitHub**.

### 2.2 Buat Web Service
1. Di dashboard, klik **Create Web Service**.
2. Pilih **GitHub** sebagai metode deploy, lalu pilih repo `mediasnap`.
3. Di **Build and deployment settings**:
   - **Builder:** pilih **Dockerfile**
   - **Work directory:** `backend`  ← penting, karena backend di subfolder
   - **Dockerfile location:** `Dockerfile` (relatif terhadap work directory)
4. Di **Exposed ports**: pastikan ada port **`3001`** dengan protocol **HTTP**,
   dan route **`/`** mengarah ke port 3001.
5. Di **Health checks**: set path **`/health`** pada port `3001`.
6. **Instance type:** pilih **Free**.
7. **Region:** pilih yang dekat (mis. `Frankfurt` atau `Washington`).
8. Klik **Deploy**. Build memakan 3–5 menit (meng-install yt-dlp + FFmpeg).

> Alternatif: karena repo sudah berisi `koyeb.yaml`, setelah repo terhubung,
> Koyeb bisa membaca konfigurasi itu dan deploy otomatis tiap `git push`.

### 2.3 Catat URL backend
Koyeb memberi URL seperti:
```
https://backend-namaapp-xxxx.koyeb.app
```
**Salin URL ini.**

✅ **Cek:** buka `https://<url-koyeb-mu>/health` → harus muncul `{"status":"ok",...}`.

---

## Langkah 3 — Deploy Frontend ke Vercel

### 3.1 Arahkan frontend ke backend
1. Buka `frontend/index.html`, cari baris:
   ```html
   window.BACKEND_URL = "";
   ```
2. Isi dengan URL Koyeb dari Langkah 2.3:
   ```html
   window.BACKEND_URL = "https://backend-namaapp-xxxx.koyeb.app";
   ```
3. Push:
   ```bash
   git add frontend/index.html
   git commit -m "Point frontend to Koyeb backend"
   git push
   ```

### 3.2 Deploy
1. Buka [vercel.com](https://vercel.com) → **Add New… → Project** → pilih repo.
2. **Framework Preset:** Other. **Root Directory:** `frontend`. Klik **Deploy**.
3. Salin URL hasilnya, mis. `https://mediasnap.vercel.app`.

---

## Langkah 4 — Sambungkan Keduanya (CORS)

1. Buka service backend di Koyeb → tab **Settings → Environment variables**.
2. Tambah dua variable, lalu **redeploy**:

   | Key            | Value                                  |
   | -------------- | -------------------------------------- |
   | `FRONTEND_URL` | URL Vercel, mis. `https://mediasnap.vercel.app` |
   | `BACKEND_URL`  | URL Koyeb, mis. `https://backend-namaapp-xxxx.koyeb.app` |

> `FRONTEND_URL` mengunci CORS; `BACKEND_URL` membuat link unduhan yang benar.

---

## Langkah 5 — Tes

1. Buka URL Vercel di HP/laptop.
2. Tempel link video → **Fetch** → preview muncul.
3. Pilih format → **Download** → progress jalan → **Save to device**.

🎉 **MediaSnap online di Koyeb!**

---

## ⚠️ Catatan Spesifik Koyeb

**Server harus bind ke `0.0.0.0`.** Sudah diatur otomatis di `server.js`
(`HOST=0.0.0.0`). Kalau bind ke `localhost`, Koyeb menganggap instance
unhealthy dan deploy gagal — ini penyebab error #1 di Koyeb.

**Port harus cocok.** Aplikasi listen di `3001` (default `PORT`), dan port
yang di-expose di Koyeb juga `3001`. Jangan diubah salah satu saja.

**Free tier bisa scale-to-zero.** Saat idle, instance bisa berhenti dan
request pertama agak lambat untuk bangun. Wajar untuk hobi.

**WebSocket sudah didukung.** Socket.io memakai fallback polling otomatis,
jadi progress bar tetap jalan walau WebSocket murni terhalang proxy.

**Instagram tetap mungkin minta login** → pakai cookies (`COOKIES_FILE`),
lihat `README.md` + `.env.example`.

---

## 🔧 Ringkasan Environment Variables

| Variable             | Di mana    | Wajib? | Fungsi                              |
| -------------------- | ---------- | ------ | ----------------------------------- |
| `FRONTEND_URL`       | Koyeb      | Ya     | Izinkan CORS dari frontend           |
| `BACKEND_URL`        | Koyeb      | Ya     | Bangun link unduhan yang benar       |
| `PORT`               | Koyeb      | Tidak  | Default 3001; cocokkan dgn exposed port |
| `HOST`               | (otomatis) | Tidak  | Sudah `0.0.0.0` di kode              |
| `COOKIES_FILE`       | Koyeb      | Tidak  | Untuk konten yang butuh login        |
| `window.BACKEND_URL` | index.html | Ya     | Beri tahu frontend lokasi backend    |
