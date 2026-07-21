import { ExpressAnalyzer } from '../frameworks/express/ExpressAnalyzer.js';
import { FastAPIAnalyzer } from '../frameworks/fastapi/FastAPIAnalyzer.js';
import { DjangoAnalyzer } from '../frameworks/django/DjangoAnalyzer.js';
import { RailsAnalyzer } from '../frameworks/rails/RailsAnalyzer.js';
import { SpringAnalyzer } from '../frameworks/spring/SpringAnalyzer.js';

const REGISTRY = {
  express: ExpressAnalyzer,
  fastapi: FastAPIAnalyzer,
  django: DjangoAnalyzer,
  rails: RailsAnalyzer,
  spring: SpringAnalyzer,
};

export class AnalyzerFactory {
  /**
   * @param {string} framework - key from detectFrameworks() e.g. 'express'
   * @param {string} rootDir
   * @param {Array} files - from fileWalker
   * @returns {BaseAnalyzer|null}
   */
  static create(framework, rootDir, files) {
    const AnalyzerClass = REGISTRY[framework];
    if (!AnalyzerClass) return null;
    return new AnalyzerClass(rootDir, files);
  }

  static supportedFrameworks() {
    return Object.keys(REGISTRY);
  }
}
