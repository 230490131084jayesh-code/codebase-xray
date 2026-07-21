import path from 'path';
import { BaseAnalyzer } from '../../factory/BaseAnalyzer.js';
import { readFileSafe } from '../../utils/fileWalker.js';

// Matches the start of a route declaration: app.get('/path', ...) / router.post("/path", ...)
// We only capture the method + path here; the argument list is then parsed
// with a balanced-paren scanner (regex alone can't handle nested parens in
// multi-line handler bodies).
const ROUTE_START_RE = /\b(?:app|router)\.(get|post|put|delete|patch|options|all)\(\s*(['"`])([^'"`]*)\2\s*,/g;

// require('./relative/path') bound to a variable — used to resolve router mounts.
const REQUIRE_BINDING_RE = /(?:const|let|var)\s+([A-Za-z0-9_]+)\s*=\s*require\(\s*['"](\.[^'"]*)['"]\s*\)/g;

// app.use('/prefix', someRouterVar) — modular router mounting.
const MOUNT_RE = /\b(?:app|router)\.use\(\s*['"]([^'"]*)['"]\s*,\s*([A-Za-z0-9_.]+)\s*\)/g;

// app.use(middleware) or app.use('/path', middleware) — general middleware registration.
const USE_RE = /\b(?:app|router)\.use\(\s*(?:(['"`])([^'"`]*)\1\s*,\s*)?([A-Za-z0-9_.]+)/g;

// Common ORM model patterns: Mongoose schemas, Sequelize models
const MONGOOSE_MODEL_RE = /mongoose\.model\(\s*['"`]([A-Za-z0-9_]+)['"`]/g;
const SEQUELIZE_MODEL_RE = /class\s+([A-Za-z0-9_]+)\s+extends\s+Model\b/g;

export class ExpressAnalyzer extends BaseAnalyzer {
  async analyze() {
    const result = this.emptyResult('express');
    const jsFiles = this.files.filter((f) => ['js', 'jsx', 'ts', 'tsx', 'mjs', 'cjs'].includes(f.ext));
    const relPaths = new Set(this.files.map((f) => f.relPath));

    // Pass 1: collect raw (unprefixed) routes/models/middleware, plus the
    // require-bindings and router-mount declarations needed to resolve
    // mount prefixes in pass 2.
    const requireBindingsByFile = new Map(); // file -> { varName: importPath }
    const mountsByFile = new Map(); // file -> [{ prefix, varName }]

    for (const file of jsFiles) {
      const content = await readFileSafe(file.absPath);
      if (!content) continue;

      this.extractRoutes(content, file, result);
      this.extractMiddleware(content, file, result);
      this.extractModels(content, file, result);
      this.detectEntryPoint(content, file, result);

      requireBindingsByFile.set(file.relPath, extractRequireBindings(content));
      mountsByFile.set(file.relPath, extractMounts(content));
    }

    // Pass 2: build a map of routerFile -> mountPrefix by resolving each
    // mount's varName back to the file it was required from, then apply
    // that prefix to routes defined in that file.
    const prefixByFile = buildPrefixMap(jsFiles, requireBindingsByFile, mountsByFile, relPaths);
    for (const route of result.routes) {
      const prefix = prefixByFile.get(route.file);
      if (prefix) route.path = joinRoutePaths(prefix, route.path);
    }

    return result;
  }

  extractRoutes(content, file, result) {
    let match;
    ROUTE_START_RE.lastIndex = 0;
    while ((match = ROUTE_START_RE.exec(content)) !== null) {
      const [, method, , routePath] = match;
      const callOpenParenIndex = content.indexOf('(', match.index + match[0].indexOf('.'));
      const args = extractBalancedArgs(content, callOpenParenIndex);
      if (args === null) continue;

      const line = content.slice(0, match.index).split('\n').length;
      const topLevelArgs = splitTopLevelArgs(args).slice(1); // drop the path string itself
      const { handlerName, middleware } = classifyHandlerArgs(topLevelArgs);

      result.routes.push({
        method: method.toUpperCase(),
        path: routePath,
        file: file.relPath,
        line,
        handlerName,
        middleware,
      });
    }
  }

  extractMiddleware(content, file, result) {
    let match;
    USE_RE.lastIndex = 0;
    while ((match = USE_RE.exec(content)) !== null) {
      const [, , scopedPath, name] = match;
      if (!name || name === 'express') continue;
      result.middleware.push({
        name,
        file: file.relPath,
        appliesTo: scopedPath ? `route:${scopedPath}` : 'global',
      });
    }
  }

  extractModels(content, file, result) {
    let match;
    MONGOOSE_MODEL_RE.lastIndex = 0;
    while ((match = MONGOOSE_MODEL_RE.exec(content)) !== null) {
      result.models.push({ name: match[1], file: file.relPath, fields: [], orm: 'mongoose' });
    }
    SEQUELIZE_MODEL_RE.lastIndex = 0;
    while ((match = SEQUELIZE_MODEL_RE.exec(content)) !== null) {
      result.models.push({ name: match[1], file: file.relPath, fields: [], orm: 'sequelize' });
    }
  }

  detectEntryPoint(content, file, result) {
    if (/\.listen\(/.test(content)) {
      result.entryPoints.push({ file: file.relPath, description: 'Server entry point (app.listen)' });
    }
  }
}

// --- Balanced-paren / arg-splitting helpers ---------------------------

/**
 * Given content and the index of an opening '(', returns the substring
 * between it and its matching ')', respecting nested (), {}, [], and
 * string/template literals. Returns null if unbalanced (e.g. truncated file).
 */
function extractBalancedArgs(content, openParenIndex) {
  let depth = 0;
  let inString = null; // ' " `
  for (let i = openParenIndex; i < content.length; i++) {
    const ch = content[i];
    if (inString) {
      if (ch === '\\') { i++; continue; } // skip escaped char
      if (ch === inString) inString = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') { inString = ch; continue; }
    if (ch === '(' || ch === '{' || ch === '[') depth++;
    else if (ch === ')' || ch === '}' || ch === ']') {
      depth--;
      if (depth === 0) return content.slice(openParenIndex + 1, i);
    }
  }
  return null; // unbalanced - bail out rather than guessing
}

/** Splits an argument-list string on top-level commas only. */
function splitTopLevelArgs(argsStr) {
  const parts = [];
  let depth = 0;
  let inString = null;
  let current = '';
  for (let i = 0; i < argsStr.length; i++) {
    const ch = argsStr[i];
    if (inString) {
      current += ch;
      if (ch === '\\') { current += argsStr[++i] ?? ''; continue; }
      if (ch === inString) inString = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') { inString = ch; current += ch; continue; }
    if (ch === '(' || ch === '{' || ch === '[') { depth++; current += ch; continue; }
    if (ch === ')' || ch === '}' || ch === ']') { depth--; current += ch; continue; }
    if (ch === ',' && depth === 0) { parts.push(current); current = ''; continue; }
    current += ch;
  }
  if (current.trim()) parts.push(current);
  return parts.map((p) => p.trim()).filter(Boolean);
}

/**
 * Given the top-level arguments after the route path (middleware..., handler),
 * determines the handler's name (best-effort) and the list of preceding
 * middleware identifiers.
 */
function classifyHandlerArgs(args) {
  if (args.length === 0) return { handlerName: 'anonymous', middleware: [] };

  const last = args[args.length - 1];
  const middleware = args.slice(0, -1)
    .map((a) => a.trim())
    .filter((a) => /^[A-Za-z0-9_.]+$/.test(a)); // only plain identifiers count as middleware refs

  const namedFnMatch = /^(?:async\s+)?function\s+([A-Za-z0-9_]+)\s*\(/.exec(last);
  if (namedFnMatch) return { handlerName: namedFnMatch[1], middleware };

  if (/^[A-Za-z0-9_.]+$/.test(last)) return { handlerName: last, middleware }; // reference to a named function

  return { handlerName: 'anonymous', middleware }; // arrow function or anonymous function expression
}

// --- Router-mount-prefix resolution ------------------------------------

function extractRequireBindings(content) {
  const bindings = {};
  let match;
  REQUIRE_BINDING_RE.lastIndex = 0;
  while ((match = REQUIRE_BINDING_RE.exec(content)) !== null) {
    bindings[match[1]] = match[2];
  }
  return bindings;
}

function extractMounts(content) {
  const mounts = [];
  let match;
  MOUNT_RE.lastIndex = 0;
  while ((match = MOUNT_RE.exec(content)) !== null) {
    mounts.push({ prefix: match[1], varName: match[2] });
  }
  return mounts;
}

function buildPrefixMap(jsFiles, requireBindingsByFile, mountsByFile, relPaths) {
  const prefixByFile = new Map();

  for (const file of jsFiles) {
    const mounts = mountsByFile.get(file.relPath) || [];
    if (mounts.length === 0) continue;
    const bindings = requireBindingsByFile.get(file.relPath) || {};
    const dir = path.dirname(file.relPath);

    for (const { prefix, varName } of mounts) {
      const importPath = bindings[varName];
      if (!importPath) continue;
      const resolved = resolveRelativeImport(dir, importPath, relPaths);
      if (resolved) prefixByFile.set(resolved, prefix);
    }
  }

  return prefixByFile;
}

function resolveRelativeImport(dir, importPath, relPaths) {
  const base = path.normalize(path.join(dir, importPath)).replace(/\\/g, '/');
  const candidates = [
    base, `${base}.js`, `${base}.jsx`, `${base}.ts`, `${base}.tsx`, `${base}.mjs`,
    `${base}/index.js`, `${base}/index.ts`,
  ];
  return candidates.find((c) => relPaths.has(c)) || null;
}

function joinRoutePaths(prefix, routePath) {
  const p = prefix.endsWith('/') ? prefix.slice(0, -1) : prefix;
  const r = routePath.startsWith('/') ? routePath : `/${routePath}`;
  const joined = `${p}${r}`;
  return joined === '' ? '/' : joined.replace(/\/+$/, '') || '/';
}
