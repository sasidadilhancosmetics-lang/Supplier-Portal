import "server-only"

/**
 * Dev/ops timing for slow page loaders.
 * Enable with PERF_LOG=1 (any env) or automatically in development.
 * Logs one line: `[perf] <label> <ms>ms` — no PII, no query payloads.
 */
export function shouldLogServerTiming(): boolean {
  if (process.env.PERF_LOG === "1" || process.env.PERF_LOG === "true") {
    return true
  }
  return process.env.NODE_ENV === "development"
}

export async function withServerTiming<T>(
  label: string,
  run: () => Promise<T>,
): Promise<T> {
  if (!shouldLogServerTiming()) {
    return run()
  }

  const started = performance.now()
  try {
    return await run()
  } finally {
    const ms = Math.round(performance.now() - started)
    console.info(`[perf] ${label} ${ms}ms`)
  }
}
