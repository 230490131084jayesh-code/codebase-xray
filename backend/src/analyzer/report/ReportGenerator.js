/**
 * Combines results from every analyzer pass into a single "health report"
 * consumed by the frontend's HealthPanel.
 */
export class ReportGenerator {
  static generate({ languageInfo, frameworkInfo, backendResult, deadCode, security, performance, apiMapping }) {
    const healthScore = computeHealthScore({ deadCode, security, performance, apiMapping });

    return {
      generatedAt: new Date().toISOString(),
      overview: {
        dominantLanguage: languageInfo.dominant,
        languageBreakdown: languageInfo.breakdown,
        framework: frameworkInfo.primary.framework,
        frameworkConfidence: frameworkInfo.primary.confidence,
        allDetectedFrameworks: frameworkInfo.all,
        routeCount: backendResult.routes.length,
        modelCount: backendResult.models.length,
        middlewareCount: backendResult.middleware.length,
      },
      healthScore,
      deadCode: deadCode.summary,
      security: security.summary,
      performance: performance.summary,
      apiMapping: apiMapping.summary,
      topIssues: buildTopIssues({ deadCode, security, performance, apiMapping }),
    };
  }
}

function computeHealthScore({ deadCode, security, performance, apiMapping }) {
  let score = 100;
  score -= Math.min(20, deadCode.summary.orphanFileCount * 1.5);
  score -= Math.min(15, deadCode.summary.unusedExportCount * 0.5);
  score -= Math.min(30, security.summary.high * 6 + security.summary.medium * 2);
  score -= Math.min(20, performance.summary.high * 4 + performance.summary.medium * 1.5);
  score -= Math.min(15, apiMapping.summary.unmatchedFrontendCount * 1.5);
  return Math.max(0, Math.round(score));
}

function buildTopIssues({ deadCode, security, performance, apiMapping }) {
  const issues = [];

  for (const f of security.findings.filter((x) => x.severity === 'high').slice(0, 5)) {
    issues.push({ category: 'security', severity: 'high', message: f.message, file: f.file, line: f.line });
  }
  for (const f of performance.findings.filter((x) => x.severity === 'high').slice(0, 5)) {
    issues.push({ category: 'performance', severity: 'high', message: f.message, file: f.file, line: f.line });
  }
  if (apiMapping.summary.unmatchedFrontendCount > 0) {
    issues.push({
      category: 'api-mapping',
      severity: 'medium',
      message: `${apiMapping.summary.unmatchedFrontendCount} frontend API call(s) don't match any backend route.`,
    });
  }
  if (deadCode.summary.orphanFileCount > 0) {
    issues.push({
      category: 'dead-code',
      severity: 'low',
      message: `${deadCode.summary.orphanFileCount} file(s) appear unused / unreferenced.`,
    });
  }

  return issues.sort((a, b) => severityRank(b.severity) - severityRank(a.severity));
}

function severityRank(sev) {
  return { high: 3, medium: 2, low: 1 }[sev] || 0;
}
