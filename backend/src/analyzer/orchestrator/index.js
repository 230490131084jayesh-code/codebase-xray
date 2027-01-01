import { walkCodebase } from '../utils/fileWalker.js';
import { detectLanguages } from '../detectors/languageDetector.js';
import { detectFrameworks } from '../detectors/frameworkDetector.js';
import { AnalyzerFactory } from '../factory/AnalyzerFactory.js';
import { buildDependencyGraph } from '../dependencyGraph.js';
import { findDeadCode } from '../deadCode.js';
import { SecurityAnalyzer } from '../security/SecurityAnalyzer.js';
import { PerformanceAnalyzer } from '../performance/PerformanceAnalyzer.js';
import { scanFrontendApiCalls } from '../frontend/smartApiScanner.js';
import { ApiMappingEngine } from '../engine/ApiMappingEngine.js';
import { GraphBuilder } from '../engine/GraphBuilder.js';
import { ReportGenerator } from '../report/ReportGenerator.js';

/**
 * Runs the complete analysis pipeline against a directory on disk and
 * returns everything the frontend needs in one shot: report, graph,
 * raw backend/frontend findings, and enough detail to drive the chat
 * assistant's context.
 */
export async function runFullAnalysis(rootDir) {
  const files = await walkCodebase(rootDir);
  if (files.length === 0) {
    throw Object.assign(new Error('No supported source files found in this codebase.'), { status: 400 });
  }

  const languageInfo = detectLanguages(files);
  const frameworkInfo = await detectFrameworks(rootDir, files);

  const analyzer = AnalyzerFactory.create(frameworkInfo.primary.framework, rootDir, files);
  const backendResult = analyzer
    ? await analyzer.analyze()
    : { framework: 'unknown', routes: [], models: [], middleware: [], entryPoints: [] };

  const [dependencyGraph, frontendCalls] = await Promise.all([
    buildDependencyGraph(rootDir, files),
    scanFrontendApiCalls(rootDir, files),
  ]);

  const deadCode = await findDeadCode(rootDir, files, dependencyGraph, backendResult.entryPoints);

  const security = await new SecurityAnalyzer(rootDir, files).analyze();
  const performance = await new PerformanceAnalyzer(rootDir, files).analyze();

  const apiMapping = ApiMappingEngine.map(backendResult.routes, frontendCalls);

  const graph = GraphBuilder.build({ files, dependencyGraph, backendResult, frontendCalls, apiMapping, security });

  const report = ReportGenerator.generate({
    languageInfo, frameworkInfo, backendResult, deadCode, security, performance, apiMapping,
  });

  return {
    report,
    graph,
    backendResult,
    frontendCalls,
    apiMapping,
    security,
    performance,
    deadCode,
    languageInfo,
    frameworkInfo,
    fileCount: files.length,
  };
}
