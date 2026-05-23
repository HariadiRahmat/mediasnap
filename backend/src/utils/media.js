/**
 * Post-download media processing.
 *
 * Guarantees that a downloaded video is universally playable (H.264 video +
 * AAC audio in an MP4 container). This is the safety net for cases that
 * yt-dlp's own format selection / --recode-video can't cover — most notably
 * Instagram serving HEVC/H.265 *inside* an .mp4 (which yt-dlp won't re-encode
 * because the container is already mp4), leaving a file whose audio plays but
 * whose video is blank on Chrome/Android/older players.
 */

const { execFile } = require("child_process");
const fs = require("fs");
const path = require("path");

// Codecs that play virtually everywhere. Anything else gets re-encoded.
const SAFE_VIDEO_CODECS = new Set(["h264", "avc1"]);
const SAFE_AUDIO_CODECS = new Set(["aac", "mp3", "mp4a"]);

const VIDEO_EXTS = new Set([".mp4", ".mkv", ".webm", ".mov", ".avi", ".m4v", ".flv"]);

function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { maxBuffer: 1024 * 1024 * 10, ...opts }, (err, stdout, stderr) => {
      if (err) return reject(Object.assign(err, { stderr }));
      resolve(stdout);
    });
  });
}

/**
 * Probe a media file's video + audio codecs using ffprobe.
 * Returns { video, audio } (codec names, or null if absent) or null on failure.
 */
async function probeCodecs(filePath, ffprobeBin = "ffprobe") {
  try {
    const out = await run(ffprobeBin, [
      "-v", "error",
      "-show_entries", "stream=codec_type,codec_name",
      "-of", "json",
      filePath,
    ]);
    const streams = (JSON.parse(out).streams || []);
    let video = null, audio = null;
    for (const s of streams) {
      if (s.codec_type === "video" && !video) video = (s.codec_name || "").toLowerCase();
      if (s.codec_type === "audio" && !audio) audio = (s.codec_name || "").toLowerCase();
    }
    return { video, audio };
  } catch {
    return null;
  }
}

/**
 * Ensure a downloaded video file is H.264 + AAC in MP4. Re-encodes in place
 * only when necessary. Returns the (possibly new) file path.
 *
 * @param {string} filePath  absolute path to the downloaded file
 * @param {object} bins      { ffmpeg, ffprobe } binary paths (default to PATH)
 * @param {function} [onProgress] optional callback(stage) for status updates
 * @returns {Promise<string>} path to the playable file
 */
async function ensurePlayable(filePath, bins = {}, onProgress) {
  const ffmpeg = bins.ffmpeg || process.env.FFMPEG_PATH || "ffmpeg";
  const ffprobe = bins.ffprobe || process.env.FFPROBE_PATH || "ffprobe";

  const ext = path.extname(filePath).toLowerCase();
  if (!VIDEO_EXTS.has(ext)) return filePath; // not a video (e.g. mp3, jpg)

  const codecs = await probeCodecs(filePath, ffprobe);
  if (!codecs) return filePath; // can't probe — leave as-is rather than risk it

  const videoOk = codecs.video && SAFE_VIDEO_CODECS.has(codecs.video);
  const audioOk = !codecs.audio || SAFE_AUDIO_CODECS.has(codecs.audio);
  const containerOk = ext === ".mp4";

  if (videoOk && audioOk && containerOk) {
    return filePath; // already universally playable — no work needed
  }

  if (onProgress) onProgress("converting");

  // Re-encode to H.264 + AAC. Copy any stream that's already fine to save time.
  const dir = path.dirname(filePath);
  const base = path.basename(filePath, ext);
  const tmpPath = path.join(dir, `${base}.converting.mp4`);
  const finalPath = path.join(dir, `${base}.mp4`);

  const args = [
    "-y",
    "-i", filePath,
    "-c:v", videoOk ? "copy" : "libx264",
    "-c:a", audioOk ? "copy" : "aac",
    "-movflags", "+faststart",
    tmpPath,
  ];

  await run(ffmpeg, args);

  // Replace the original with the converted file.
  try {
    if (filePath !== finalPath && fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch { /* ignore */ }
  fs.renameSync(tmpPath, finalPath);

  return finalPath;
}

module.exports = { ensurePlayable, probeCodecs };
