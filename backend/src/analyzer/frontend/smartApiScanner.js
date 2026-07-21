import { readFileSafe } from '../utils/fileWalker.js';

// fetch('/api/users') / fetch(`${BASE}/api/users/${id}`)
const FETCH_RE = /fetch\(\s*(`[^`]*`|'[^']*'|"[^"]*")/g;
// axios.get('/api/users'), axios.post(`/api/x`), api.delete('/x')
const AXIOS_RE = /(?:axios|api)\.(get|post|put|patch|delete)\(\s*(`[^`]*`|'[^']*'|"[^"]*")/g;

/**
 * Scans frontend source files for outgoing HTTP calls and normalizes
 * them into { method, path, file, line } so they can be matched against
 * backend routes by ApiMappingEngine.
 */
export async function scanFrontendApiCalls(rootDir, files) {
  const calls = [];
  const frontendFiles = files.filter((f) => ['js', 'jsx', 'ts', 'tsx'].includes(f.ext));

  for (const file of frontendFiles) {
    const content = await readFileSafe(file.absPath);
    if (!content) continue;

    let match;
    FETCH_RE.lastIndex = 0;
    while ((match = FETCH_RE.exec(content)) !== null) {
      const rawPath = stripQuotes(match[1]);
      const line = content.slice(0, match.index).split('\n').length;
      calls.push({ method: 'GET', path: normalizePath(rawPath), rawPath, file: file.relPath, line });
    }

    AXIOS_RE.lastIndex = 0;
    while ((match = AXIOS_RE.exec(content)) !== null) {
      const [, method, quoted] = match;
      const rawPath = stripQuotes(quoted);
      const line = content.slice(0, match.index).split('\n').length;
      calls.push({ method: method.toUpperCase(), path: normalizePath(rawPath), rawPath, file: file.relPath, line });
    }
  }

  return calls;
}

function stripQuotes(s) {
  return s.slice(1, -1);
}

// Collapses template-literal interpolations (${id}) into :param form
// and strips a leading origin/base-url segment so it can match backend
// route patterns like /users/:id.
function normalizePath(rawPath) {
  let p = rawPath.replace(/\$\{[^}]*\}/g, ':param');
  const urlLike = /^https?:\/\//.test(p);
  if (urlLike) {
    try {
      const u = new URL(p.replace(/:param/g, 'param'));
      p = u.pathname.replace(/param/g, ':param');
    } catch {
      // leave as-is if not a fully valid URL (has unresolved interpolation)
    }
  }
  return p;
}
