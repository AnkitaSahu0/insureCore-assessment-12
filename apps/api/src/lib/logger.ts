const REDACT_KEYS = new Set([
  "password",
  "password_hash",
  "passwordHash",
  "token",
  "refreshToken",
  "accessToken",
  "authorization",
  "secret",
  "nationalId",
  "ssn",
]);

function sanitize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sanitize);
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (REDACT_KEYS.has(k)) {
        out[k] = "[REDACTED]";
      } else {
        out[k] = sanitize(v);
      }
    }
    return out;
  }
  return value;
}

export const logger = {
  info(message: string, meta?: Record<string, unknown>) {
    console.log(
      JSON.stringify({
        ts: new Date().toISOString(),
        level: "info",
        message,
        ...(meta ? (sanitize(meta) as Record<string, unknown>) : {}),
      })
    );
  },
  warn(message: string, meta?: Record<string, unknown>) {
    console.warn(
      JSON.stringify({
        ts: new Date().toISOString(),
        level: "warn",
        message,
        ...(meta ? (sanitize(meta) as Record<string, unknown>) : {}),
      })
    );
  },
  error(message: string, meta?: Record<string, unknown>) {
    console.error(
      JSON.stringify({
        ts: new Date().toISOString(),
        level: "error",
        message,
        ...(meta ? (sanitize(meta) as Record<string, unknown>) : {}),
      })
    );
  },
};
