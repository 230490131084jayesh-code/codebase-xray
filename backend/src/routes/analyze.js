import express from 'express';
import multer from 'multer';
import AdmZip from 'adm-zip';
import fs from 'fs/promises';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { runFullAnalysis } from '../analyzer/orchestrator/index.js';
import { walkCodebase, readFileSafe } from '../analyzer/utils/fileWalker.js';
import { createSession, getSession } from '../analyzer/sessionStore.js';
import { fetchGitHubRepo, cleanupGitHubRepo } from '../analyzer/utils/githubFetcher.js';

const router = express.Router();
const WORK_DIR = process.env.WORK_DIR || './.workdir';
const MAX_UPLOAD_MB = Number(process.env.MAX_UPLOAD_MB || 50);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_MB * 1024 * 1024 },
});

// POST /api/analyze
// Sources:
// - multipart field "codebase" containing a .zip file
// - JSON { repoUrl } for a public GitHub repository
// - JSON { localPath } for a directory already beneath WORK_DIR
router.post('/', upload.single('codebase'), async (req, res, next) => {
  let cleanupExtractDir = null;

  try {
    const sessionId = uuidv4();
    let extractDir;

    if (req.file) {
      if (!req.file.originalname.toLowerCase().endsWith('.zip')) {
        return res.status(400).json({ error: 'Uploaded codebase must be a .zip archive.' });
      }
      extractDir = path.join(WORK_DIR, sessionId);
      await fs.mkdir(extractDir, { recursive: true });

      const zip = new AdmZip(req.file.buffer);
      zip.extractAllTo(extractDir, true);
    } else if (req.body?.repoUrl) {
      const repoScan = await fetchGitHubRepo(req.body.repoUrl, {
        workDir: WORK_DIR,
        maxBytes: MAX_UPLOAD_MB * 1024 * 1024,
      });
      extractDir = repoScan.sourceDir;
      cleanupExtractDir = repoScan.tempDir;
    } else if (req.body?.localPath) {
      const workDirAbs = path.resolve(WORK_DIR);
      const localAbs = path.resolve(req.body.localPath);
      const relative = path.relative(workDirAbs, localAbs);
      if (relative.startsWith('..') || path.isAbsolute(relative)) {
        return res.status(400).json({ error: 'localPath must be inside WORK_DIR.' });
      }
      const stat = await fs.stat(localAbs).catch(() => null);
      if (!stat?.isDirectory()) {
        return res.status(400).json({ error: 'localPath must reference an existing directory.' });
      }
      extractDir = localAbs;
    } else {
      return res.status(400).json({
        error: 'Provide a codebase .zip, a public GitHub repoUrl, or a localPath inside WORK_DIR.',
      });
    }

    const analysis = await runFullAnalysis(extractDir);
    const files = await walkCodebase(extractDir);

    // Cache source text so GitHub repositories can be removed immediately
    // while chat still works for the lifetime of the analysis session.
    for (const file of files) {
      file.content = await readFileSafe(file.absPath);
    }

    createSession(sessionId, { rootDir: extractDir, files, analysis });

    res.json({ sessionId, ...analysis });
  } catch (err) {
    next(err);
  } finally {
    if (cleanupExtractDir) {
      await cleanupGitHubRepo({ tempDir: cleanupExtractDir }).catch((cleanupError) => {
        console.error('[analyze] Failed to clean GitHub repository temp folder:', cleanupError);
      });
    }
  }
});

router.get('/:sessionId/source', (req, res) => {
  const session = getSession(req.params.sessionId);
  if (!session) return res.status(404).json({ error: 'Session not found or expired.' });

  const filePath = String(req.query.file || '').replace(/\\/g, '/');
  const line = Number(req.query.line);
  if (!filePath || !Number.isInteger(line) || line < 1) {
    return res.status(400).json({ error: 'A file path and positive line number are required.' });
  }

  const file = session.files.find((candidate) => candidate.relPath.replace(/\\/g, '/') === filePath);
  if (!file) return res.status(404).json({ error: 'Source file not found in this analysis.' });

  const content = file.content ?? null;
  if (content === null) {
    return res.status(404).json({ error: 'Source text is unavailable for this file.' });
  }

  const source = content.split(/\r?\n/)[line - 1];
  if (source === undefined) {
    return res.status(404).json({ error: 'Source line not found.' });
  }
  res.json({ file: filePath, line, source });
});

// GET /api/analyze/:sessionId  - re-fetch a previous analysis result
router.get('/:sessionId', (req, res) => {
  const session = getSession(req.params.sessionId);
  if (!session) return res.status(404).json({ error: 'Session not found or expired.' });
  res.json({ sessionId: req.params.sessionId, ...session.analysis });
});

export default router;
