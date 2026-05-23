# MediaSnap 🎬

> **A premium multi-platform media downloader** — YouTube, TikTok, Instagram, Facebook, Twitter/X, Vimeo, SoundCloud and 50+ more.

Built with Node.js + Express + Socket.io (backend) and vanilla HTML/CSS/JS (frontend — zero build step).

---

## ✨ Features

- 🎯 **Auto platform detection** — paste any URL, MediaSnap detects it instantly
- 🖼️ **Media preview** — see title, thumbnail, and duration before downloading
- 🎵 **MP3, MP4, HD 1080p, Audio, Thumbnail** download formats
- 📊 **Realtime progress** — live speed, ETA, percentage via Socket.io
- 📋 **Clipboard auto-paste** — one tap and the URL is in
- 🕑 **Download history** — last 10 downloads saved in browser
- 🔒 **Rate limiting** — anti-abuse protection
- 🗑️ **Auto cleanup** — files deleted after 10 minutes
- 📱 **Mobile-first** — bottom navigation, gesture-friendly
- 📈 **Analytics** — tracks downloads, platforms, formats

---

## 🚀 Quick Start (Local)

### Prerequisites

Install these first:
```bash
# yt-dlp (required)
pip install yt-dlp

# FFmpeg (required for MP3/MP4 conversion)
# macOS:
brew install ffmpeg
# Ubuntu/Debian:
sudo apt install ffmpeg
# Windows: https://ffmpeg.org/download.html
```

### Backend

```bash
cd backend
cp .env.example .env          # Edit the .env file with your URLs
npm install
npm start                      # Runs on http://localhost:3001
# or for development with auto-reload:
npm run dev
```

### Frontend

No build step needed! Just open `frontend/index.html` in a browser, or serve it:

```bash
# With any static file server:
cd frontend
npx serve .                    # http://localhost:3000
# or
python3 -m http.server 5500   # http://localhost:5500
```

> **Important:** The frontend points to `http://localhost:3001` by default.
> Set `window.BACKEND_URL` in the HTML or use the env var for production.

---

## 🏗️ Project Structure

```
mediasnap/
├── backend/
│   ├── src/
│   │   ├── server.js              # Main Express + Socket.io server
│   │   ├── routes/
│   │   │   ├── info.js            # GET /api/info — fetch media metadata
│   │   │   ├── download.js        # POST /api/download — start download job
│   │   │   └── analytics.js       # GET /api/analytics — download stats
│   │   ├── utils/
│   │   │   ├── platform.js        # URL/platform detection + yt-dlp args
│   │   │   └── analytics.js       # In-memory analytics tracker
│   │   └── workers/
│   │       └── cleanup.js         # Auto-delete files older than 10 min
│   ├── downloads/                 # Temporary download folder (auto-cleaned)
│   ├── package.json
│   └── .env.example
│
└── frontend/
    └── index.html                 # Complete frontend (single file, no build)
```

---

## 🌍 Deployment (Free)

### Backend → Railway (Free Tier)

1. Push the `backend/` folder to a GitHub repo
2. Go to [railway.app](https://railway.app) → New Project → Deploy from GitHub
3. Set environment variables:
   ```
   PORT=3001
   FRONTEND_URL=https://your-vercel-app.vercel.app
   BACKEND_URL=https://your-app.up.railway.app
   ```
4. Railway auto-detects Node.js and runs `npm start`

**Note:** Railway free tier sleeps after 30 days of inactivity. Upgrade to $5/mo hobby plan for always-on.

### Backend → Render (Free Tier)

1. Go to [render.com](https://render.com) → New Web Service
2. Connect your GitHub repo
3. Build command: `npm install`
4. Start command: `node src/server.js`
5. Set the same environment variables as above

**Note:** Render free tier spins down after 15 minutes of inactivity.

### Frontend → GitHub Pages (Free)

1. Push `frontend/index.html` to a GitHub repo
2. Go to Settings → Pages → Deploy from `main` branch → `/root`
3. Update `window.BACKEND_URL` in `index.html` to your Railway/Render URL

### Frontend → Vercel (Free)

1. `cd frontend && vercel deploy`
2. Done. Vercel auto-serves static HTML.

---

## 🔧 API Reference

### `GET /api/info?url=<url>`

Fetches media metadata without downloading.

**Response:**
```json
{
  "success": true,
  "platform": "youtube",
  "platformInfo": { "name": "YouTube", "color": "#FF0000" },
  "data": {
    "title": "Video Title",
    "thumbnail": "https://...",
    "duration": 243,
    "uploader": "Channel Name",
    "formats": [...]
  }
}
```

### `POST /api/download`

Starts a download job. Progress is sent via Socket.io.

**Body:**
```json
{
  "url": "https://youtube.com/watch?v=...",
  "format": "mp3",
  "quality": "best",
  "socketId": "socket-id-from-client"
}
```

**Response:**
```json
{ "success": true, "jobId": "abc123" }
```

**Socket.io events emitted to client:**
- `download:start` — job started
- `download:progress` — `{ percent, speed, total, eta }`
- `download:complete` — `{ downloadUrl, filename }`
- `download:error` — `{ message }`

### `GET /api/analytics`

Returns download statistics.

### `GET /files/:filename`

Serves the downloaded file.

---

## 🛡️ Security

- Rate limiting: 30 requests/minute/IP
- Helmet.js HTTP headers
- CORS restricted to your frontend URL (set `FRONTEND_URL`)
- Input validation on all routes
- URL injection protection (strips quotes from shell args)
- Files auto-deleted after 10 minutes

---

## 📝 Notes

- yt-dlp must be installed on the server. Railway/Render don't have it pre-installed — use a Dockerfile for production.
- For Railway/Render production, add a `Dockerfile` that installs `yt-dlp` and `ffmpeg`.
- The analytics are in-memory only. For persistent stats, add a Redis or SQLite store.

---

## 🛠️ Troubleshooting

**Video plays audio but the picture is blank / video and audio seem separate**
The source served a codec many players can't decode (VP9/AV1 from YouTube, or
HEVC/H.265 from Instagram). The backend now **probes every downloaded video and
auto-converts it to H.264 + AAC** when needed (see `src/utils/media.js`), so the
output plays everywhere. This requires **FFmpeg + ffprobe** to be installed —
both ship together in the `ffmpeg` package. Files already in H.264 are passed
through untouched (no wasted CPU); audio-only and thumbnail downloads are
skipped automatically.

**Instagram says "login required", "rate-limited", or returns no formats**
Instagram blocks most downloads from logged-out clients. Provide cookies:

```bash
# Option A — read cookies from a browser logged into Instagram (local machines only):
COOKIES_FROM_BROWSER=chrome

# Option B — export a cookies.txt (works on servers too):
COOKIES_FILE=/path/to/cookies.txt
```

Set one of these in your `.env`. See `.env.example` for details.

**TikTok / Instagram link "Unsupported URL"**
Short links (`vm.tiktok.com`, `vt.tiktok.com`, `/t/`), `instagram.com/reels/…`,
and username-prefixed reels are all supported. If a brand-new link format
appears, update the patterns in `src/utils/platform.js`.

---

## 📄 License

© HariadiRahmat — All rights reserved.
