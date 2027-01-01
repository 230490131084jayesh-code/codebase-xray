import express from 'express';
import { getSession } from '../analyzer/sessionStore.js';
import { DocsGenerator } from '../analyzer/docs/DocsGenerator.js';

const router = express.Router();

// POST /api/docs/:sessionId/generate   body: { useAI?: boolean }
router.post('/:sessionId/generate', async (req, res, next) => {
  try {
    const session = await getSession(req.params.sessionId);
    if (!session) return res.status(404).json({ error: 'Session not found or expired.' });

    const useAI = req.body?.useAI !== false;
    const docs = await DocsGenerator.generate(session.analysis.backendResult, { useAI });
    res.json(docs);
  } catch (err) {
    next(err);
  }
});

export default router;
