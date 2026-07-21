import { BaseAnalyzer } from '../../factory/BaseAnalyzer.js';
import { readFileSafe } from '../../utils/fileWalker.js';

// path('route/', views.handler) or path('route/', SomeView.as_view())
const URLPATTERN_RE = /path\(\s*['"]([^'"]*)['"]\s*,\s*([A-Za-z0-9_.]+(?:\.as_view\(\))?)/g;
// class Foo(models.Model):
const MODEL_RE = /class\s+([A-Za-z0-9_]+)\(\s*models\.Model\s*\)/g;
// MIDDLEWARE = [ ... ] list in settings.py
const MIDDLEWARE_LIST_RE = /MIDDLEWARE\s*=\s*\[([^\]]*)\]/;

export class DjangoAnalyzer extends BaseAnalyzer {
  async analyze() {
    const result = this.emptyResult('django');
    const pyFiles = this.filesByExt('py');

    for (const file of pyFiles) {
      const content = await readFileSafe(file.absPath);
      if (!content) continue;

      if (/urls\.py$/.test(file.relPath)) this.extractRoutes(content, file, result);
      if (/models\.py$/.test(file.relPath)) this.extractModels(content, file, result);
      if (/settings\.py$/.test(file.relPath)) this.extractMiddleware(content, file, result);
      this.detectEntryPoint(content, file, result);
    }

    return result;
  }

  extractRoutes(content, file, result) {
    let match;
    URLPATTERN_RE.lastIndex = 0;
    while ((match = URLPATTERN_RE.exec(content)) !== null) {
      const [, routePath, handlerName] = match;
      const line = content.slice(0, match.index).split('\n').length;
      result.routes.push({
        method: 'ANY', // Django url patterns don't encode method directly (handled in views)
        path: routePath,
        file: file.relPath,
        line,
        handlerName,
        middleware: [],
      });
    }
  }

  extractModels(content, file, result) {
    let match;
    MODEL_RE.lastIndex = 0;
    while ((match = MODEL_RE.exec(content)) !== null) {
      result.models.push({ name: match[1], file: file.relPath, fields: [], orm: 'django-orm' });
    }
  }

  extractMiddleware(content, file, result) {
    const listMatch = MIDDLEWARE_LIST_RE.exec(content);
    if (!listMatch) return;
    const entries = listMatch[1]
      .split(',')
      .map((s) => s.trim().replace(/^['"]|['"]$/g, ''))
      .filter(Boolean);
    for (const name of entries) {
      result.middleware.push({ name, file: file.relPath, appliesTo: 'global' });
    }
  }

  detectEntryPoint(content, file, result) {
    if (/manage\.py$/.test(file.relPath)) {
      result.entryPoints.push({ file: file.relPath, description: 'Django management entry point' });
    }
  }
}
