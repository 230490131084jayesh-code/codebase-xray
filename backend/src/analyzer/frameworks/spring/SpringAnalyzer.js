import { BaseAnalyzer } from '../../factory/BaseAnalyzer.js';
import { readFileSafe } from '../../utils/fileWalker.js';

// @GetMapping("/path") / @PostMapping(value = "/path")
const MAPPING_RE = /@(Get|Post|Put|Delete|Patch|Request)Mapping\(\s*(?:value\s*=\s*)?["']([^"']*)["']/g;
// @RequestMapping("/api") on the class, used as prefix
const CLASS_MAPPING_RE = /@RequestMapping\(\s*(?:value\s*=\s*)?["']([^"']*)["']\s*\)\s*\n(?:public\s+)?class\s+([A-Za-z0-9_]+)/g;
// public ResponseType methodName(
const METHOD_NAME_RE = /(?:public|private|protected)\s+[\w<>\[\],\s]+\s+([A-Za-z0-9_]+)\s*\(/;
// @Entity class
const ENTITY_RE = /@Entity\s*\n(?:public\s+)?class\s+([A-Za-z0-9_]+)/g;
// @Component / @Service used as global beans, treated as middleware-equivalents
const COMPONENT_RE = /@(Component|Service|Interceptor)\s*\n(?:public\s+)?class\s+([A-Za-z0-9_]+)/g;

export class SpringAnalyzer extends BaseAnalyzer {
  async analyze() {
    const result = this.emptyResult('spring');
    const javaFiles = this.filesByExt('java');

    for (const file of javaFiles) {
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
    let classPrefix = '';
    const classMatch = CLASS_MAPPING_RE.exec(content);
    if (classMatch) classPrefix = classMatch[1];

    let match;
    MAPPING_RE.lastIndex = 0;
    while ((match = MAPPING_RE.exec(content)) !== null) {
      const [, verb, routePath] = match;
      const method = verb === 'Request' ? 'ANY' : verb.toUpperCase();
      const restOfFile = content.slice(match.index);
      const methodNameMatch = METHOD_NAME_RE.exec(restOfFile.slice(0, 400));
      const handlerName = methodNameMatch ? methodNameMatch[1] : 'unknown';
      const line = content.slice(0, match.index).split('\n').length;

      result.routes.push({
        method,
        path: joinPaths(classPrefix, routePath),
        file: file.relPath,
        line,
        handlerName,
        middleware: [],
      });
    }
  }

  extractModels(content, file, result) {
    let match;
    ENTITY_RE.lastIndex = 0;
    while ((match = ENTITY_RE.exec(content)) !== null) {
      result.models.push({ name: match[1], file: file.relPath, fields: [], orm: 'jpa' });
    }
  }

  extractMiddleware(content, file, result) {
    let match;
    COMPONENT_RE.lastIndex = 0;
    while ((match = COMPONENT_RE.exec(content)) !== null) {
      result.middleware.push({ name: match[2], file: file.relPath, appliesTo: match[1].toLowerCase() });
    }
  }

  detectEntryPoint(content, file, result) {
    if (/@SpringBootApplication/.test(content)) {
      result.entryPoints.push({ file: file.relPath, description: 'Spring Boot application entry point' });
    }
  }
}

function joinPaths(prefix, suffix) {
  if (!prefix) return suffix.startsWith('/') ? suffix : `/${suffix}`;
  const p = prefix.endsWith('/') ? prefix.slice(0, -1) : prefix;
  const s = suffix.startsWith('/') ? suffix : `/${suffix}`;
  return `${p}${s}`;
}
