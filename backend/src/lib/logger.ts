export function logInfo(scope: string, message: string, meta?: Record<string, unknown>): void {
  const payload = {
    level: 'info',
    ts: new Date().toISOString(),
    scope,
    message,
    ...(meta ?? {}),
  };
  console.log(JSON.stringify(payload));
}

export function logWarn(scope: string, message: string, meta?: Record<string, unknown>): void {
  const payload = {
    level: 'warn',
    ts: new Date().toISOString(),
    scope,
    message,
    ...(meta ?? {}),
  };
  console.warn(JSON.stringify(payload));
}

export function logError(scope: string, message: string, meta?: Record<string, unknown>): void {
  const payload = {
    level: 'error',
    ts: new Date().toISOString(),
    scope,
    message,
    ...(meta ?? {}),
  };
  console.error(JSON.stringify(payload));
}
