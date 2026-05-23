/**
 * yt-dlp binary resolver
 * Finds the yt-dlp executable in a portable way instead of hardcoding a path.
 *
 * Resolution order:
 *   1. YTDLP_PATH environment variable (explicit override)
 *   2. A list of common install locations
 *   3. Fall back to "yt-dlp" and let the OS resolve it via PATH
 *
 * The resolved value is cached after the first lookup.
 */

const fs = require("fs");
const { execSync } = require("child_process");

let cachedBin = null;

const COMMON_PATHS = [
  "/usr/local/bin/yt-dlp",
  "/usr/bin/yt-dlp",
  "/opt/homebrew/bin/yt-dlp",
  "/home/linuxbrew/.linuxbrew/bin/yt-dlp",
];

function resolveYtdlp() {
  if (cachedBin) return cachedBin;

  // 1. Explicit override
  if (process.env.YTDLP_PATH && fs.existsSync(process.env.YTDLP_PATH)) {
    cachedBin = process.env.YTDLP_PATH;
    return cachedBin;
  }

  // 2. Ask the OS where it is (works on Linux/macOS via `which`, Windows via `where`)
  try {
    const whichCmd = process.platform === "win32" ? "where yt-dlp" : "command -v yt-dlp";
    const found = execSync(whichCmd, { stdio: ["ignore", "pipe", "ignore"] })
      .toString()
      .trim()
      .split(/\r?\n/)[0];
    if (found && fs.existsSync(found)) {
      cachedBin = found;
      return cachedBin;
    }
  } catch {
    /* not found on PATH — keep looking */
  }

  // 3. Known install locations
  for (const p of COMMON_PATHS) {
    if (fs.existsSync(p)) {
      cachedBin = p;
      return cachedBin;
    }
  }

  // 4. Last resort — rely on PATH at spawn time
  cachedBin = "yt-dlp";
  return cachedBin;
}

/**
 * Returns true if yt-dlp appears to be installed and runnable.
 */
function isYtdlpAvailable() {
  try {
    execSync(`"${resolveYtdlp()}" --version`, { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

module.exports = { resolveYtdlp, isYtdlpAvailable };
