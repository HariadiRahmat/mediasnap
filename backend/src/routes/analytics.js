/**
 * GET /api/analytics
 * Returns download statistics
 */

const express = require("express");
const router = express.Router();

router.get("/", (req, res) => {
  const analyticsTracker = req.app.get("analytics");
  res.json({ success: true, data: analyticsTracker.getStats() });
});

module.exports = router;
