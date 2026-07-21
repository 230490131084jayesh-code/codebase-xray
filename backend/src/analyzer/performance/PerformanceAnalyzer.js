import { readFileSafe } from '../utils/fileWalker.js';

const RULES = [
  {
    id: 'n-plus-one-loop-query',
    severity: 'high',
    pattern: /for\s*\([^)]*\)\s*\{[^}]{0,200}(query|find|findOne|\.get\()/s,
    message: 'Database call appears inside a loop — possible N+1 query pattern.',
  },
  {
    id: 'sync-fs-call',
    severity: 'medium',
    pattern: /fs\.(readFileSync|writeFileSync|existsSync)\(/,
    message: 'Synchronous filesystem call blocks the event loop.',
  },
  {
    id: 'unbounded-select-all',
    severity: 'medium',
    pattern: /SELECT\s+\*\s+FROM/i,
    message: 'SELECT * fetches all columns — consider selecting only needed fields.',
  },
  {
    id: 'missing-pagination',
    severity: 'low',
    pattern: /\.find\(\{\}\)|\.findAll\(\)/,
    message: 'Query fetches entire collection/table with no pagination/limit.',
  },
  {
    id: 'nested-loop',
    severity: 'medium',
    pattern: /for\s*\([^)]*\)\s*\{[^{}]*for\s*\([^)]*\)/s,
    message: 'Nested loops detected — check for O(n\u00b2) behavior on large inputs.',
  },
];

export class PerformanceAnalyzer {
  constructor(rootDir, files) {
    this.rootDir = rootDir;
    this.files = files;
  }

  async analyze() {
    const findings = [];

    for (const file of this.files) {
      if (!['js', 'jsx', 'ts', 'tsx', 'py', 'rb', 'java'].includes(file.ext)) continue;
      const content = await readFileSafe(file.absPath);
      if (!content) continue;

      for (const rule of RULES) {
        const match = rule.pattern.exec(content);
        if (match) {
          const line = content.slice(0, match.index).split('\n').length;
          findings.push({
            rule: rule.id,
            severity: rule.severity,
            message: rule.message,
            file: file.relPath,
            line,
          });
        }
      }
    }

    const bySeverity = { high: 0, medium: 0, low: 0 };
    for (const f of findings) bySeverity[f.severity] = (bySeverity[f.severity] || 0) + 1;

    return {
      findings,
      summary: { total: findings.length, ...bySeverity },
    };
  }
}
