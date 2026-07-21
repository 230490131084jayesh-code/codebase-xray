import { readFileSafe } from '../utils/fileWalker.js';

/**
 * Lightweight, pattern-based security scanner. This is NOT a replacement
 * for a real SAST tool (Semgrep, CodeQL) — it flags common smells so the
 * report has actionable signal, with file/line references for follow-up.
 */
const RULES = [
  {
    id: 'hardcoded-secret',
    severity: 'high',
    pattern: /(api[_-]?key|secret|password|token)\s*[:=]\s*['"][A-Za-z0-9_\-]{8,}['"]/i,
    message: 'Possible hardcoded credential or secret.',
  },
  {
    id: 'sql-string-concat',
    severity: 'high',
    pattern: /(SELECT|INSERT|UPDATE|DELETE)[^;'"]*['"]\s*\+\s*[A-Za-z0-9_.]+/i,
    message: 'SQL query built via string concatenation — potential SQL injection.',
  },
  {
    id: 'eval-usage',
    severity: 'high',
    pattern: /\beval\(/,
    message: 'Use of eval() — arbitrary code execution risk.',
  },
  {
    id: 'insecure-cors',
    severity: 'medium',
    pattern: /Access-Control-Allow-Origin['"]?\s*[:,]\s*['"]?\*/,
    message: 'CORS wildcard origin allows any site to call this API.',
  },
  {
    id: 'disabled-tls-verification',
    severity: 'high',
    pattern: /rejectUnauthorized\s*:\s*false|verify\s*=\s*False/,
    message: 'TLS certificate verification disabled.',
  },
  {
    id: 'no-input-validation-flag',
    severity: 'low',
    pattern: /req\.(body|query|params)\.[A-Za-z0-9_]+\s*\)/,
    message: 'Request input used without visible validation nearby — review for injection/type issues.',
  },
  {
    id: 'debug-mode-on',
    severity: 'medium',
    pattern: /DEBUG\s*=\s*True|debug\s*:\s*true/,
    message: 'Debug mode appears enabled — should be off in production.',
  },
];

export class SecurityAnalyzer {
  constructor(rootDir, files) {
    this.rootDir = rootDir;
    this.files = files;
  }

  async analyze() {
    const findings = [];

    for (const file of this.files) {
      const content = await readFileSafe(file.absPath);
      if (!content) continue;
      const lines = content.split('\n');

      for (const rule of RULES) {
        lines.forEach((lineText, idx) => {
          if (rule.pattern.test(lineText)) {
            findings.push({
              rule: rule.id,
              severity: rule.severity,
              message: rule.message,
              file: file.relPath,
              line: idx + 1,
              snippet: lineText.trim().slice(0, 160),
            });
          }
        });
      }
    }

    const bySeverity = { high: 0, medium: 0, low: 0 };
    for (const f of findings) bySeverity[f.severity] = (bySeverity[f.severity] || 0) + 1;

    return {
      findings,
      summary: {
        total: findings.length,
        ...bySeverity,
        riskScore: computeRiskScore(bySeverity),
      },
    };
  }
}

function computeRiskScore(bySeverity) {
  const raw = bySeverity.high * 10 + bySeverity.medium * 4 + bySeverity.low * 1;
  return Math.max(0, 100 - Math.min(100, raw));
}
