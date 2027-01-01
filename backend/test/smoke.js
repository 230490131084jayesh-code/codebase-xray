import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import AdmZip from 'adm-zip';
import { detectLanguages } from '../src/analyzer/detectors/languageDetector.js';
import { ExpressAnalyzer } from '../src/analyzer/frameworks/express/ExpressAnalyzer.js';
import { buildDependencyGraph } from '../src/analyzer/dependencyGraph.js';
import { findDeadCode } from '../src/analyzer/deadCode.js';
import { SecurityAnalyzer } from '../src/analyzer/security/SecurityAnalyzer.js';
import { PerformanceAnalyzer } from '../src/analyzer/performance/PerformanceAnalyzer.js';
import { scanFrontendApiCalls } from '../src/analyzer/frontend/smartApiScanner.js';
import { ApiMappingEngine } from '../src/analyzer/engine/ApiMappingEngine.js';
import { GraphBuilder } from '../src/analyzer/engine/GraphBuilder.js';
import { ReportGenerator } from '../src/analyzer/report/ReportGenerator.js';
import { createSession, deleteSession, getSession } from '../src/analyzer/sessionStore.js';
import { fetchGitHubRepo, cleanupGitHubRepo } from '../src/analyzer/utils/githubFetcher.js';

const ROOT = process.argv[2] || path.resolve(import.meta.dirname, 'fixtures');
const CODE_EXT = ['js', 'jsx', 'ts', 'tsx'];

// Manual replacement for fileWalker.walkCodebase (avoids fast-glob, which
// isn't installed in this offline sandbox). Same output shape.
async function walk(dir, base = dir) {
  const out = [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue;
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...(await walk(abs, base)));
    } else {
      const ext = path.extname(entry.name).replace('.', '');
      if (!CODE_EXT.includes(ext)) continue;
      const stat = await fs.stat(abs);
      out.push({ absPath: abs, relPath: path.relative(base, abs).replace(/\\/g, '/'), ext, sizeBytes: stat.size });
    }
  }
  return out;
}

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
  console.log(`  ok - ${msg}`);
}

async function main() {
  console.log(`Running pipeline against fixture: ${ROOT}\n`);

  const files = await walk(ROOT);
  console.log(`Found ${files.length} source files`);

  const languageInfo = detectLanguages(files);
  console.log('Language breakdown:', languageInfo.breakdown.map(l => `${l.language} ${l.percent}%`).join(', '));

  const backendResult = await new ExpressAnalyzer(ROOT, files).analyze();
  const dependencyGraph = await buildDependencyGraph(ROOT, files);
  const deadCode = await findDeadCode(ROOT, files, dependencyGraph, backendResult.entryPoints);
  const security = await new SecurityAnalyzer(ROOT, files).analyze();
  const performance = await new PerformanceAnalyzer(ROOT, files).analyze();
  const frontendCalls = await scanFrontendApiCalls(ROOT, files);
  const apiMapping = ApiMappingEngine.map(backendResult.routes, frontendCalls);
  const graph = GraphBuilder.build({ files, dependencyGraph, backendResult, frontendCalls, apiMapping, security });
  const report = ReportGenerator.generate({
    languageInfo,
    frameworkInfo: { primary: { framework: 'express', confidence: 0.95 }, all: [] },
    backendResult, deadCode, security, performance, apiMapping,
  });

  console.log('\n--- Routes detected ---');
  backendResult.routes.forEach(r => console.log(`  ${r.method} ${r.path} -> ${r.handlerName} [${r.file}:${r.line}]`));

  console.log('\n--- Models detected ---');
  backendResult.models.forEach(m => console.log(`  ${m.name} (${m.orm}) [${m.file}]`));

  console.log('\n--- Dependency edges ---');
  dependencyGraph.edges.forEach(e => console.log(`  ${e.from} -> ${e.to}`));

  console.log('\n--- Dead code ---');
  console.log('  orphan files:', deadCode.orphanFiles);

  console.log('\n--- Security findings ---');
  security.findings.forEach(f => console.log(`  [${f.severity}] ${f.rule} @ ${f.file}:${f.line}`));

  console.log('\n--- API mapping ---');
  console.log('  matched:', apiMapping.matched.map(m => `${m.call.method} ${m.call.path}`));
  console.log('  unmatched frontend calls:', apiMapping.unmatchedFrontendCalls.map(c => `${c.method} ${c.path}`));

  console.log('\n--- Report health score ---');
  console.log('  score:', report.healthScore);

  console.log('\n=== Assertions ===');
  assert(backendResult.routes.length === 4, `expected 4 routes, got ${backendResult.routes.length}`);
  assert(backendResult.routes.some(r => r.method === 'GET' && r.path === '/health'), 'GET /health detected');
  assert(backendResult.routes.some(r => r.method === 'GET' && r.path === '/api/users'), 'GET /api/users (mount-prefixed) detected');
  assert(backendResult.routes.some(r => r.method === 'GET' && r.path === '/api/users/:id'), 'GET /api/users/:id (mount-prefixed) detected');
  assert(backendResult.models.length === 1 && backendResult.models[0].name === 'User', 'User model detected');
  assert(dependencyGraph.edges.some(e => e.from === 'backend/server.js' && e.to === 'backend/routes/users.js'), 'server.js -> routes/users.js edge found');
  assert(dependencyGraph.edges.some(e => e.from === 'backend/routes/users.js' && e.to === 'backend/models/User.js'), 'routes/users.js -> models/User.js edge found');
  assert(deadCode.orphanFiles.includes('backend/legacyHelper.js'), 'legacyHelper.js correctly flagged as orphan/dead code');
  assert(security.findings.some(f => f.rule === 'hardcoded-secret'), 'hardcoded API key flagged');
  assert(security.findings.some(f => f.rule === 'sql-string-concat'), 'SQL string concatenation flagged');
  assert(security.findings.every(f => ['high', 'medium', 'low'].includes(f.severity)), 'every security finding has a severity');
  assert(security.findings.every(f => !!f.file), 'every security finding is linked to a file');
  const vulnerableFileNode = graph.nodes.find(n => n.id === 'backend/routes/users.js');
  assert(vulnerableFileNode?.threatLevel === 'high' && vulnerableFileNode.threatCount > 0, 'file graph nodes carry highest threat level and finding count');
  assert(vulnerableFileNode.findings.length === vulnerableFileNode.threatCount, 'file graph nodes carry their specific security findings');
  const vulnerableRouteNode = graph.nodes.find(n => n.type === 'route' && n.label === 'GET /api/users');
  assert(vulnerableRouteNode?.threatLevel === 'high' && vulnerableRouteNode.threatCount > 0, 'route graph nodes carry source-file threat level and count');
  assert(vulnerableRouteNode.findings.length === vulnerableRouteNode.threatCount, 'route graph nodes carry source-file findings');
  assert(graph.nodes.every(n => ['high', 'medium', 'low', 'safe'].includes(n.threatLevel)), 'all graph nodes have a valid threat level');
  assert(graph.nodes.every(n => Array.isArray(n.findings)), 'all graph nodes carry a findings array');
  assert(frontendCalls.length === 3, `expected 3 frontend calls, got ${frontendCalls.length}`);
  assert(apiMapping.matched.length === 2, `expected 2 matched calls, got ${apiMapping.matched.length}`);
  assert(apiMapping.unmatchedFrontendCalls.some(c => c.path === '/api/orders'), '/api/orders correctly flagged as unmatched');
  assert(graph.nodes.length > 0 && graph.edges.length > 0, 'unified graph has nodes and edges');
  assert(typeof report.healthScore === 'number' && report.healthScore < 100, 'health score penalized for real issues');

  await verifyPersistentSessionStore();
  await verifyGitHubTokenForwarding();
  console.log('\nALL ASSERTIONS PASSED\n');
}

async function verifyPersistentSessionStore() {
  const originalFetch = globalThis.fetch;
  const originalUrl = process.env.UPSTASH_REDIS_REST_URL;
  const originalToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  const values = new Map();
  const authorizationHeaders = [];

  process.env.UPSTASH_REDIS_REST_URL = 'https://redis.example.test';
  process.env.UPSTASH_REDIS_REST_TOKEN = 'mock-redis-token';
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(input);
    const key = decodeURIComponent(url.pathname.split('/').pop());
    authorizationHeaders.push(options.headers?.Authorization);
    if (url.pathname.startsWith('/set/')) {
      values.set(key, options.body);
      return mockResponse({ result: 'OK' });
    }
    if (url.pathname.startsWith('/get/')) {
      return mockResponse({ result: values.get(key) || null });
    }
    if (url.pathname.startsWith('/del/')) {
      values.delete(key);
      return mockResponse({ result: 1 });
    }
    throw new Error('Unexpected mocked Redis command.');
  };

  try {
    await createSession('round-trip', {
      analysis: { report: { healthScore: 92 } },
      files: [{ relPath: 'src/index.js', content: 'export const ok = true;' }],
    });
    const session = await getSession('round-trip');
    assert(
      session?.files[0].content === 'export const ok = true;',
      'Upstash session data is compressed, persisted, and restored'
    );
    assert(
      authorizationHeaders.length === 2 && authorizationHeaders.every((value) => value === 'Bearer mock-redis-token'),
      'Upstash session requests use the configured REST token'
    );
    await deleteSession('round-trip');
    assert(await getSession('round-trip') === null, 'deleted Upstash sessions are no longer available');
  } finally {
    globalThis.fetch = originalFetch;
    if (originalUrl === undefined) delete process.env.UPSTASH_REDIS_REST_URL;
    else process.env.UPSTASH_REDIS_REST_URL = originalUrl;
    if (originalToken === undefined) delete process.env.UPSTASH_REDIS_REST_TOKEN;
    else process.env.UPSTASH_REDIS_REST_TOKEN = originalToken;
  }
}

async function verifyGitHubTokenForwarding() {
  const originalFetch = globalThis.fetch;
  const originalToken = process.env.GITHUB_TOKEN;
  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), 'xray-token-test-'));
  const zip = new AdmZip();
  zip.addFile('private-repo/src/index.js', Buffer.from('export const ok = true;'));
  const archive = zip.toBuffer();
  const requests = [];

  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(input);
    requests.push({ url: url.href, headers: { ...options.headers } });

    if (url.pathname === '/repos/owner/private') {
      return mockResponse({ default_branch: 'main' });
    }
    if (url.pathname.endsWith('/zipball/main')) {
      return mockResponse(null, 302, { location: 'https://codeload.github.com/owner/private/legacy.zip/main' });
    }
    if (url.pathname.endsWith('/commits/main')) {
      return mockResponse({ sha: 'test-commit' });
    }
    if (url.hostname === 'codeload.github.com') {
      return mockResponse(archive, 200, { 'content-length': String(archive.length) });
    }
    throw new Error(`Unexpected mocked GitHub URL: ${url.href}`);
  };

  process.env.GITHUB_TOKEN = 'server-default-token';
  let downloadedRepo;
  try {
    downloadedRepo = await fetchGitHubRepo('https://github.com/owner/private', {
      workDir,
      githubToken: 'temporary-user-token',
    });
    assert(
      requests.length === 4 && requests.every((request) => request.headers.Authorization === 'Bearer temporary-user-token'),
      'user token takes precedence and authenticates metadata, commit, and archive requests'
    );
    assert(!Object.prototype.hasOwnProperty.call(downloadedRepo, 'githubToken'), 'GitHub token is not returned in repository metadata');
    await cleanupGitHubRepo(downloadedRepo);
    downloadedRepo = null;
  } finally {
    if (downloadedRepo) await cleanupGitHubRepo(downloadedRepo);
    globalThis.fetch = originalFetch;
    if (originalToken === undefined) delete process.env.GITHUB_TOKEN;
    else process.env.GITHUB_TOKEN = originalToken;
    await fs.rm(workDir, { recursive: true, force: true });
  }
}

function mockResponse(body, status = 200, responseHeaders = {}) {
  const bytes = Buffer.isBuffer(body) ? body : null;
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get(name) {
        return responseHeaders[name.toLowerCase()] || null;
      },
    },
    async json() {
      return body;
    },
    async arrayBuffer() {
      return bytes;
    },
  };
}

main().catch((err) => {
  console.error('\nSMOKE TEST FAILED:', err.message);
  process.exit(1);
});
