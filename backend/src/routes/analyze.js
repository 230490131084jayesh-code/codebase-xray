import express from 'express';
import multer from 'multer';
import AdmZip from 'adm-zip';
import fs from 'fs/promises';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { runFullAnalysis } from '../analyzer/orchestrator/index.js';
import { walkCodebase } from '../analyzer/utils/fileWalker.js';
import { createSession, getSession } from '../analyzer/sessionStore.js';

const router = express.Router();
const WORK_DIR = process.env.WORK_DIR || './.workdir';
const MAX_UPLOAD_MB = Number(process.env.MAX_UPLOAD_MB || 50);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_MB * 1024 * 1024 },
});

// POST /api/analyze  (multipart form-data, field name "codebase", a .zip file)
router.post('/', upload.single('codebase'), async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded. Attach a .zip under field "codebase".' });
    }

    const sessionId = uuidv4();
    const extractDir = path.join(WORK_DIR, sessionId);
    await fs.mkdir(extractDir, { recursive: true });

    const zip = new AdmZip(req.file.buffer);
    zip.extractAllTo(extractDir, true);

    const analysis = await runFullAnalysis(extractDir);
    const files = await walkCodebase(extractDir);

    createSession(sessionId, { rootDir: extractDir, files, analysis });

    res.json({ sessionId, ...analysis });
  } catch (err) {
    next(err);
  }
});

// GET /api/analyze/:sessionId  - re-fetch a previous analysis result
router.get('/:sessionId', (req, res) => {
  const session = getSession(req.params.sessionId);
  if (!session) return res.status(404).json({ error: 'Session not found or expired.' });
  res.json({ sessionId: req.params.sessionId, ...session.analysis });
});

export default router;
