import path from 'path';
import { readFileSafe } from './utils/fileWalker.js';

// ES import / CommonJS require of relative paths
const JS_IMPORT_RE = /(?:import\s+(?:[\w{}*,\s]+)\s+from\s+|require\()\s*['"](\.[^'"]*)['"]/g;
// Python relative/absolute module imports
const PY_IMPORT_RE = /^(?:from\s+([\w.]+)\s+import|import\s+([\w.]+))/gm;

/**
 * Builds a directed graph of file-to-file dependencies based on import
 * statements. Returns { nodes: [relPath], edges: [{ from, to }] }.
 * Only resolves relative imports (the vast majority of intra-project
 * edges); external package imports are not represented as graph nodes.
 */
export async function buildDependencyGraph(rootDir, files) {
  const relPaths = new Set(files.map((f) => f.relPath));
  const edges = [];

  for (const file of files) {
    const content = await readFileSafe(file.absPath);
    if (!content) continue;

    if (['js', 'jsx', 'ts', 'tsx', 'mjs', 'cjs'].includes(file.ext)) {
      collectJsEdges(file, content, relPaths, edges);
    } else if (file.ext === 'py') {
      collectPyEdges(file, content, relPaths, edges);
    }
  }

  return {
    nodes: files.map((f) => f.relPath),
    edges,
  };
}

function collectJsEdges(file, content, relPaths, edges) {
  let match;
  JS_IMPORT_RE.lastIndex = 0;
  const dir = path.dirname(file.relPath);
  while ((match = JS_IMPORT_RE.exec(content)) !== null) {
    const importPath = match[1];
    const resolved = resolveRelative(dir, importPath, relPaths);
    if (resolved) edges.push({ from: file.relPath, to: resolved });
  }
}

function collectPyEdges(file, content, relPaths, edges) {
  let match;
  PY_IMPORT_RE.lastIndex = 0;
  while ((match = PY_IMPORT_RE.exec(content)) !== null) {
    const modulePath = match[1] || match[2];
    if (!modulePath) continue;
    const asPath = modulePath.replace(/\./g, '/') + '.py';
    const candidate = [...relPaths].find((p) => p.endsWith(asPath));
    if (candidate) edges.push({ from: file.relPath, to: candidate });
  }
}

function resolveRelative(dir, importPath, relPaths) {
  const base = path.normalize(path.join(dir, importPath));
  const candidates = [
    base,
    `${base}.js`, `${base}.jsx`, `${base}.ts`, `${base}.tsx`, `${base}.mjs`,
    path.join(base, 'index.js'), path.join(base, 'index.ts'),
  ].map((p) => p.replace(/\\/g, '/'));

  for (const c of candidates) {
    if (relPaths.has(c)) return c;
  }
  return null;
}
