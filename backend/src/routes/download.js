/**
 * POST /api/download
 * Starts a download job and streams progress via Socket.io
 * Body: { url, format, quality, socketId }
 */

const express = require("express");
const { spawn } = require("child_process");
const path = require("path");
const fs = require("fs");
const { v4: uuidv4 } = require("uuid");
const { detectPlatform, sanitizeFilename, getYtdlpArgs } = require("../utils/platform");
const { ensurePlayable } = require("../utils/media");
const { resolveYtdlp, isYtdlpAvailable } = require("../utils/ytdlp");

const router = express.Router();
const DOWNLOAD_DIR = path.join(__dirname, "../../downloads");

// Ensure downloads directory exists
if (!fs.existsSync(DOWNLOAD_DIR)) {
  fs.mkdirSync(DOWNLOAD_DIR, { recursive: true });
}

router.post("/", async (req, res) => {
  const { url, format = "mp3", quality = "best", socketId } = req.body;
  const io = req.app.get("io");
  const analyticsTracker = req.app.get("analytics");

  if (!url) {
    return res.status(400).json({ success: false, message: "URL required" });
  }

  const detected = detectPlatform(url);
  if (!detected) {
    return res.status(400).json({
      success: false,
      message: "Unsupported URL or platform."
    });
  }

  if (!isYtdlpAvailable()) {
    return res.status(500).json({
      success: false,
      message: "yt-dlp is not installed on the server. Install it (pip install yt-dlp) and set YTDLP_PATH if needed."
    });
  }

  const jobId = uuidv4();
  const safeId = jobId.substring(0, 8);

  // Emit initial status
  const emit = (event, data) => {
    if (socketId && io) {
      io.to(socketId).emit(event, data);
    }
  };

  // Respond immediately with jobId
  res.json({ success: true, jobId });

  // Build output path with unique prefix to avoid collisions
  const outputTemplate = path.join(DOWNLOAD_DIR, `${safeId}_%(title)s.%(ext)s`);
  const formatArgs = getYtdlpArgs(format, quality);

  // Cookies are OFF by default. Reading cookies from a browser only works on a
  // machine that actually has that browser + profile, and crashes yt-dlp on a
  // headless server. Opt in via env when running locally if a site needs login.
  //   COOKIES_FROM_BROWSER=chrome   -> --cookies-from-browser chrome
  //   COOKIES_FILE=/path/cookies.txt -> --cookies /path/cookies.txt
  const cookieArgs = [];
  if (process.env.COOKIES_FROM_BROWSER) {
    cookieArgs.push("--cookies-from-browser", process.env.COOKIES_FROM_BROWSER);
  } else if (process.env.COOKIES_FILE) {
    cookieArgs.push("--cookies", process.env.COOKIES_FILE);
  }

  const args = [
    ...formatArgs,
    "--no-playlist",
    ...cookieArgs,
    "--no-warnings",
    "--progress",
    "--newline",
    "-o", outputTemplate,
    url.replace(/"/g, "")
  ];

  emit("download:start", { jobId, platform: detected.platform, format });

  const proc = spawn(resolveYtdlp(), args);
  let lastFile = null;
  let stderrBuf = "";

  // Parse yt-dlp progress output
  proc.stdout.on("data", (chunk) => {
    const lines = chunk.toString().split("\n");
    for (const line of lines) {
      // Match progress lines like: [download]  45.2% of 12.34MiB at  2.50MiB/s ETA 00:05
      const match = line.match(/\[download\]\s+([\d.]+)%\s+of\s+([\d.]+\w+)\s+at\s+([\d.]+\w+\/s)(?:\s+ETA\s+([\d:]+))?/);
      if (match) {
        emit("download:progress", {
          jobId,
          percent: parseFloat(match[1]),
          total: match[2],
          speed: match[3],
          eta: match[4] || "—"
        });
      }

      // Track destination file
      const destMatch = line.match(/\[download\] Destination: (.+)/);
      if (destMatch) lastFile = destMatch[1].trim();

      // After merge/convert
      const mergeMatch = line.match(/\[Merger\] Merging formats into "(.+)"/);
      if (mergeMatch) lastFile = mergeMatch[1].trim();

      const ffmpegMatch = line.match(/\[ffmpeg\] Destination: (.+)/);
      if (ffmpegMatch) lastFile = ffmpegMatch[1].trim();
    }
  });

  proc.stderr.on("data", (chunk) => {
    // yt-dlp uses stderr for info, not just errors — keep the last bit for
    // diagnostics and only log lines that are actually errors.
    const msg = chunk.toString();
    stderrBuf = (stderrBuf + msg).slice(-2000); // keep tail only
    if (msg.includes("ERROR")) {
      console.error("yt-dlp error:", msg.trim());
    }
  });

  // If yt-dlp itself can't be launched (missing binary, permissions, etc.)
  proc.on("error", (err) => {
    console.error("Failed to start yt-dlp:", err.message);
    emit("download:error", {
      jobId,
      message: "Could not start the downloader. Is yt-dlp installed and on PATH?"
    });
  });

  proc.on("close", async (code) => {
    if (code !== 0) {
      // Try to pull a human-readable reason out of yt-dlp's stderr.
      const errLine = (stderrBuf.match(/ERROR:[^\n]*/) || [])[0];
      const reason = errLine
        ? errLine.replace(/^ERROR:\s*/, "").trim()
        : "Download failed. Check the URL and try again.";
      emit("download:error", { jobId, message: reason });
      return;
    }

    // Find the downloaded file by prefix
    try {
      const files = fs.readdirSync(DOWNLOAD_DIR)
        .filter(f => f.startsWith(safeId))
        .map(f => ({
          name: f,
          time: fs.statSync(path.join(DOWNLOAD_DIR, f)).mtimeMs
        }))
        .sort((a, b) => b.time - a.time);

      if (!files.length) {
        emit("download:error", { jobId, message: "File not found after download." });
        return;
      }

      let filename = files[0].name;

      // Safety net: make sure the file is universally playable (H.264/AAC mp4).
      // This catches HEVC-in-mp4 (common on Instagram) that yt-dlp won't
      // re-encode on its own. Audio/thumbnail downloads are skipped inside
      // ensurePlayable based on file extension.
      try {
        const before = path.join(DOWNLOAD_DIR, filename);
        const after = await ensurePlayable(before, {}, (stage) => {
          if (stage === "converting") {
            emit("download:progress", {
              jobId, percent: 99, total: "", speed: "", eta: "converting…"
            });
          }
        });
        filename = path.basename(after);
      } catch (convErr) {
        // If conversion fails, fall back to the original file rather than
        // failing the whole download — better a maybe-imperfect file than none.
        console.error("Codec normalization failed:", convErr.message);
      }

      const backendUrl = process.env.BACKEND_URL || `http://localhost:3001`;
      const downloadUrl = `${backendUrl}/files/${encodeURIComponent(filename)}`;

      // Track analytics
      analyticsTracker.record(detected.platform, format);

      emit("download:complete", {
        jobId,
        filename,
        downloadUrl,
        format,
        platform: detected.platform
      });

    } catch (err) {
      console.error("Post-download error:", err.message);
      emit("download:error", { jobId, message: "Error retrieving file." });
    }
  });
});

module.exports = router;
