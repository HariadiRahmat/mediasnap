/**
 * Platform detection utilities
 * Identifies which platform a URL belongs to and validates it
 */

const PLATFORMS = {
  youtube: {
    name: "YouTube",
    icon: "youtube",
    color: "#FF0000",
    patterns: [
      /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/|youtube\.com\/embed\/)/i
    ]
  },
  tiktok: {
    name: "TikTok",
    icon: "tiktok",
    color: "#010101",
    patterns: [/tiktok\.com\/@[\w.]+\/video\/|tiktok\.com\/(?:t|v)\/|(?:vm|vt)\.tiktok\.com\//i]
  },
  instagram: {
    name: "Instagram",
    icon: "instagram",
    color: "#E4405F",
    patterns: [/instagram\.com\/(?:[\w.]+\/)?(?:p|reel|reels|tv)\//i]
  },
  facebook: {
    name: "Facebook",
    icon: "facebook",
    color: "#1877F2",
    patterns: [/facebook\.com\/.*\/videos\/|fb\.watch\//i]
  },
  twitter: {
    name: "Twitter/X",
    icon: "twitter",
    color: "#1DA1F2",
    patterns: [/(?:twitter|x)\.com\/\w+\/status\//i]
  },
  vimeo: {
    name: "Vimeo",
    icon: "vimeo",
    color: "#1AB7EA",
    patterns: [/vimeo\.com\/\d+/i]
  },
  soundcloud: {
    name: "SoundCloud",
    icon: "soundcloud",
    color: "#FF5500",
    patterns: [/soundcloud\.com\//i]
  }
};

/**
 * Detect which platform a URL belongs to
 * @param {string} url
 * @returns {{ platform: string, info: object } | null}
 */
function detectPlatform(url) {
  try {
    new URL(url); // Validate URL format
  } catch {
    return null;
  }

  for (const [key, info] of Object.entries(PLATFORMS)) {
    for (const pattern of info.patterns) {
      if (pattern.test(url)) {
        return { platform: key, info };
      }
    }
  }
  return null;
}

/**
 * Sanitize a filename to remove dangerous characters
 * @param {string} name
 * @returns {string}
 */
function sanitizeFilename(name) {
  return name
    .replace(/[^\w\s\-_.()[\]]/g, "")
    .replace(/\s+/g, "_")
    .substring(0, 200);
}

/**
 * Build the video format selector string for a given quality.
 *
 * Two very different platform shapes must both work:
 *
 *   • YouTube  → serves SEPARATE video-only + audio-only streams. The "best"
 *     video stream is often VP9/AV1, which yt-dlp will stuff into an .mp4 that
 *     most players can't decode (audio plays, picture is blank). So we must
 *     prefer H.264 (avc1) + m4a, and re-encode anything else.
 *
 *   • Instagram / TikTok → usually serve a SINGLE pre-muxed file (video+audio
 *     already combined). For these there is no "bestvideo" video-only stream,
 *     so split selectors fail and we need a "best[ext=mp4]" / "best" branch
 *     that grabs the combined file directly.
 *
 * Order tried (yt-dlp picks the first that resolves):
 *   1. H.264 video-only + m4a audio        (YouTube, plays everywhere)
 *   2. any mp4 video-only + m4a audio      (YouTube fallback)
 *   3. pre-muxed mp4 with H.264 + audio    (Instagram / TikTok, ideal)
 *   4. any pre-muxed mp4                    (Instagram / TikTok)
 *   5. bestvideo + bestaudio                (last-resort split; re-encoded)
 *   6. best                                 (absolute fallback; re-encoded)
 *
 * @param {string} quality - 'best' | '1080' | '720' | '480' | '360'
 * @returns {string}
 */
function buildVideoSelector(quality) {
  const cap = (!quality || quality === "best")
    ? ""
    : `[height<=${String(quality).replace(/[^\d]/g, "") || "720"}]`;

  return [
    // 1-2: YouTube-style separate streams, preferring universally-playable codecs
    `bestvideo[ext=mp4][vcodec^=avc1]${cap}+bestaudio[ext=m4a]`,
    `bestvideo[ext=mp4]${cap}+bestaudio[ext=m4a]`,
    // 3-4: Instagram / TikTok pre-muxed single file (must come before split fallback)
    `best[ext=mp4][vcodec^=avc1]${cap}`,
    `best[ext=mp4]${cap}`,
    // 5-6: last-resort fallbacks (recoded to H.264/AAC by --recode-video)
    `bestvideo${cap}+bestaudio`,
    `best${cap}`,
  ].join("/");
}

/**
 * Flags for video downloads.
 *
 * We prefer H.264 + AAC at SELECTION time via -S (format sort), because most
 * platforms (YouTube, TikTok, Instagram) DO offer an H.264 rendition — picking
 * it avoids any re-encode at all.
 *
 * However, selection alone isn't a guarantee: Instagram sometimes only offers
 * HEVC/H.265 inside an .mp4 container, and yt-dlp's --recode-video SKIPS files
 * that are already .mp4 (confirmed yt-dlp behaviour). So the real guarantee is
 * a post-download codec check in the backend (see ensurePlayable in
 * download.js), which re-encodes to H.264 only when actually needed.
 */
const VIDEO_OUTPUT_ARGS = [
  "--merge-output-format", "mp4",
  // Prefer H.264 video + AAC audio; push HEVC/AV1/VP9 to the bottom.
  "-S", "vcodec:h264,res,acodec:aac",
];

/**
 * Get yt-dlp format args for the requested format/quality.
 *
 * Accepts the format values the frontend sends ("video", "audio", "thumbnail")
 * plus README aliases ("mp4", "mp3", "hd"). Unknown values fall back to video.
 *
 * @param {string} format - 'video' | 'audio' | 'thumbnail' | 'mp4' | 'mp3' | 'hd'
 * @param {string} quality - 'best' | '1080' | '720' | '480' | '360'
 * @returns {string[]} yt-dlp CLI args
 */
function getYtdlpArgs(format, quality = "best") {
  switch ((format || "").toLowerCase()) {
    case "audio":
    case "mp3":
      // Extract audio to MP3 (frontend "audio" button maps here)
      return ["-x", "--audio-format", "mp3", "--audio-quality", "0"];

    case "thumbnail":
      return ["--write-thumbnail", "--skip-download", "--convert-thumbnails", "jpg"];

    case "hd":
      // Force up to 1080p regardless of selected quality
      return ["-f", buildVideoSelector("1080"), ...VIDEO_OUTPUT_ARGS];

    case "video":
    case "mp4":
    default:
      return ["-f", buildVideoSelector(quality), ...VIDEO_OUTPUT_ARGS];
  }
}

module.exports = { detectPlatform, sanitizeFilename, getYtdlpArgs, PLATFORMS };
