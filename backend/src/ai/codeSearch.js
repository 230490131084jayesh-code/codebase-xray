import { readFileSafe } from '../analyzer/utils/fileWalker.js';

/**
 * Naive keyword-overlap search: scores each file by how many query
 * tokens it contains, returns the top N with the matching snippet.
 * This is intentionally simple (no embeddings/vector DB dependency) —
 * good enough to pull relevant files into the chat context window.
 */
export async function searchCode(query, files, opts = {}) {
  const limit = opts.limit || 6;
  const tokens = query
    .toLowerCase()
    .split(/\W+/)
    .filter((t) => t.length > 2);

  if (tokens.length === 0) return [];

  const scored = [];
  for (const file of files) {
    const content = file.content || await readFileSafe(file.absPath);
    if (!content) continue;
    const lower = content.toLowerCase();
    let score = 0;
    for (const token of tokens) {
      const occurrences = lower.split(token).length - 1;
      score += occurrences;
    }
    if (score > 0) {
      scored.push({ file: file.relPath, score, snippet: buildSnippet(content, tokens[0]) });
    }
  }

  return scored.sort((a, b) => b.score - a.score).slice(0, limit);
}

function buildSnippet(content, firstToken) {
  const idx = content.toLowerCase().indexOf(firstToken);
  if (idx === -1) return content.slice(0, 200);
  const start = Math.max(0, idx - 100);
  return content.slice(start, start + 300);
}
