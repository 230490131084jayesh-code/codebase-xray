/**
 * Matches frontend API calls (from smartApiScanner) against backend
 * routes (from a framework analyzer) to answer: "which frontend calls
 * have a matching backend route, and which backend routes are unused
 * by the frontend?"
 */
export class ApiMappingEngine {
  /**
   * @param {Array} backendRoutes - normalized routes [{ method, path, file, line, handlerName }]
   * @param {Array} frontendCalls - normalized calls [{ method, path, file, line }]
   */
  static map(backendRoutes, frontendCalls) {
    const matched = [];
    const unmatchedFrontendCalls = [];
    const usedRouteKeys = new Set();

    for (const call of frontendCalls) {
      const route = backendRoutes.find((r) => routeMatches(r, call));
      if (route) {
        matched.push({ call, route });
        usedRouteKeys.add(routeKey(route));
      } else {
        unmatchedFrontendCalls.push(call);
      }
    }

    const unusedBackendRoutes = backendRoutes.filter((r) => !usedRouteKeys.has(routeKey(r)));

    return {
      matched,
      unmatchedFrontendCalls,
      unusedBackendRoutes,
      summary: {
        totalFrontendCalls: frontendCalls.length,
        totalBackendRoutes: backendRoutes.length,
        matchedCount: matched.length,
        unmatchedFrontendCount: unmatchedFrontendCalls.length,
        unusedBackendCount: unusedBackendRoutes.length,
      },
    };
  }
}

function routeKey(route) {
  return `${route.method}:${route.path}`;
}

function routeMatches(route, call) {
  if (route.method !== 'ANY' && call.method !== route.method) return false;
  return pathPatternMatches(route.path, call.path);
}

// Converts an Express-style path (/users/:id) into a regex and tests
// against the frontend's normalized call path (which uses :param for
// any interpolated segment).
function pathPatternMatches(routePath, callPath) {
  const routeSegments = routePath.split('/').filter(Boolean);
  const callSegments = callPath.split('/').filter(Boolean);
  if (routeSegments.length !== callSegments.length) return false;

  return routeSegments.every((seg, i) => {
    const callSeg = callSegments[i];
    const isRouteParam = seg.startsWith(':') || seg.startsWith('{');
    const isCallParam = callSeg === ':param';
    if (isRouteParam || isCallParam) return true;
    return seg === callSeg;
  });
}
