/**
 * BaseAnalyzer defines the contract every framework-specific analyzer
 * must implement. Subclasses receive the full file list + rootDir and
 * return a normalized shape so the rest of the pipeline (graph builder,
 * report generator, docs generator) never needs to know which framework
 * produced the data.
 *
 * Normalized output shape (returned by analyze()):
 * {
 *   framework: string,
 *   routes: [{ method, path, file, line, handlerName, middleware: [] }],
 *   models: [{ name, file, fields: [{ name, type }] }],
 *   middleware: [{ name, file, appliesTo: 'global'|'route' }],
 *   entryPoints: [{ file, description }],
 * }
 */
export class BaseAnalyzer {
  constructor(rootDir, files) {
    this.rootDir = rootDir;
    this.files = files;
  }

  /** Override in subclass */
  async analyze() {
    throw new Error('analyze() must be implemented by subclass');
  }

  /** Helper: filter this.files to a given extension */
  filesByExt(ext) {
    return this.files.filter((f) => f.ext === ext);
  }

  /** Helper: build an empty normalized result, so subclasses can spread over it */
  emptyResult(framework) {
    return {
      framework,
      routes: [],
      models: [],
      middleware: [],
      entryPoints: [],
    };
  }
}
