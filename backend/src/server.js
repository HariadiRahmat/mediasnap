/**
 * MediaSnap Backend Server
 * Multi-platform media downloader using yt-dlp + FFmpeg
 */

const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const { createServer } = require("http");
const { Server } = require("socket.io");
const rateLimit = require("express-rate-limit");
const path = require("path");
const cron = require("node-cron");

const downloadRouter = require("./routes/download");
const infoRouter = require("./routes/info");
const analyticsRouter = require("./routes/analytics");
const { cleanupOldFiles } = require("./workers/cleanup");
const { analytics } = require("./utils/analytics");

const app = express();
const httpServer = createServer(app);

// Socket.io for realtime progress updates
const io = new Server(httpServer, {
  cors: {
    origin: process.env.FRONTEND_URL || "*",
    methods: ["GET", "POST"]
  }
});

// Make io accessible in routes
app.set("io", io);
app.set("analytics", analytics);

// Security middleware
app.use(helmet({ crossOriginResourcePolicy: false }));
app.use(cors({
  origin: process.env.FRONTEND_URL || "*",
  credentials: true
}));
app.use(express.json({ limit: "10kb" }));

// Rate limiting — 30 requests per minute per IP
const limiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Too many requests. Please slow down." }
});
app.use("/api", limiter);

// Static file serving for downloads
app.use("/files", express.static(
  path.join(__dirname, "../downloads"),
  { maxAge: "10m" }
));

// API routes
app.use("/api/info", infoRouter);
app.use("/api/download", downloadRouter);
app.use("/api/analytics", analyticsRouter);

// Health check
app.get("/health", (req, res) => {
  res.json({ status: "ok", timestamp: Date.now() });
});

// Socket.io connection handling
io.on("connection", (socket) => {
  console.log(`Client connected: ${socket.id}`);
  socket.on("disconnect", () => {
    console.log(`Client disconnected: ${socket.id}`);
  });
});

// Cleanup job — runs every 10 minutes, deletes files older than 10 min
cron.schedule("*/10 * * * *", () => {
  cleanupOldFiles();
});

const PORT = process.env.PORT || 3001;
// Bind to 0.0.0.0 (all interfaces), NOT localhost — otherwise the container
// is unreachable from outside on Koyeb/Render/Fly/etc.
const HOST = process.env.HOST || "0.0.0.0";
httpServer.listen(PORT, HOST, () => {
  console.log(`🚀 MediaSnap backend running on ${HOST}:${PORT}`);
  cleanupOldFiles(); // Clean on startup
});

module.exports = { app, io };
