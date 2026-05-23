const express = require("express");
const { execFile } = require("child_process");
const https = require("https");
const http = require("http");
const { detectPlatform } = require("../utils/platform");
const { resolveYtdlp, isYtdlpAvailable } = require("../utils/ytdlp");

const router = express.Router();

router.get("/thumbnail", (req, res) => {
  const { url } = req.query;
  if (!url) return res.status(400).end();

  // Only proxy http(s) URLs — never let this be pointed at internal resources.
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return res.status(400).end();
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return res.status(400).end();
  }

  const client = parsed.protocol === "https:" ? https : http;
  client.get(url, {
    headers: {
      "User-Agent": "Mozilla/5.0",
      "Referer": "https://www.instagram.com/"
    }
  }, (stream) => {
    res.setHeader("Content-Type", stream.headers["content-type"] || "image/jpeg");
    res.setHeader("Cache-Control", "public, max-age=3600");
    stream.pipe(res);
  }).on("error", () => res.status(500).end());
});

router.get("/", async (req, res) => {
  const { url } = req.query;

  if (!url) {
    return res.status(400).json({ success: false, message: "URL required" });
  }

  const detected = detectPlatform(url);
  if (!detected) {
    return res.status(400).json({
      success: false,
      message: "Unsupported URL. Please paste a valid YouTube, TikTok, Instagram, or other supported link."
    });
  }

  if (!isYtdlpAvailable()) {
    return res.status(500).json({
      success: false,
      message: "yt-dlp is not installed on the server. Install it (pip install yt-dlp) and set YTDLP_PATH if needed."
    });
  }

  // Build args as an array (no shell) — prevents command injection from the URL.
  const args = ["--dump-json", "--no-warnings", "--no-playlist"];
  if (process.env.COOKIES_FROM_BROWSER) {
    args.push("--cookies-from-browser", process.env.COOKIES_FROM_BROWSER);
  } else if (process.env.COOKIES_FILE) {
    args.push("--cookies", process.env.COOKIES_FILE);
  }
  args.push(url);

  execFile(resolveYtdlp(), args, { timeout: 30000, maxBuffer: 1024 * 1024 * 20 }, (error, stdout, stderr) => {
    if (error) {
      console.error("yt-dlp info error:", (stderr || error.message || "").trim());
      const errLine = ((stderr || "").match(/ERROR:[^\n]*/) || [])[0];
      return res.status(500).json({
        success: false,
        message: errLine
          ? errLine.replace(/^ERROR:\s*/, "").trim()
          : "Could not fetch media info. The URL may be private or unavailable."
      });
    }

    try {
      const info = JSON.parse(stdout.trim().split("\n")[0]);

      const formats = (info.formats || [])
        .filter(f => f.vcodec !== "none" || f.acodec !== "none")
        .map(f => ({
          format_id: f.format_id,
          ext: f.ext,
          quality: f.height ? `${f.height}p` : (f.abr ? `${Math.round(f.abr)}kbps` : f.format_note),
          filesize: f.filesize || f.filesize_approx,
          hasVideo: f.vcodec !== "none",
          hasAudio: f.acodec !== "none"
        }))
        .filter(f => f.quality);

      const seen = new Set();
      const uniqueFormats = formats.filter(f => {
        if (seen.has(f.quality)) return false;
        seen.add(f.quality);
        return true;
      });

      // Build thumbnail proxy URL from the request host so it works in
      // production too, not just localhost.
      const backendUrl =
        process.env.BACKEND_URL || `${req.protocol}://${req.get("host")}`;
      const rawThumb = info.thumbnail || null;
      const thumbnail = rawThumb
        ? `${backendUrl}/api/info/thumbnail?url=${encodeURIComponent(rawThumb)}`
        : null;

      return res.json({
        success: true,
        platform: detected.platform,
        platformInfo: detected.info,
        data: {
          title: info.title || "Unknown Title",
          thumbnail,
          duration: info.duration || null,
          uploader: info.uploader || info.channel || null,
          viewCount: info.view_count || null,
          uploadDate: info.upload_date || null,
          description: (info.description || "").substring(0, 300),
          formats: uniqueFormats.slice(0, 10)
        }
      });
    } catch (parseErr) {
      console.error("Parse error:", parseErr.message);
      return res.status(500).json({
        success: false,
        message: "Failed to parse media info."
      });
    }
  });
});

module.exports = router;
