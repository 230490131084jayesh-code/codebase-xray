import { BaseAnalyzer } from '../../factory/BaseAnalyzer.js';
import { readFileSafe } from '../../utils/fileWalker.js';

// @app.get("/path") / @router.post("/path")
const ROUTE_RE = /@(?:app|router)\.(get|post|put|delete|patch|options)\(\s*['"]([^'"]*)['"]/g;
// def handler_name( right after a decorator
const DEF_RE = /^def\s+([A-Za-z0-9_]+)\s*\(/m;
// class Foo(BaseModel):  -> Pydantic model
const PYDANTIC_MODEL_RE = /class\s+([A-Za-z0-9_]+)\(\s*BaseModel\s*\)/g;
// SQLAlchemy: class Foo(Base):
const SQLALCHEMY_MODEL_RE = /class\s+([A-Za-z0-9_]+)\(\s*Base\s*\)/g;
// app.include_router / app.add_middleware
const MIDDLEWARE_RE = /app\.add_middleware\(\s*([A-Za-z0-9_.]+)/g;
const DEPENDS_RE = /Depends\(\s*([A-Za-z0-9_]+)\s*\)/g;

export class FastAPIAnalyzer extends BaseAnalyzer {
  async analyze() {
    const result = this.emptyResult('fastapi');
    const pyFiles = this.filesByExt('py');

    for (const file of pyFiles) {
      const content = await readFileSafe(file.absPath);
      if (!content) continue;

      this.extractRoutes(content, file, result);
      this.extractModels(content, file, result);
      this.extractMiddleware(content, file, result);
      this.detectEntryPoint(content, file, result);
    }

    return result;
  }

  extractRoutes(content, file, result) {
    let match;
    ROUTE_RE.lastIndex = 0;
    while ((match = ROUTE_RE.exec(content)) !== null) {
      const [, method, routePath] = match;
      const restOfFile = content.slice(match.index);
      const defMatch = DEF_RE.exec(restOfFile);
      const handlerName = defMatch ? defMatch[1] : 'unknown';
      const line = content.slice(0, match.index).split('\n').length;

      // Dependency-injected middleware-equivalents (Depends(...))
      const depSlice = restOfFile.slice(0, 300);
      const deps = [];
      let depMatch;
      DEPENDS_RE.lastIndex = 0;
      while ((depMatch = DEPENDS_RE.exec(depSlice)) !== null) deps.push(depMatch[1]);

      result.routes.push({
        method: method.toUpperCase(),
        path: routePath,
        file: file.relPath,
        line,
        handlerName,
        middleware: deps,
      });
    }
  }

  extractModels(content, file, result) {
    let match;
    PYDANTIC_MODEL_RE.lastIndex = 0;
    while ((match = PYDANTIC_MODEL_RE.exec(content)) !== null) {
      result.models.push({ name: match[1], file: file.relPath, fields: [], orm: 'pydantic' });
    }
    SQLALCHEMY_MODEL_RE.lastIndex = 0;
    while ((match = SQLALCHEMY_MODEL_RE.exec(content)) !== null) {
      result.models.push({ name: match[1], file: file.relPath, fields: [], orm: 'sqlalchemy' });
    }
  }

  extractMiddleware(content, file, result) {
    let match;
    MIDDLEWARE_RE.lastIndex = 0;
    while ((match = MIDDLEWARE_RE.exec(content)) !== null) {
      result.middleware.push({ name: match[1], file: file.relPath, appliesTo: 'global' });
    }
  }

  detectEntryPoint(content, file, result) {
    if (/FastAPI\(/.test(content)) {
      result.entryPoints.push({ file: file.relPath, description: 'FastAPI app instantiation' });
    }
  }
}
