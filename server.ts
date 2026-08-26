import express from "express";
import path from "path";
import fs from "fs";
import { createServer as createViteServer } from "vite";
import dotenv from "dotenv";
import multer from "multer";
import jwt from "jsonwebtoken";
import { execFile } from "child_process";
import { GoogleGenAI, ThinkingLevel } from "@google/genai";

dotenv.config();

// --- Authentication Configuration ---
const JWT_SECRET = process.env.JWT_SECRET || "meeting-analyzer-secret-key-change-in-production";
const JWT_EXPIRY = "7d"; // Token expires in 7 days
const AUTH_USERNAME = process.env.AUTH_USERNAME || "admin";
const AUTH_PASSWORD = process.env.AUTH_PASSWORD || "admin123";

const app = express();
const PORT = Number(process.env.PORT) || 3050;

app.use(express.json({ limit: "300mb" }));
app.use(express.urlencoded({ extended: true, limit: "300mb" }));

// Increase default request timeout for large uploads
app.use((req, res, next) => {
  // Set 10 minute timeout for upload endpoints
  if (req.path.includes('/upload')) {
    req.setTimeout(600000); // 10 minutes
    res.setTimeout(600000);
  }
  next();
});

// --- Authentication Middleware ---
function authMiddleware(req: express.Request, res: express.Response, next: express.NextFunction) {
  // Support token via Authorization header or query param (for <audio>/<video> elements)
  let token: string | undefined;

  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    token = authHeader.split(" ")[1];
  } else if (req.query.token) {
    token = req.query.token as string;
  }

  if (!token) {
    return res.status(401).json({ success: false, error: "Authentication required." });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    (req as any).user = decoded;
    next();
  } catch (err: any) {
    return res.status(401).json({ success: false, error: "Invalid or expired token. Please login again." });
  }
}

// --- Login Endpoint (public) ---
app.post("/api/auth/login", (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({ success: false, error: "Username and password are required." });
  }

  if (username !== AUTH_USERNAME || password !== AUTH_PASSWORD) {
    return res.status(401).json({ success: false, error: "Invalid username or password." });
  }

  const token = jwt.sign({ username, loginAt: Date.now() }, JWT_SECRET, { expiresIn: JWT_EXPIRY });

  return res.json({
    success: true,
    token,
    expiresIn: JWT_EXPIRY,
    username,
  });
});

// --- Token Verification Endpoint (public) ---
app.get("/api/auth/verify", (req, res) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ success: false, error: "No token provided." });
  }

  const token = authHeader.split(" ")[1];
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as any;
    return res.json({ success: true, username: decoded.username });
  } catch (err: any) {
    return res.status(401).json({ success: false, error: "Token expired or invalid." });
  }
});

// --- Protect all /api/* routes except auth ---
app.use("/api", (req, res, next) => {
  // Allow auth routes through without token
  if (req.path.startsWith("/auth/")) {
    return next();
  }
  authMiddleware(req, res, next);
});

// Initialize Gemini Client
function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured in the environment.");
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

// Supported audio formats
const AUDIO_EXTENSIONS = new Set([".m4a", ".mp3", ".wav", ".aac", ".ogg", ".flac", ".webm", ".m4p"]);

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
}

function getAudioMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case ".m4a":
    case ".m4p":
      return "audio/mp4";
    case ".mp3":
      return "audio/mpeg";
    case ".wav":
      return "audio/wav";
    case ".aac":
      return "audio/aac";
    case ".ogg":
      return "audio/ogg";
    case ".flac":
      return "audio/flac";
    case ".webm":
      return "audio/webm";
    default:
      return "audio/mp4";
  }
}

interface DiscoveredFile {
  name: string;
  relativePath: string;
  absolutePath: string;
  sizeBytes: number;
  sizeFormatted: string;
  modifiedAt: string;
  extension: string;
  isM4a: boolean;
}

interface DiscoveredContextFile {
  name: string;
  relativePath: string;
  absolutePath: string;
  sizeBytes: number;
  sizeFormatted: string;
  modifiedAt: string;
  extension: string;
}

function scanForAudioFiles(): DiscoveredFile[] {
  const baseDir = process.cwd();
  const searchDirs = [
    baseDir,
    path.join(baseDir, "recordings"),
    path.join(baseDir, "audio"),
    path.join(baseDir, "assets"),
  ];

  const results: DiscoveredFile[] = [];
  const seenPaths = new Set<string>();

  for (const dir of searchDirs) {
    if (!fs.existsSync(dir)) continue;
    try {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isFile()) {
          const ext = path.extname(entry.name).toLowerCase();
          if (AUDIO_EXTENSIONS.has(ext)) {
            const absPath = path.join(dir, entry.name);
            if (!seenPaths.has(absPath)) {
              seenPaths.add(absPath);
              const stats = fs.statSync(absPath);
              const relPath = path.relative(baseDir, absPath);
              results.push({
                name: entry.name,
                relativePath: relPath,
                absolutePath: absPath,
                sizeBytes: stats.size,
                sizeFormatted: formatBytes(stats.size),
                modifiedAt: stats.mtime.toISOString(),
                extension: ext,
                isM4a: ext === ".m4a",
              });
            }
          }
        }
      }
    } catch (err) {
      console.error(`Error scanning directory ${dir}:`, err);
    }
  }

  // Sort: .m4a files first, then newest files first
  results.sort((a, b) => {
    if (a.isM4a && !b.isM4a) return -1;
    if (!a.isM4a && b.isM4a) return 1;
    return new Date(b.modifiedAt).getTime() - new Date(a.modifiedAt).getTime();
  });

  return results;
}

const RECORDINGS_DIR = path.join(process.cwd(), "recordings");
if (!fs.existsSync(RECORDINGS_DIR)) {
  fs.mkdirSync(RECORDINGS_DIR, { recursive: true });
}

const CONTEXT_DIR = path.join(process.cwd(), "context_files");
if (!fs.existsSync(CONTEXT_DIR)) {
  fs.mkdirSync(CONTEXT_DIR, { recursive: true });
}

function scanForContextFiles(): DiscoveredContextFile[] {
  const baseDir = process.cwd();
  const searchDirs = [
    CONTEXT_DIR,
    path.join(baseDir, "context_files"),
    path.join(baseDir, "documents"),
    path.join(baseDir, "slides"),
  ];

  const results: DiscoveredContextFile[] = [];
  const seenPaths = new Set<string>();

  for (const dir of searchDirs) {
    if (!fs.existsSync(dir)) continue;
    try {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isFile()) {
          const ext = path.extname(entry.name).toLowerCase();
          if (ext === ".pdf") {
            const absPath = path.join(dir, entry.name);
            if (!seenPaths.has(absPath)) {
              seenPaths.add(absPath);
              const stats = fs.statSync(absPath);
              const relPath = path.relative(baseDir, absPath);
              results.push({
                name: entry.name,
                relativePath: relPath,
                absolutePath: absPath,
                sizeBytes: stats.size,
                sizeFormatted: formatBytes(stats.size),
                modifiedAt: stats.mtime.toISOString(),
                extension: ext,
              });
            }
          }
        }
      }
    } catch (err) {
      console.error(`Error scanning context directory ${dir}:`, err);
    }
  }

  results.sort((a, b) => new Date(b.modifiedAt).getTime() - new Date(a.modifiedAt).getTime());
  return results;
}

const audioStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    if (!fs.existsSync(RECORDINGS_DIR)) {
      fs.mkdirSync(RECORDINGS_DIR, { recursive: true });
    }
    cb(null, RECORDINGS_DIR);
  },
  filename: (_req, file, cb) => {
    const originalName = file.originalname;
    const ext = path.extname(originalName).toLowerCase();
    const baseName = path.basename(originalName, ext).replace(/[^a-zA-Z0-9_\- ]/g, "_");
    let finalName = `${baseName}${ext}`;
    let counter = 1;
    while (fs.existsSync(path.join(RECORDINGS_DIR, finalName))) {
      finalName = `${baseName}_${counter}${ext}`;
      counter++;
    }
    cb(null, finalName);
  },
});

const uploadAudio = multer({
  storage: audioStorage,
  limits: {
    fileSize: 300 * 1024 * 1024, // 300MB limit
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (AUDIO_EXTENSIONS.has(ext) || file.mimetype.startsWith("audio/")) {
      cb(null, true);
    } else {
      cb(new Error(`Unsupported file type: ${ext}. Please upload an audio file (.m4a, .mp3, .wav, .aac, .ogg, .flac, .webm)`));
    }
  },
});

const contextStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    if (!fs.existsSync(CONTEXT_DIR)) {
      fs.mkdirSync(CONTEXT_DIR, { recursive: true });
    }
    cb(null, CONTEXT_DIR);
  },
  filename: (_req, file, cb) => {
    const originalName = file.originalname;
    const ext = path.extname(originalName).toLowerCase();
    const baseName = path.basename(originalName, ext).replace(/[^a-zA-Z0-9_\- ]/g, "_");
    let finalName = `${baseName}${ext}`;
    let counter = 1;
    while (fs.existsSync(path.join(CONTEXT_DIR, finalName))) {
      finalName = `${baseName}_${counter}${ext}`;
      counter++;
    }
    cb(null, finalName);
  },
});

const uploadContext = multer({
  storage: contextStorage,
  limits: {
    fileSize: 100 * 1024 * 1024, // 100MB per PDF file
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ext === ".pdf" || file.mimetype === "application/pdf") {
      cb(null, true);
    } else {
      cb(new Error(`Unsupported file type: ${ext}. Please upload a PDF file (.pdf) such as an exported presentation slide deck or document.`));
    }
  },
});

// --- Video Upload Configuration ---
const VIDEOS_DIR = path.join(process.cwd(), "videos_temp");
if (!fs.existsSync(VIDEOS_DIR)) {
  fs.mkdirSync(VIDEOS_DIR, { recursive: true });
}

const VIDEO_EXTENSIONS = new Set([".mp4", ".mov", ".webm", ".mkv", ".avi", ".flv", ".wmv", ".m4v"]);

const videoStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    if (!fs.existsSync(VIDEOS_DIR)) {
      fs.mkdirSync(VIDEOS_DIR, { recursive: true });
    }
    cb(null, VIDEOS_DIR);
  },
  filename: (_req, file, cb) => {
    const originalName = file.originalname;
    const ext = path.extname(originalName).toLowerCase();
    const baseName = path.basename(originalName, ext).replace(/[^a-zA-Z0-9_\- ]/g, "_");
    let finalName = `${baseName}${ext}`;
    let counter = 1;
    while (fs.existsSync(path.join(VIDEOS_DIR, finalName))) {
      finalName = `${baseName}_${counter}${ext}`;
      counter++;
    }
    cb(null, finalName);
  },
});

const uploadVideo = multer({
  storage: videoStorage,
  limits: {
    fileSize: 2 * 1024 * 1024 * 1024, // 2GB limit for video
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (VIDEO_EXTENSIONS.has(ext) || file.mimetype.startsWith("video/")) {
      cb(null, true);
    } else {
      cb(new Error(`Unsupported file type: ${ext}. Please upload a video file (.mp4, .mov, .webm, .mkv, .avi)`));
    }
  },
});

// 1. Upload audio recording endpoint
app.post("/api/upload-recording", (req, res) => {
  console.log(`[AUDIO UPLOAD] Started - Content-Length: ${req.headers['content-length']}, Content-Type: ${req.headers['content-type']}`);
  uploadAudio.single("audio")(req, res, (err: any) => {
    if (err) {
      console.error(`[AUDIO UPLOAD] Multer error: ${err.message}`, { code: err.code, field: err.field });
      return res.status(400).json({ success: false, error: err.message || "Failed to upload audio file." });
    }

    if (!req.file) {
      return res.status(400).json({ success: false, error: "No audio file was uploaded." });
    }

    try {
      const absPath = req.file.path;
      const stats = fs.statSync(absPath);
      const ext = path.extname(req.file.filename).toLowerCase();
      const relPath = path.relative(process.cwd(), absPath);

      const fileInfo: DiscoveredFile = {
        name: req.file.filename,
        relativePath: relPath,
        absolutePath: absPath,
        sizeBytes: stats.size,
        sizeFormatted: formatBytes(stats.size),
        modifiedAt: stats.mtime.toISOString(),
        extension: ext,
        isM4a: ext === ".m4a",
      };

      return res.json({
        success: true,
        file: fileInfo,
        message: `Audio file "${fileInfo.name}" uploaded successfully.`,
      });
    } catch (processErr: any) {
      console.error("Post-upload processing error:", processErr);
      return res.status(500).json({ success: false, error: processErr.message || "Failed to process uploaded file." });
    }
  });
});

// 2. Upload context PDF file(s) endpoint
app.post("/api/upload-context", (req, res) => {
  uploadContext.array("files", 10)(req, res, (err: any) => {
    if (err) {
      console.error("Context upload error:", err);
      return res.status(400).json({ success: false, error: err.message || "Failed to upload PDF context file(s)." });
    }

    const uploadedFiles = req.files as Express.Multer.File[] | undefined;
    if (!uploadedFiles || uploadedFiles.length === 0) {
      return res.status(400).json({ success: false, error: "No PDF files were uploaded." });
    }

    try {
      const results: DiscoveredContextFile[] = uploadedFiles.map((file) => {
        const absPath = file.path;
        const stats = fs.statSync(absPath);
        const ext = path.extname(file.filename).toLowerCase();
        const relPath = path.relative(process.cwd(), absPath);
        return {
          name: file.filename,
          relativePath: relPath,
          absolutePath: absPath,
          sizeBytes: stats.size,
          sizeFormatted: formatBytes(stats.size),
          modifiedAt: stats.mtime.toISOString(),
          extension: ext,
        };
      });

      return res.json({
        success: true,
        files: results,
        file: results[0],
        message: `${results.length} context PDF file(s) uploaded successfully.`,
      });
    } catch (processErr: any) {
      console.error("Context post-upload processing error:", processErr);
      return res.status(500).json({ success: false, error: processErr.message || "Failed to process uploaded PDF context files." });
    }
  });
});

// 3. List audio files in the folder
app.get("/api/audio-files", (_req, res) => {
  try {
    const files = scanForAudioFiles();
    res.json({ success: true, files, count: files.length });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 4. List context PDF files
app.get("/api/context-files", (_req, res) => {
  try {
    const files = scanForContextFiles();
    res.json({ success: true, files, count: files.length });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 5. Delete context file
app.post("/api/delete-context-file", (req, res) => {
  try {
    const { filePath } = req.body;
    if (!filePath) {
      return res.status(400).json({ success: false, error: "filePath is required." });
    }
    const safePath = path.normalize(filePath).replace(/^(\.\.[\/\\])+/, "");
    const absPath = path.resolve(process.cwd(), safePath);

    if (fs.existsSync(absPath)) {
      fs.unlinkSync(absPath);
    }
    return res.json({ success: true, message: "Context PDF file deleted successfully." });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

// 5b. Delete audio recording file
app.post("/api/delete-recording", (req, res) => {
  try {
    const { filePath } = req.body;
    if (!filePath) {
      return res.status(400).json({ success: false, error: "filePath is required." });
    }
    const safePath = path.normalize(filePath).replace(/^(\.\.[\/\\])+/, "");
    const absPath = path.resolve(process.cwd(), safePath);

    // Verify the file has an audio extension before deleting
    const ext = path.extname(absPath).toLowerCase();
    if (!AUDIO_EXTENSIONS.has(ext)) {
      return res.status(400).json({ success: false, error: "File is not a recognized audio file." });
    }

    if (fs.existsSync(absPath)) {
      fs.unlinkSync(absPath);
    }
    return res.json({ success: true, message: "Audio recording deleted successfully." });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

// 6. Upload video and extract audio
app.post("/api/upload-video", (req, res) => {
  console.log(`[VIDEO UPLOAD] Started - Content-Length: ${req.headers['content-length']}, Content-Type: ${req.headers['content-type']}`);
  uploadVideo.single("video")(req, res, (err: any) => {
    if (err) {
      console.error(`[VIDEO UPLOAD] Multer error: ${err.message}`, { code: err.code, field: err.field, size: req.headers['content-length'] });
      return res.status(400).json({ success: false, error: err.message || "Failed to upload video file." });
    }

    if (!req.file) {
      console.error("[VIDEO UPLOAD] No file received in request");
      return res.status(400).json({ success: false, error: "No video file was uploaded." });
    }

    console.log(`[VIDEO UPLOAD] File received: ${req.file.originalname} (${formatBytes(req.file.size)}), saved to: ${req.file.path}`);

    const videoPath = req.file.path;
    const videoBaseName = path.basename(req.file.filename, path.extname(req.file.filename));
    const audioFileName = `${videoBaseName}_extracted.mp3`;
    const audioOutputPath = path.join(RECORDINGS_DIR, audioFileName);

    // Extract audio using ffmpeg
    const ffmpegArgs = [
      "-i", videoPath,
      "-vn",              // no video
      "-acodec", "libmp3lame",
      "-ab", "192k",      // 192kbps bitrate
      "-ar", "44100",     // 44.1kHz sample rate
      "-y",               // overwrite output
      audioOutputPath
    ];

    console.log(`[VIDEO UPLOAD] Starting ffmpeg extraction: ${videoPath} -> ${audioOutputPath}`);
    execFile("ffmpeg", ffmpegArgs, { maxBuffer: 10 * 1024 * 1024 }, (error, _stdout, stderr) => {
      // Clean up the temp video file regardless of outcome
      try {
        if (fs.existsSync(videoPath)) {
          fs.unlinkSync(videoPath);
          console.log(`[VIDEO UPLOAD] Cleaned up temp video: ${videoPath}`);
        }
      } catch (cleanupErr) {
        console.error("[VIDEO UPLOAD] Failed to clean up video file:", cleanupErr);
      }

      if (error) {
        console.error(`[VIDEO UPLOAD] FFmpeg error: ${error.message}`);
        console.error(`[VIDEO UPLOAD] FFmpeg stderr: ${stderr}`);
        return res.status(500).json({
          success: false,
          error: "Failed to extract audio from video. Ensure ffmpeg is installed on the server.",
        });
      }

      console.log(`[VIDEO UPLOAD] FFmpeg extraction complete: ${audioOutputPath}`);

      // Return the extracted audio file info
      try {
        const stats = fs.statSync(audioOutputPath);
        const ext = path.extname(audioFileName).toLowerCase();
        const relPath = path.relative(process.cwd(), audioOutputPath);

        const fileInfo: DiscoveredFile = {
          name: audioFileName,
          relativePath: relPath,
          absolutePath: audioOutputPath,
          sizeBytes: stats.size,
          sizeFormatted: formatBytes(stats.size),
          modifiedAt: stats.mtime.toISOString(),
          extension: ext,
          isM4a: ext === ".m4a",
        };

        return res.json({
          success: true,
          file: fileInfo,
          message: `Audio extracted from "${req.file!.originalname}" successfully.`,
        });
      } catch (statErr: any) {
        return res.status(500).json({ success: false, error: statErr.message || "Failed to read extracted audio file." });
      }
    });
  });
});

// 7. Chunked upload endpoints (shared for both video and audio)
const CHUNKS_DIR = path.join(process.cwd(), "chunks_temp");
if (!fs.existsSync(CHUNKS_DIR)) {
  fs.mkdirSync(CHUNKS_DIR, { recursive: true });
}

// Auto-cleaner: delete chunk directories and video temp files older than 1 hour
setInterval(() => {
  const ONE_HOUR = 60 * 60 * 1000;
  const now = Date.now();

  // Clean chunks_temp/
  try {
    if (fs.existsSync(CHUNKS_DIR)) {
      for (const dir of fs.readdirSync(CHUNKS_DIR)) {
        const dirPath = path.join(CHUNKS_DIR, dir);
        const stat = fs.statSync(dirPath);
        if (now - stat.mtimeMs > ONE_HOUR) {
          fs.rmSync(dirPath, { recursive: true, force: true });
          console.log(`[AUTO-CLEANUP] Deleted stale chunks: ${dirPath}`);
        }
      }
    }
  } catch (err) {
    console.error("[AUTO-CLEANUP] Error cleaning chunks_temp:", err);
  }

  // Clean videos_temp/
  try {
    if (fs.existsSync(VIDEOS_DIR)) {
      for (const file of fs.readdirSync(VIDEOS_DIR)) {
        const filePath = path.join(VIDEOS_DIR, file);
        const stat = fs.statSync(filePath);
        if (now - stat.mtimeMs > ONE_HOUR) {
          fs.unlinkSync(filePath);
          console.log(`[AUTO-CLEANUP] Deleted stale video: ${filePath}`);
        }
      }
    }
  } catch (err) {
    console.error("[AUTO-CLEANUP] Error cleaning videos_temp:", err);
  }

  // Clean stale in-memory upload sessions
  for (const [uploadId, upload] of chunkedUploads.entries()) {
    if (now - upload.createdAt > ONE_HOUR) {
      chunkedUploads.delete(uploadId);
      console.log(`[AUTO-CLEANUP] Removed stale upload session: ${uploadId}`);
    }
  }
}, 15 * 60 * 1000); // Run every 15 minutes

// Track active chunked uploads in memory
const chunkedUploads = new Map<string, { fileName: string; fileType: "video" | "audio"; totalChunks: number; receivedChunks: Set<number>; createdAt: number }>();

// 7a. Initialize chunked upload (works for both video and audio)
app.post("/api/chunked-upload/init", (req, res) => {
  try {
    const { fileName, fileSize, totalChunks, fileType } = req.body;
    if (!fileName || !fileSize || !totalChunks || !fileType) {
      return res.status(400).json({ success: false, error: "fileName, fileSize, totalChunks, and fileType are required." });
    }

    if (fileType !== "video" && fileType !== "audio") {
      return res.status(400).json({ success: false, error: "fileType must be 'video' or 'audio'." });
    }

    const uploadId = `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    const uploadDir = path.join(CHUNKS_DIR, uploadId);
    fs.mkdirSync(uploadDir, { recursive: true });

    chunkedUploads.set(uploadId, {
      fileName,
      fileType,
      totalChunks,
      receivedChunks: new Set(),
      createdAt: Date.now(),
    });

    console.log(`[CHUNKED UPLOAD] Initialized: ${uploadId}, type: ${fileType}, file: ${fileName}, size: ${formatBytes(fileSize)}, chunks: ${totalChunks}`);

    return res.json({ success: true, uploadId });
  } catch (err: any) {
    console.error("[CHUNKED UPLOAD] Init error:", err.message);
    return res.status(500).json({ success: false, error: err.message });
  }
});

// 7b. Upload a single chunk
const chunkUpload = multer({
  storage: multer.diskStorage({
    destination: (req, _file, cb) => {
      const uploadId = req.query.uploadId as string;
      if (!uploadId) {
        return cb(new Error("uploadId query parameter is required"), "");
      }
      const uploadDir = path.join(CHUNKS_DIR, uploadId);
      if (!fs.existsSync(uploadDir)) {
        fs.mkdirSync(uploadDir, { recursive: true });
      }
      cb(null, uploadDir);
    },
    filename: (req, _file, cb) => {
      const chunkIndex = req.query.chunkIndex as string;
      cb(null, `chunk_${chunkIndex || '0'}`);
    },
  }),
  limits: { fileSize: 20 * 1024 * 1024 }, // 20MB per chunk max
});

app.post("/api/chunked-upload/chunk", (req, res) => {
  chunkUpload.single("chunk")(req, res, (err: any) => {
    if (err) {
      console.error(`[CHUNKED UPLOAD] Chunk error: ${err.message}`);
      return res.status(400).json({ success: false, error: err.message });
    }

    const uploadId = req.query.uploadId as string;
    const chunkIndex = parseInt(req.query.chunkIndex as string, 10);

    if (!uploadId || isNaN(chunkIndex)) {
      return res.status(400).json({ success: false, error: "uploadId and chunkIndex query params are required." });
    }

    const upload = chunkedUploads.get(uploadId);
    if (!upload) {
      return res.status(404).json({ success: false, error: "Upload session not found. It may have expired." });
    }

    upload.receivedChunks.add(chunkIndex);
    console.log(`[CHUNKED UPLOAD] ${uploadId} - Chunk ${chunkIndex + 1}/${upload.totalChunks} received`);

    return res.json({
      success: true,
      chunkIndex,
      receivedChunks: upload.receivedChunks.size,
      totalChunks: upload.totalChunks,
    });
  });
});

// Helper: reassemble chunks into a single file
async function reassembleChunks(uploadId: string, outputPath: string, totalChunks: number): Promise<void> {
  const uploadDir = path.join(CHUNKS_DIR, uploadId);
  const writeStream = fs.createWriteStream(outputPath);

  for (let i = 0; i < totalChunks; i++) {
    const chunkPath = path.join(uploadDir, `chunk_${i}`);
    if (!fs.existsSync(chunkPath)) {
      writeStream.close();
      throw new Error(`Chunk ${i} is missing.`);
    }
    const chunkData = fs.readFileSync(chunkPath);
    writeStream.write(chunkData);
  }

  await new Promise<void>((resolve, reject) => {
    writeStream.on("finish", resolve);
    writeStream.on("error", reject);
    writeStream.end();
  });

  // Clean up chunk directory
  try {
    fs.rmSync(uploadDir, { recursive: true, force: true });
  } catch (e) {
    console.error(`[CHUNKED UPLOAD] Failed to clean chunks dir: ${uploadDir}`);
  }
}

// 7c. Complete chunked upload for VIDEO - reassemble and extract audio via ffmpeg
app.post("/api/chunked-upload/complete-video", async (req, res) => {
  try {
    const { uploadId } = req.body;
    if (!uploadId) {
      return res.status(400).json({ success: false, error: "uploadId is required." });
    }

    const upload = chunkedUploads.get(uploadId);
    if (!upload) {
      return res.status(404).json({ success: false, error: "Upload session not found." });
    }

    if (upload.receivedChunks.size !== upload.totalChunks) {
      return res.status(400).json({
        success: false,
        error: `Missing chunks: received ${upload.receivedChunks.size}/${upload.totalChunks}`,
      });
    }

    const ext = path.extname(upload.fileName).toLowerCase();
    const baseName = path.basename(upload.fileName, ext).replace(/[^a-zA-Z0-9_\- ]/g, "_");
    const videoFileName = `${baseName}${ext}`;
    const videoPath = path.join(VIDEOS_DIR, videoFileName);

    console.log(`[CHUNKED UPLOAD] ${uploadId} - Reassembling ${upload.totalChunks} chunks into video: ${videoPath}`);
    await reassembleChunks(uploadId, videoPath, upload.totalChunks);
    chunkedUploads.delete(uploadId);

    console.log(`[CHUNKED UPLOAD] ${uploadId} - Reassembly complete (${formatBytes(fs.statSync(videoPath).size)}), starting ffmpeg`);

    // Extract audio using ffmpeg
    const audioFileName = `${baseName}_extracted.mp3`;
    const audioOutputPath = path.join(RECORDINGS_DIR, audioFileName);

    const ffmpegArgs = [
      "-i", videoPath,
      "-vn",
      "-acodec", "libmp3lame",
      "-ab", "192k",
      "-ar", "44100",
      "-y",
      audioOutputPath
    ];

    execFile("ffmpeg", ffmpegArgs, { maxBuffer: 10 * 1024 * 1024 }, (error, _stdout, stderr) => {
      // Clean up video file
      try {
        if (fs.existsSync(videoPath)) {
          fs.unlinkSync(videoPath);
          console.log(`[CHUNKED UPLOAD] Cleaned up video: ${videoPath}`);
        }
      } catch (cleanupErr) {
        console.error("[CHUNKED UPLOAD] Failed to clean up video:", cleanupErr);
      }

      if (error) {
        console.error(`[CHUNKED UPLOAD] FFmpeg error: ${error.message}`);
        console.error(`[CHUNKED UPLOAD] FFmpeg stderr: ${stderr}`);
        return res.status(500).json({
          success: false,
          error: "Failed to extract audio from video. Ensure ffmpeg is installed.",
        });
      }

      try {
        const stats = fs.statSync(audioOutputPath);
        const audioExt = path.extname(audioFileName).toLowerCase();
        const relPath = path.relative(process.cwd(), audioOutputPath);

        const fileInfo: DiscoveredFile = {
          name: audioFileName,
          relativePath: relPath,
          absolutePath: audioOutputPath,
          sizeBytes: stats.size,
          sizeFormatted: formatBytes(stats.size),
          modifiedAt: stats.mtime.toISOString(),
          extension: audioExt,
          isM4a: audioExt === ".m4a",
        };

        console.log(`[CHUNKED UPLOAD] Complete! Extracted: ${audioFileName} (${fileInfo.sizeFormatted})`);
        return res.json({
          success: true,
          file: fileInfo,
          message: `Audio extracted from "${upload.fileName}" successfully.`,
        });
      } catch (statErr: any) {
        return res.status(500).json({ success: false, error: statErr.message });
      }
    });
  } catch (err: any) {
    console.error("[CHUNKED UPLOAD] Complete-video error:", err.message);
    return res.status(500).json({ success: false, error: err.message });
  }
});

// 7d. Complete chunked upload for AUDIO - reassemble directly into recordings/
app.post("/api/chunked-upload/complete-audio", async (req, res) => {
  try {
    const { uploadId } = req.body;
    if (!uploadId) {
      return res.status(400).json({ success: false, error: "uploadId is required." });
    }

    const upload = chunkedUploads.get(uploadId);
    if (!upload) {
      return res.status(404).json({ success: false, error: "Upload session not found." });
    }

    if (upload.receivedChunks.size !== upload.totalChunks) {
      return res.status(400).json({
        success: false,
        error: `Missing chunks: received ${upload.receivedChunks.size}/${upload.totalChunks}`,
      });
    }

    const ext = path.extname(upload.fileName).toLowerCase();
    const baseName = path.basename(upload.fileName, ext).replace(/[^a-zA-Z0-9_\- ]/g, "_");

    // Ensure unique filename in recordings
    let audioFileName = `${baseName}${ext}`;
    let counter = 1;
    while (fs.existsSync(path.join(RECORDINGS_DIR, audioFileName))) {
      audioFileName = `${baseName}_${counter}${ext}`;
      counter++;
    }

    const audioOutputPath = path.join(RECORDINGS_DIR, audioFileName);

    console.log(`[CHUNKED UPLOAD] ${uploadId} - Reassembling ${upload.totalChunks} chunks into audio: ${audioOutputPath}`);
    await reassembleChunks(uploadId, audioOutputPath, upload.totalChunks);
    chunkedUploads.delete(uploadId);

    const stats = fs.statSync(audioOutputPath);
    const relPath = path.relative(process.cwd(), audioOutputPath);

    const fileInfo: DiscoveredFile = {
      name: audioFileName,
      relativePath: relPath,
      absolutePath: audioOutputPath,
      sizeBytes: stats.size,
      sizeFormatted: formatBytes(stats.size),
      modifiedAt: stats.mtime.toISOString(),
      extension: ext,
      isM4a: ext === ".m4a",
    };

    console.log(`[CHUNKED UPLOAD] Audio complete! Saved: ${audioFileName} (${fileInfo.sizeFormatted})`);
    return res.json({
      success: true,
      file: fileInfo,
      message: `Audio file "${audioFileName}" uploaded successfully.`,
    });
  } catch (err: any) {
    console.error("[CHUNKED UPLOAD] Complete-audio error:", err.message);
    return res.status(500).json({ success: false, error: err.message });
  }
});

// 8. Download extracted audio file
app.get("/api/download-audio", (req, res) => {
  try {
    const relPath = req.query.path as string;
    if (!relPath) {
      return res.status(400).json({ success: false, error: "path query parameter is required." });
    }

    const safePath = path.normalize(relPath).replace(/^(\.\.[\/\\])+/, "");
    const absPath = path.resolve(process.cwd(), safePath);

    if (!fs.existsSync(absPath)) {
      return res.status(404).json({ success: false, error: "Audio file not found." });
    }

    const fileName = path.basename(absPath);
    res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);
    res.setHeader("Content-Type", "audio/mpeg");
    fs.createReadStream(absPath).pipe(res);
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// 8. Stream audio for client-side playback
app.get("/api/audio-stream", (req, res) => {
  try {
    const relPath = req.query.path as string;
    if (!relPath) {
      return res.status(400).send("Path query parameter is required");
    }

    const safePath = path.normalize(relPath).replace(/^(\.\.[\/\\])+/, "");
    const absPath = path.resolve(process.cwd(), safePath);

    if (!fs.existsSync(absPath)) {
      return res.status(404).send("Audio file not found");
    }

    const mimeType = getAudioMimeType(absPath);
    const stat = fs.statSync(absPath);
    const fileSize = stat.size;
    const range = req.headers.range;

    if (range) {
      const parts = range.replace(/bytes=/, "").split("-");
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
      const chunksize = end - start + 1;
      const file = fs.createReadStream(absPath, { start, end });
      const head = {
        "Content-Range": `bytes ${start}-${end}/${fileSize}`,
        "Accept-Ranges": "bytes",
        "Content-Length": chunksize,
        "Content-Type": mimeType,
      };
      res.writeHead(206, head);
      file.pipe(res);
    } else {
      const head = {
        "Content-Length": fileSize,
        "Content-Type": mimeType,
        "Accept-Ranges": "bytes",
      };
      res.writeHead(200, head);
      fs.createReadStream(absPath).pipe(res);
    }
  } catch (err: any) {
    console.error("Audio stream error:", err);
    res.status(500).send(err.message);
  }
});

// Helper function to prepare audio part (inline base64 or Files API)
async function prepareAudioPart(
  ai: GoogleGenAI,
  targetFile: DiscoveredFile,
  onStatus?: (msg: string) => void
) {
  const mimeType = getAudioMimeType(targetFile.absolutePath);

  if (targetFile.sizeBytes <= 15 * 1024 * 1024) {
    if (onStatus) onStatus("Encoding audio recording for fast direct analysis...");
    const buffer = fs.readFileSync(targetFile.absolutePath);
    return {
      inlineData: {
        mimeType,
        data: buffer.toString("base64"),
      },
    };
  } else {
    if (onStatus)
      onStatus(`Uploading audio recording (${targetFile.sizeFormatted}) to Gemini Files API...`);
    const uploadResult = await ai.files.upload({
      file: targetFile.absolutePath,
      config: { mimeType },
    });

    let fileInfo = await ai.files.get({ name: uploadResult.name! });
    while (fileInfo.state === "PROCESSING") {
      if (onStatus) onStatus("Processing audio recording in Gemini Files API...");
      await new Promise((r) => setTimeout(r, 2000));
      fileInfo = await ai.files.get({ name: uploadResult.name! });
    }

    if (fileInfo.state === "FAILED") {
      throw new Error("Gemini audio file processing failed.");
    }

    return {
      fileData: {
        fileUri: fileInfo.uri!,
        mimeType: fileInfo.mimeType || mimeType,
      },
    };
  }
}

// Helper function to prepare native PDF context parts sent directly as application/pdf to Gemini
async function prepareContextParts(
  ai: GoogleGenAI,
  contextPaths: string[],
  onStatus?: (msg: string) => void
): Promise<{ parts: any[]; processedNames: string[] }> {
  const parts: any[] = [];
  const processedNames: string[] = [];
  const baseDir = process.cwd();

  for (const itemPath of contextPaths) {
    const safePath = path.normalize(itemPath).replace(/^(\.\.[\/\\])+/, "");
    const absPath = path.isAbsolute(safePath) ? safePath : path.resolve(baseDir, safePath);
    if (!fs.existsSync(absPath)) {
      console.warn(`Context PDF not found: ${absPath}`);
      continue;
    }

    const fileName = path.basename(absPath);
    const stats = fs.statSync(absPath);
    processedNames.push(fileName);

    if (onStatus) onStatus(`Processing PDF presentation/document: ${fileName} (${formatBytes(stats.size)})...`);

    // Pass PDF directly to Gemini multimodal API as native application/pdf
    if (stats.size <= 15 * 1024 * 1024) {
      if (onStatus) onStatus(`Encoding ${fileName} as native PDF for Gemini multimodal analysis...`);
      const buffer = fs.readFileSync(absPath);
      parts.push({
        inlineData: {
          mimeType: "application/pdf",
          data: buffer.toString("base64"),
        },
      });
    } else {
      if (onStatus) onStatus(`Uploading PDF ${fileName} (${formatBytes(stats.size)}) to Gemini Files API...`);
      const uploadResult = await ai.files.upload({
        file: absPath,
        config: { mimeType: "application/pdf" },
      });
      let fileInfo = await ai.files.get({ name: uploadResult.name! });
      while (fileInfo.state === "PROCESSING") {
        if (onStatus) onStatus(`Processing PDF ${fileName} in Gemini Files API...`);
        await new Promise((r) => setTimeout(r, 1500));
        fileInfo = await ai.files.get({ name: uploadResult.name! });
      }
      parts.push({
        fileData: {
          fileUri: fileInfo.uri!,
          mimeType: fileInfo.mimeType || "application/pdf",
        },
      });
    }
  }

  return { parts, processedNames };
}

function buildMeetingPrompt(contextNames: string[]): string {
  if (!contextNames || contextNames.length === 0) {
    return "Write a detailed summary of the meeting and action points for each person.";
  }

  const fileListStr = contextNames.map((n) => `"${n}"`).join(", ");
  return `You are analyzing a meeting recording along with ${contextNames.length} accompanying presentation/document PDF file(s) presented during the meeting: ${fileListStr}.

Please synthesize both the spoken dialogue from the audio recording and the accompanying presentation slide deck / document PDF(s) to produce a comprehensive, structured meeting report:

1. Executive Summary: High-level overview of the meeting purpose, key topics, and major conclusions.
2. Discussion Points & Presentation Synthesis: Synthesize what was discussed verbally with what was shown on the presentation slides, charts, diagrams, or document pages. Cross-reference specific slides, topics, metrics, or graphs where appropriate.
3. Key Decisions & Approvals: Detail every decision reached, agreement finalized, or direction approved.
4. Action Items & Next Steps by Person: Clearly list tasks, assigned owners, and any stated deadlines or dependencies mentioned during the meeting or outlined in the slide deck.`;
}

// 7. Analyze Meeting Recording with Gemini (REST Endpoint)
app.post("/api/analyze-recording", async (req, res) => {
  try {
    const { filePath, contextFilePaths = [] } = req.body;
    const allFiles = scanForAudioFiles();

    let targetFile: DiscoveredFile | undefined;
    if (filePath) {
      targetFile = allFiles.find(
        (f) => f.relativePath === filePath || f.name === filePath || f.absolutePath === filePath
      );
      if (!targetFile) {
        const abs = path.resolve(process.cwd(), filePath);
        if (fs.existsSync(abs)) {
          const stats = fs.statSync(abs);
          targetFile = {
            name: path.basename(abs),
            relativePath: path.relative(process.cwd(), abs),
            absolutePath: abs,
            sizeBytes: stats.size,
            sizeFormatted: formatBytes(stats.size),
            modifiedAt: stats.mtime.toISOString(),
            extension: path.extname(abs).toLowerCase(),
            isM4a: path.extname(abs).toLowerCase() === ".m4a",
          };
        }
      }
    } else {
      targetFile = allFiles[0];
    }

    if (!targetFile) {
      return res.status(404).json({
        success: false,
        error:
          "No audio file (.m4a, .mp3, .wav) found in the folder. Please place your audio file in the project folder or recordings directory.",
      });
    }

    const ai = getGeminiClient();
    const audioPart = await prepareAudioPart(ai, targetFile);
    const { parts: contextParts, processedNames } = await prepareContextParts(ai, contextFilePaths);
    const PROMPT = buildMeetingPrompt(processedNames);

    const modelsToTry = ["gemini-3.7-flash", "gemini-3.5-flash", "gemini-3-flash-preview"];
    let response: any = null;
    let usedModel = "gemini-3.7-flash";

    for (const model of modelsToTry) {
      try {
        usedModel = model;
        response = await ai.models.generateContent({
          model,
          contents: [audioPart, ...contextParts, { text: PROMPT }],
          config: {
            thinkingConfig: {
              thinkingLevel: ThinkingLevel.HIGH,
            },
          },
        });
        if (response && response.text) break;
      } catch (err: any) {
        console.warn(`Model ${model} failed, trying fallback:`, err.message);
        if (model === modelsToTry[modelsToTry.length - 1]) throw err;
      }
    }

    const outputText = response?.text || "No summary text generated.";

    return res.json({
      success: true,
      fileName: targetFile.name,
      fileSize: targetFile.sizeFormatted,
      contextFiles: processedNames,
      analyzedAt: new Date().toISOString(),
      model: usedModel,
      thinkingLevel: "HIGH",
      mediaResolution: "HIGH",
      prompt: PROMPT,
      content: outputText,
    });
  } catch (error: any) {
    console.error("Analysis error:", error);
    return res.status(500).json({
      success: false,
      error: error.message || "Failed to analyze audio recording.",
    });
  }
});

// 8. Streaming Analysis SSE Endpoint
app.post("/api/analyze-recording/stream", async (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");

  const sendEvent = (data: any) => {
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };

  try {
    const { filePath, contextFilePaths = [] } = req.body;
    const allFiles = scanForAudioFiles();

    let targetFile: DiscoveredFile | undefined;
    if (filePath) {
      targetFile = allFiles.find(
        (f) => f.relativePath === filePath || f.name === filePath || f.absolutePath === filePath
      );
      if (!targetFile) {
        const abs = path.resolve(process.cwd(), filePath);
        if (fs.existsSync(abs)) {
          const stats = fs.statSync(abs);
          targetFile = {
            name: path.basename(abs),
            relativePath: path.relative(process.cwd(), abs),
            absolutePath: abs,
            sizeBytes: stats.size,
            sizeFormatted: formatBytes(stats.size),
            modifiedAt: stats.mtime.toISOString(),
            extension: path.extname(abs).toLowerCase(),
            isM4a: path.extname(abs).toLowerCase() === ".m4a",
          };
        }
      }
    } else {
      targetFile = allFiles[0];
    }

    if (!targetFile) {
      sendEvent({
        type: "error",
        error:
          "No audio file (.m4a, .mp3, .wav) found in the folder. Please add your meeting audio file into the workspace folder.",
      });
      return res.end();
    }

    sendEvent({
      type: "status",
      status: `Detected recording: ${targetFile.name} (${targetFile.sizeFormatted})...`,
      fileName: targetFile.name,
      fileSize: targetFile.sizeFormatted,
    });

    const ai = getGeminiClient();

    const audioPart = await prepareAudioPart(ai, targetFile, (statusMsg) => {
      sendEvent({ type: "status", status: statusMsg });
    });

    const { parts: contextParts, processedNames } = await prepareContextParts(
      ai,
      contextFilePaths,
      (statusMsg) => {
        sendEvent({ type: "status", status: statusMsg });
      }
    );

    const PROMPT = buildMeetingPrompt(processedNames);

    if (processedNames.length > 0) {
      sendEvent({
        type: "status",
        status: `Analyzing recording with ${processedNames.length} PDF context file(s) (${processedNames.join(", ")})...`,
        contextFiles: processedNames,
      });
    } else {
      sendEvent({
        type: "status",
        status: "Analyzing audio with Gemini 3.7 Flash...",
      });
    }

    const modelsToTry = ["gemini-3.7-flash", "gemini-3.5-flash", "gemini-3-flash-preview"];
    let streamResponse: any = null;
    let usedModel = "gemini-3.7-flash";

    for (const model of modelsToTry) {
      try {
        usedModel = model;
        streamResponse = await ai.models.generateContentStream({
          model,
          contents: [audioPart, ...contextParts, { text: PROMPT }],
          config: {
            thinkingConfig: {
              thinkingLevel: ThinkingLevel.HIGH,
            },
          },
        });
        break;
      } catch (err: any) {
        console.warn(`Streaming with model ${model} failed, trying fallback:`, err.message);
        if (model === modelsToTry[modelsToTry.length - 1]) throw err;
      }
    }

    sendEvent({
      type: "model",
      model: usedModel,
      isFallback: usedModel !== "gemini-3.7-flash",
    });

    if (usedModel !== "gemini-3.7-flash") {
      sendEvent({
        type: "status",
        status: `Using fallback model (${usedModel})...`,
      });
    }

    let fullText = "";
    for await (const chunk of streamResponse) {
      if (chunk.text) {
        fullText += chunk.text;
        sendEvent({
          type: "chunk",
          chunk: chunk.text,
          accumulated: fullText,
        });
      }
    }

    sendEvent({
      type: "done",
      fullText,
      fileName: targetFile.name,
      fileSize: targetFile.sizeFormatted,
      contextFiles: processedNames,
      analyzedAt: new Date().toISOString(),
      model: usedModel,
      thinkingLevel: "HIGH",
      mediaResolution: "HIGH",
      prompt: PROMPT,
    });
    res.end();
  } catch (error: any) {
    console.error("Stream error:", error);
    sendEvent({
      type: "error",
      error: error.message || "An error occurred during streaming meeting analysis.",
    });
    res.end();
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Meeting Analyzer Server running on http://localhost:${PORT}`);
  });
}

startServer();
