interface RouteMetric {
  count: number;
  errors: number;
  totalDurationMs: number;
}

class MetricsCollector {
  private startedAt = Date.now();
  private totalRequests = 0;
  private totalErrors = 0;
  private routes = new Map<string, RouteMetric>();

  record(method: string, path: string, statusCode: number, durationMs: number) {
    this.totalRequests += 1;
    if (statusCode >= 500) this.totalErrors += 1;
    const key = `${method} ${path}`;
    const current = this.routes.get(key) || { count: 0, errors: 0, totalDurationMs: 0 };
    current.count += 1;
    if (statusCode >= 400) current.errors += 1;
    current.totalDurationMs += durationMs;
    this.routes.set(key, current);
  }

  snapshot() {
    const byRoute: Record<string, { count: number; errors: number; avgMs: number }> = {};
    for (const [k, v] of this.routes.entries()) {
      byRoute[k] = {
        count: v.count,
        errors: v.errors,
        avgMs: Number((v.totalDurationMs / Math.max(v.count, 1)).toFixed(2)),
      };
    }
    return {
      uptimeSeconds: Math.floor((Date.now() - this.startedAt) / 1000),
      totalRequests: this.totalRequests,
      totalErrors: this.totalErrors,
      byRoute,
    };
  }
}

export const metrics = new MetricsCollector();
