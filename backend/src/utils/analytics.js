/**
 * Simple in-memory analytics tracker
 * In production, swap this for a database (Redis, Postgres, etc.)
 */

const analytics = {
  totalDownloads: 0,
  platforms: {},
  formats: {},
  dailyStats: {},

  record(platform, format) {
    this.totalDownloads++;

    // Platform stats
    this.platforms[platform] = (this.platforms[platform] || 0) + 1;

    // Format stats
    this.formats[format] = (this.formats[format] || 0) + 1;

    // Daily stats
    const today = new Date().toISOString().split("T")[0];
    this.dailyStats[today] = (this.dailyStats[today] || 0) + 1;

    // Keep only last 30 days
    const keys = Object.keys(this.dailyStats).sort();
    if (keys.length > 30) {
      delete this.dailyStats[keys[0]];
    }
  },

  getStats() {
    const platformRanking = Object.entries(this.platforms)
      .sort((a, b) => b[1] - a[1])
      .map(([platform, count]) => ({ platform, count }));

    const formatRanking = Object.entries(this.formats)
      .sort((a, b) => b[1] - a[1])
      .map(([format, count]) => ({ format, count }));

    const last7Days = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = d.toISOString().split("T")[0];
      last7Days.push({ date: key, count: this.dailyStats[key] || 0 });
    }

    return {
      totalDownloads: this.totalDownloads,
      platforms: platformRanking,
      formats: formatRanking,
      last7Days
    };
  }
};

module.exports = { analytics };
