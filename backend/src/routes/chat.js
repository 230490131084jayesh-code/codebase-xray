import express from 'express';
import { getSession } from '../analyzer/sessionStore.js';
import { searchCode } from '../ai/codeSearch.js';
import { getAnthropicClient } from '../ai/anthropicClient.js';

const router = express.Router();

// POST /api/chat  { sessionId, message, history? }
router.post('/', async (req, res, next) => {
  try {
    const { sessionId, message, history = [] } = req.body;
    if (!sessionId || !message) {
      return res.status(400).json({ error: 'sessionId and message are required.' });
    }

    const session = await getSession(sessionId);
    if (!session) {
      return res.status(404).json({ error: 'Session not found or expired. Re-run analysis first.' });
    }

    const relevantFiles = await searchCode(message, session.files, { limit: 5 });
    const client = getAnthropicClient('chat');

    const contextBlock = buildContext(session.analysis, relevantFiles);

    const response = await client.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 1200,
      system: `You are the AI assistant embedded in Codebase X-Ray, a tool that analyzes codebases. Answer the user's question about their codebase using the provided analysis context and code snippets. Be specific — reference file paths, routes, and line numbers when relevant. If the context doesn't contain enough information to answer confidently, say so rather than guessing.\n\n${contextBlock}`,
      messages: [
        ...history.map((h) => ({ role: h.role, content: h.content })),
        { role: 'user', content: message },
      ],
    });

    const text = response.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n');
    res.json({ reply: text, sourcesUsed: relevantFiles.map((f) => f.file) });
  } catch (err) {
    next(err);
  }
});

function buildContext(analysis, relevantFiles) {
  const { report, backendResult, apiMapping, security, performance } = analysis;
  const lines = [
    `## Codebase Overview`,
    `Framework: ${report.overview.framework} (confidence ${report.overview.frameworkConfidence})`,
    `Dominant language: ${report.overview.dominantLanguage}`,
    `Routes: ${report.overview.routeCount}, Models: ${report.overview.modelCount}`,
    `Health score: ${report.healthScore}/100`,
    ``,
    `## Sample of detected routes`,
    ...backendResult.routes.slice(0, 20).map((r) => `${r.method} ${r.path} -> ${r.handlerName} (${r.file}:${r.line})`),
    ``,
    `## Security findings (top)`,
    ...security.findings.slice(0, 10).map((f) => `[${f.severity}] ${f.message} (${f.file}:${f.line})`),
    ``,
    `## Performance findings (top)`,
    ...performance.findings.slice(0, 10).map((f) => `[${f.severity}] ${f.message} (${f.file}:${f.line})`),
    ``,
    `## Frontend/backend API mapping`,
    `Matched: ${apiMapping.summary.matchedCount}, Unmatched frontend calls: ${apiMapping.summary.unmatchedFrontendCount}, Unused backend routes: ${apiMapping.summary.unusedBackendCount}`,
    ``,
    `## Files most relevant to this question`,
    ...relevantFiles.map((f) => `### ${f.file}\n${f.snippet}`),
  ];
  return lines.join('\n');
}

export default router;
