const EXT_LANGUAGE_MAP = {
  js: 'JavaScript',
  jsx: 'JavaScript (React)',
  mjs: 'JavaScript',
  cjs: 'JavaScript',
  ts: 'TypeScript',
  tsx: 'TypeScript (React)',
  py: 'Python',
  rb: 'Ruby',
  java: 'Java',
  go: 'Go',
  php: 'PHP',
  cs: 'C#',
};

/**
 * Given a list of file descriptors from fileWalker, produce a breakdown
 * of languages present and the dominant one.
 */
export function detectLanguages(files) {
  const counts = {};
  let totalBytes = 0;

  for (const f of files) {
    const lang = EXT_LANGUAGE_MAP[f.ext] || f.ext.toUpperCase();
    counts[lang] = counts[lang] || { files: 0, bytes: 0 };
    counts[lang].files += 1;
    counts[lang].bytes += f.sizeBytes;
    totalBytes += f.sizeBytes;
  }

  const breakdown = Object.entries(counts)
    .map(([language, stats]) => ({
      language,
      files: stats.files,
      bytes: stats.bytes,
      percent: totalBytes ? Math.round((stats.bytes / totalBytes) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.bytes - a.bytes);

  return {
    dominant: breakdown[0]?.language || 'Unknown',
    breakdown,
  };
}
