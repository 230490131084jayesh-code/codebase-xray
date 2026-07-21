import { readFileSafe, findFile } from '../utils/fileWalker.js';

/**
 * Detects which backend framework(s) a codebase uses by looking at
 * manifest files (package.json, requirements.txt, Gemfile, pom.xml, etc.)
 * and falling back to import-pattern sniffing across source files.
 */
export async function detectFrameworks(rootDir, files) {
  const detected = [];

  // --- Node.js: package.json ---
  const pkgPath = await findFile(rootDir, 'package.json');
  if (pkgPath) {
    const raw = await readFileSafe(pkgPath);
    if (raw) {
      try {
        const pkg = JSON.parse(raw);
        const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
        if (deps.express) detected.push({ framework: 'express', language: 'JavaScript/TypeScript', confidence: 0.95 });
        if (deps['@nestjs/core']) detected.push({ framework: 'nestjs', language: 'TypeScript', confidence: 0.9 });
        if (deps.fastify) detected.push({ framework: 'fastify', language: 'JavaScript/TypeScript', confidence: 0.9 });
        if (deps.koa) detected.push({ framework: 'koa', language: 'JavaScript/TypeScript', confidence: 0.85 });
      } catch {
        // malformed package.json, ignore
      }
    }
  }

  // --- Python: requirements.txt / pyproject.toml ---
  const reqPath = await findFile(rootDir, 'requirements.txt');
  const pyprojectPath = await findFile(rootDir, 'pyproject.toml');
  const pyManifest = (await readFileSafe(reqPath)) || (await readFileSafe(pyprojectPath)) || '';
  if (/fastapi/i.test(pyManifest)) detected.push({ framework: 'fastapi', language: 'Python', confidence: 0.95 });
  if (/django/i.test(pyManifest)) detected.push({ framework: 'django', language: 'Python', confidence: 0.95 });
  if (/flask/i.test(pyManifest)) detected.push({ framework: 'flask', language: 'Python', confidence: 0.85 });

  // Fallback: manage.py is a very strong Django signal
  const managePyPath = await findFile(rootDir, 'manage.py');
  if (managePyPath && !detected.some((d) => d.framework === 'django')) {
    detected.push({ framework: 'django', language: 'Python', confidence: 0.9 });
  }

  // --- Ruby: Gemfile ---
  const gemfilePath = await findFile(rootDir, 'Gemfile');
  const gemfile = await readFileSafe(gemfilePath);
  if (gemfile && /rails/i.test(gemfile)) {
    detected.push({ framework: 'rails', language: 'Ruby', confidence: 0.95 });
  }

  // --- Java: pom.xml / build.gradle ---
  const pomPath = await findFile(rootDir, 'pom.xml');
  const gradlePath = await findFile(rootDir, 'build.gradle');
  const javaManifest = (await readFileSafe(pomPath)) || (await readFileSafe(gradlePath)) || '';
  if (/spring-boot|springframework/i.test(javaManifest)) {
    detected.push({ framework: 'spring', language: 'Java', confidence: 0.95 });
  }

  // --- Fallback: sniff imports directly if nothing matched yet ---
  if (detected.length === 0) {
    detected.push(...(await sniffByImports(files)));
  }

  // Dedup by framework name, keep highest confidence
  const byName = new Map();
  for (const d of detected) {
    const existing = byName.get(d.framework);
    if (!existing || existing.confidence < d.confidence) byName.set(d.framework, d);
  }

  const results = [...byName.values()].sort((a, b) => b.confidence - a.confidence);
  return {
    primary: results[0] || { framework: 'unknown', language: 'unknown', confidence: 0 },
    all: results,
  };
}

async function sniffByImports(files) {
  const found = [];
  const sampled = files.slice(0, 200); // cap for performance
  let expressHits = 0, fastapiHits = 0, djangoHits = 0, railsHits = 0, springHits = 0;

  for (const f of sampled) {
    const content = await readFileSafe(f.absPath);
    if (!content) continue;
    if (/require\(['"]express['"]\)|from ['"]express['"]/.test(content)) expressHits++;
    if (/from fastapi import|import fastapi/.test(content)) fastapiHits++;
    if (/from django|import django/.test(content)) djangoHits++;
    if (/class .*ApplicationController|Rails\.application/.test(content)) railsHits++;
    if (/@RestController|@SpringBootApplication|@RequestMapping/.test(content)) springHits++;
  }

  if (expressHits) found.push({ framework: 'express', language: 'JavaScript/TypeScript', confidence: Math.min(0.8, expressHits / 10) });
  if (fastapiHits) found.push({ framework: 'fastapi', language: 'Python', confidence: Math.min(0.8, fastapiHits / 10) });
  if (djangoHits) found.push({ framework: 'django', language: 'Python', confidence: Math.min(0.8, djangoHits / 10) });
  if (railsHits) found.push({ framework: 'rails', language: 'Ruby', confidence: Math.min(0.8, railsHits / 10) });
  if (springHits) found.push({ framework: 'spring', language: 'Java', confidence: Math.min(0.8, springHits / 10) });

  return found;
}
