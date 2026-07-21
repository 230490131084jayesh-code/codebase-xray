import { BaseAnalyzer } from '../../factory/BaseAnalyzer.js';
import { readFileSafe } from '../../utils/fileWalker.js';

// get '/path', to: 'controller#action'  (routes.rb)
const ROUTE_RE = /\b(get|post|put|patch|delete)\s+['"]([^'"]*)['"]\s*,?\s*to:\s*['"]([^'"]*)['"]/g;
// resources :posts
const RESOURCES_RE = /resources\s+:([A-Za-z0-9_]+)/g;
// class Post < ApplicationRecord
const MODEL_RE = /class\s+([A-Za-z0-9_]+)\s*<\s*ApplicationRecord/g;
// before_action :method_name
const BEFORE_ACTION_RE = /before_action\s+:([A-Za-z0-9_]+)/g;

export class RailsAnalyzer extends BaseAnalyzer {
  async analyze() {
    const result = this.emptyResult('rails');
    const rbFiles = this.filesByExt('rb');

    for (const file of rbFiles) {
      const content = await readFileSafe(file.absPath);
      if (!content) continue;

      if (/routes\.rb$/.test(file.relPath)) this.extractRoutes(content, file, result);
      if (/app\/models\//.test(file.relPath)) this.extractModels(content, file, result);
      if (/app\/controllers\//.test(file.relPath)) this.extractMiddleware(content, file, result);
      this.detectEntryPoint(file, result);
    }

    return result;
  }

  extractRoutes(content, file, result) {
    let match;
    ROUTE_RE.lastIndex = 0;
    while ((match = ROUTE_RE.exec(content)) !== null) {
      const [, method, routePath, controllerAction] = match;
      const line = content.slice(0, match.index).split('\n').length;
      result.routes.push({
        method: method.toUpperCase(),
        path: routePath,
        file: file.relPath,
        line,
        handlerName: controllerAction,
        middleware: [],
      });
    }

    RESOURCES_RE.lastIndex = 0;
    while ((match = RESOURCES_RE.exec(content)) !== null) {
      const resource = match[1];
      const line = content.slice(0, match.index).split('\n').length;
      // resources expands to standard RESTful routes
      for (const [method, suffix] of [['GET', ''], ['POST', ''], ['GET', '/:id'], ['PATCH', '/:id'], ['DELETE', '/:id']]) {
        result.routes.push({
          method,
          path: `/${resource}${suffix}`,
          file: file.relPath,
          line,
          handlerName: `${resource}#(auto)`,
          middleware: [],
        });
      }
    }
  }

  extractModels(content, file, result) {
    let match;
    MODEL_RE.lastIndex = 0;
    while ((match = MODEL_RE.exec(content)) !== null) {
      result.models.push({ name: match[1], file: file.relPath, fields: [], orm: 'active-record' });
    }
  }

  extractMiddleware(content, file, result) {
    let match;
    BEFORE_ACTION_RE.lastIndex = 0;
    while ((match = BEFORE_ACTION_RE.exec(content)) !== null) {
      result.middleware.push({ name: match[1], file: file.relPath, appliesTo: 'controller' });
    }
  }

  detectEntryPoint(file, result) {
    if (/config\/application\.rb$/.test(file.relPath)) {
      result.entryPoints.push({ file: file.relPath, description: 'Rails application config entry point' });
    }
  }
}
