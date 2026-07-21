/**
 * Given the dependency graph and the file list, flags:
 * 1. Orphan files: not entry points, not imported by anything, not test/config files.
 * 2. Unused named exports: exported symbols never imported elsewhere (best-effort, regex-based).
 */
import { readFileSafe } from './utils/fileWalker.js';

const IGNORED_PATTERNS = [
  /\.test\.[jt]sx?$/, /\.spec\.[jt]sx?$/, /^tests?\//, /\.config\.[jt]s$/,
  /^migrations\//, /conftest\.py$/, /manage\.py$/, /settings\.py$/,
  /^__init__\.py$/, /wsgi\.py$/, /asgi\.py$/,
];

const EXPORT_RE = /export\s+(?:const|function|class)\s+([A-Za-z0-9_]+)/g;

export async function findDeadCode(rootDir, files, dependencyGraph, entryPoints = []) {
  const entryRelPaths = new Set(entryPoints.map((e) => e.file));
  const importedFiles = new Set(dependencyGraph.edges.map((e) => e.to));

  const orphanFiles = files
    .map((f) => f.relPath)
    .filter((relPath) => {
      if (entryRelPaths.has(relPath)) return false;
      if (importedFiles.has(relPath)) return false;
      if (IGNORED_PATTERNS.some((p) => p.test(relPath))) return false;
      return true;
    });

  const unusedExports = await findUnusedExports(files);

  return {
    orphanFiles,
    unusedExports,
    summary: {
      orphanFileCount: orphanFiles.length,
      unusedExportCount: unusedExports.length,
    },
  };
}

async function findUnusedExports(files) {
  const jsFiles = files.filter((f) => ['js', 'jsx', 'ts', 'tsx'].includes(f.ext));
  const exportsBySymbol = []; // { symbol, file }
  const fileContents = new Map();

  for (const file of jsFiles) {
    const content = await readFileSafe(file.absPath);
    if (!content) continue;
    fileContents.set(file.relPath, content);

    let match;
    EXPORT_RE.lastIndex = 0;
    while ((match = EXPORT_RE.exec(content)) !== null) {
      exportsBySymbol.push({ symbol: match[1], file: file.relPath });
    }
  }

  const allContent = [...fileContents.values()].join('\n');
  const unused = [];
  for (const { symbol, file } of exportsBySymbol) {
    // crude heuristic: symbol name appears exactly once across the whole codebase (its own export line)
    const occurrences = allContent.split(symbol).length - 1;
    if (occurrences <= 1) {
      unused.push({ symbol, file });
    }
  }
  return unused;
}
