/**
 * Cleanup worker — deletes download files older than 10 minutes
 * Prevents disk from filling up on free-tier servers
 */

const fs = require("fs");
const path = require("path");

const DOWNLOAD_DIR = path.join(__dirname, "../../downloads");
const MAX_AGE_MS = 10 * 60 * 1000; // 10 minutes

function cleanupOldFiles() {
  if (!fs.existsSync(DOWNLOAD_DIR)) {
    fs.mkdirSync(DOWNLOAD_DIR, { recursive: true });
    return;
  }

  const now = Date.now();
  let deleted = 0;

  try {
    const files = fs.readdirSync(DOWNLOAD_DIR);
    for (const file of files) {
      if (file === ".gitkeep") continue;
      const filePath = path.join(DOWNLOAD_DIR, file);
      const stat = fs.statSync(filePath);
      if (now - stat.mtimeMs > MAX_AGE_MS) {
        fs.unlinkSync(filePath);
        deleted++;
      }
    }
    if (deleted > 0) {
      console.log(`🗑️  Cleanup: deleted ${deleted} expired file(s)`);
    }
  } catch (err) {
    console.error("Cleanup error:", err.message);
  }
}

module.exports = { cleanupOldFiles };
