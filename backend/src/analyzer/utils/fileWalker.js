import fg from 'fast-glob';
import fs from 'fs/promises';
import path from 'path';

const DEFAULT_IGNORE = [
  '**/node_modules/**',
  '**/.git/**',
  '**/dist/**',
  '**/build/**',
  '**/.next/**',
  '**/venv/**',
  '**/__pycache__/**',
  '**/vendor/**',
  '**/.workdir/**',
  '**/coverage/**',
];

const CODE_EXTENSIONS = [
  'js', 'jsx', 'ts', 'tsx', 'mjs', 'cjs',
  'py', 'rb', 'java', 'go', 'php', 'cs', 'json',
];

/**
 * Walks a directory and returns a list of file descriptors:
 * { absPath, relPath, ext, sizeBytes }
 */
export async function walkCodebase(rootDir, opts = {}) {
  const extensions = opts.extensions || CODE_EXTENSIONS;
  const pattern = `**/*.{${extensions.join(',')}}`;
  const envPattern = '**/.env*';

  const entries = await fg([pattern, envPattern], {
    cwd: rootDir,
    ignore: opts.ignore || DEFAULT_IGNORE,
    onlyFiles: true,
    dot: true,
    absolute: false,
  });

  const files = [];
  for (const relPath of entries) {
    const absPath = path.join(rootDir, relPath);
    try {
      const stat = await fs.stat(absPath);
      if (stat.size > (opts.maxFileSizeBytes || 2_000_000)) continue; // skip huge generated files
      files.push({
        absPath,
        relPath,
        ext: path.extname(relPath).replace('.', ''),
        sizeBytes: stat.size,
      });
    } catch {
      // skip unreadable file
    }
  }
  return files;
}

export async function readFileSafe(absPath) {
  try {
    return await fs.readFile(absPath, 'utf-8');
  } catch {
    return null;
  }
}

export async function findFile(rootDir, filename) {
  const matches = await fg(`**/${filename}`, {
    cwd: rootDir,
    ignore: DEFAULT_IGNORE,
    absolute: true,
    onlyFiles: true,
  });
  return matches[0] || null;
}

export { DEFAULT_IGNORE, CODE_EXTENSIONS };
