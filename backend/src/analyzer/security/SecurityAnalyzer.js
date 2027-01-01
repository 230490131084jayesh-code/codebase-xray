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
    pattern: /(api[_-]?key|openai|anthropic|gemini|google[_-]?api|stripe|aws[_-]?(?:access|secret)|secret|password|token)\s*[:=]\s*['"][A-Za-z0-9_\-]{8,}['"]|sk-ant-[A-Za-z0-9_-]{8,}|sk-(?!sensitive)[A-Za-z0-9_-]{20,}|AIza[A-Za-z0-9_-]{20,}|AKIA[A-Z0-9]{16}|ASIA[A-Z0-9]{16}|(?:sk|rk)_live_[A-Za-z0-9]{20,}/i,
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
    pattern: /Access-Control-Allow-Origin['"]?\s*[:,]\s*['"]?\*|origin\s*:\s*['"]\*['"]|(?:cors|origin)\s*\(\s*\{\s*[^}\n]*origin\s*:\s*['"]\*['"]/i,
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
  {
    id: 'disabled-auth-check',
    severity: 'high',
    pattern: /(?:auth(?:entication)?|authorization|jwt[_-]?verify)\s*[:=]\s*(?:false|0)|(?:disable|skip|bypass)[_-]?(?:auth|authentication|authorization)|(?:without|no)[_-]?auth\b|@csrf_exempt\b|permission_classes\s*=\s*\[\s*\]/i,
    message: 'Authentication or authorization check appears disabled.',
  },
  {
    id: 'exposed-database-string',
    severity: 'medium',
    pattern: /(?:DATABASE_URL|DB_URL|MONGO(?:DB)?_URI|CONNECTION_STRING)\s*[:=]\s*['"][^\n]*:\/\/|(?:mongodb(?:\+srv)?|postgres(?:ql)?|mysql|redis):\/\/[^\s'"`]+/i,
    message: 'Database connection string may expose credentials or infrastructure details.',
  },
  {
    id: 'missing-security-headers',
    severity: 'low',
    pattern: /(?:helmet\s*\(\s*\)|Content-Security-Policy)/,
    message: 'Security-header configuration is present.',
  },
  {
    id: 'console-log-leak',
    severity: 'low',
    pattern: /console\.(log|debug|info)\s*\(/,
    message: 'Console logging may expose sensitive application data.',
  },
  {
    id: 'hardcoded-secret',
    severity: 'high',
    pattern: /^(?:OPENAI|ANTHROPIC|GOOGLE(?:_GEMINI)?|GEMINI|STRIPE|AWS(?:_ACCESS_KEY_ID|_SECRET_ACCESS_KEY)|[A-Z0-9]*_API_KEY|[A-Z0-9]*_SECRET|[A-Z0-9]*_TOKEN)\s*=\s*(?!['"]?(?:your_|change_|example|process\.env|$))[^#\s].+/i,
    message: 'Possible provider API key or secret in an environment file.',
  },
  {
    id: 'missing-rate-limit',
    severity: 'medium',
    pattern: /__never_match_rate_limit__/,
    message: 'No visible rate limiting configuration was detected.',
  },
  {
    id: 'missing-security-headers',
    severity: 'low',
    pattern: /__never_match_security_headers__/,
    message: 'No visible Helmet or Content-Security-Policy header configuration was detected.',
  },
];

export class SecurityAnalyzer {
  constructor(rootDir, files) {
    this.rootDir = rootDir;
    this.files = files;
  }

  async analyze() {
    const findings = [];
    const allContents = [];

    for (const file of this.files) {
      const content = await readFileSafe(file.absPath);
      if (!content) continue;
      allContents.push({ file, content });

      const envName = file.relPath.split('/').pop();
      if (/^\.env(?:\.[^.]*)?$/.test(envName) && envName !== '.env.example') {
        findings.push({
          rule: 'committed-env-file',
          severity: 'high',
          severityLabel: 'High',
          color: 'red',
          message: 'A committed environment file may contain secrets.',
          file: file.relPath,
          line: 1,
          snippet: 'Environment file is present in the source archive.',
        });
      }

      const lines = content.split('\n');

      for (const rule of RULES) {
        lines.forEach((lineText, idx) => {
          if (rule.pattern.source.includes('__never_match')) return;
          if (rule.pattern.test(lineText)) {
            findings.push({
              rule: rule.id,
              severity: rule.severity,
              severityLabel: severityLabel(rule.severity),
              color: severityColor(rule.severity),
              message: rule.message,
              file: file.relPath,
              line: idx + 1,
              snippet: lineText.trim().slice(0, 160),
            });
          }
        });
      }
    }

    addConfigurationFindings(allContents, findings);
    await addDependencyFindings(allContents, findings);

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

function severityLabel(severity) {
  return severity === 'high' ? 'High' : severity === 'medium' ? 'Medium' : 'Low';
}

function severityColor(severity) {
  return severity === 'high' ? 'red' : severity === 'medium' ? 'yellow' : 'green';
}

function lineNumber(content, pattern) {
  const match = content.match(pattern);
  if (!match) return 1;
  return content.slice(0, match.index).split('\n').length;
}

function addConfigurationFindings(allContents, findings) {
  const allText = allContents.map(({ content }) => content).join('\n');

  const serverEntry = allContents.find(({ file, content }) =>
    /\bexpress\s*\(\s*\)|app\.listen\s*\(|FastAPI\s*\(|Flask\s*\(/.test(content)
  );
  if (!serverEntry) return;

  const hasRateLimit = /\b(?:express-rate-limit|rateLimit|slowDown|limiter|throttle)\b/i.test(allText);
  if (!hasRateLimit) {
    findings.push({
      rule: 'missing-rate-limit',
      severity: 'medium',
      severityLabel: 'Medium',
      color: 'yellow',
      message: 'No visible rate limiting configuration was detected.',
      file: serverEntry.file.relPath,
      line: lineNumber(serverEntry.content, /\bexpress\s*\(\s*\)|app\.listen\s*\(|FastAPI\s*\(|Flask\s*\(/),
      snippet: 'Server entry point found without a visible rate limiter.',
    });
  }

  const isExpressLike = /\bexpress\s*\(\s*\)|helmet/i.test(serverEntry.content);
  const hasHeaders = /helmet\s*\(\s*\)|Content-Security-Policy|SecurityMiddleware|SECURE_CONTENT_TYPE_NOSNIFF/i.test(allText);
  if (isExpressLike && !hasHeaders) {
    findings.push({
      rule: 'missing-security-headers',
      severity: 'low',
      severityLabel: 'Low',
      color: 'green',
      message: 'No visible Helmet or Content-Security-Policy header configuration was detected.',
      file: serverEntry.file.relPath,
      line: lineNumber(serverEntry.content, /\bexpress\s*\(\s*\)|app\.listen\s*\(/),
      snippet: 'Express entry point found without visible security headers.',
    });
  }
}

async function addDependencyFindings(allContents, findings) {
  const packageEntry = allContents.find(({ file }) =>
    file.relPath.split('/').pop() === 'package.json'
  );
  if (!packageEntry) return;

  let packageJson;
  try {
    packageJson = JSON.parse(packageEntry.content);
  } catch {
    return;
  }

  const dependencies = {
    ...(packageJson.dependencies || {}),
    ...(packageJson.devDependencies || {}),
  };
  const names = Object.keys(dependencies);
  if (names.length === 0) return;

  const sourceText = allContents
    .filter(({ file }) => file.relPath.split('/').pop() !== 'package.json')
    .map(({ content }) => content)
    .join('\n');

  const deprecatedPackages = new Set([
    'request',
    'moment',
    'node-sass',
    'babel-polyfill',
    'left-pad',
  ]);

  for (const name of names) {
    const spec = dependencies[name];
    const packageRoot = name.startsWith('@')
      ? name.split('/').slice(0, 2).join('/')
      : name;
    const escaped = packageRoot.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const importPattern = new Regenciescape(escaped);

    const isUsed = importPattern.test(sourceText);
    if (!isUsed) {
      findings.push({
        rule: 'unused-dependency',
        severity: 'low',
        severityLabel: 'Low',
        color: 'green',
        message: `Dependency "${name}" does not appear to be imported or required anywhere.`,
        file: packageEntry.file.relPath,
        line: findJsonPropertyLine(packageEntry.content, name),
        snippet: `"${name}": "${spec}"`,
      });
    }

    if (/^(?:latest|\*|)$/.test(spec) || deprecatedPackages.has(name)) {
      findings.push({
        rule: 'outdated-dependency',
        severity: 'low',
        severityLabel: 'Low',
        color: 'green',
        message: deprecatedPackages.has(name)
          ? `Dependency "${name}" is deprecated or commonly outdated.`
          : `Dependency "${name}" uses an unpinned or unspecified version.`,
        file: packageEntry.file.relPath,
        line: findJsonPropertyLine(packageEntry.content, name),
        snippet: `"${name}": "${spec}"`,
      });
    }
  }
}

function findJsonPropertyLine(content, property) {
  const escaped = property.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return lineNumber(content, new RegExp(`["']${escaped}["']\\s*:`));
}

function Regenciescape(value) {
  return new RegExp(`(?:from\\s*["']${value}(?:\\/[^"']*)?|require\\s*\\(\\s*["']${value}(?:\\/[^"']*)?|import\\s*["']${value}(?:\\/[^"']*)?)`, 'i');
}

function computeRiskScore(bySeverity) {
  const raw = bySeverity.high * 10 + bySeverity.medium * 4 + bySeverity.low * 1;
  return Math.max(0, 100 - Math.min(100, raw));
}
