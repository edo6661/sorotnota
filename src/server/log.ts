type Fields = Record<string, unknown>;

function describe(error: unknown): Fields {
  if (!(error instanceof Error)) return { error: typeof error === "object" && error && "message" in error ? String(error.message) : String(error) };
  const code = "code" in error ? error.code : undefined;
  // drizzle puts bound values in its message, so log the driver error behind it instead
  if (error.cause instanceof Error) return describe(error.cause);
  return { error: error.message, name: error.name, ...(code ? { code } : {}), stack: error.stack };
}

function write(level: "info" | "warn" | "error", message: string, fields: Fields) {
  const line = JSON.stringify({ time: new Date().toISOString(), level, message, ...fields });
  if (level === "error") console.error(line);
  else console.log(line);
}

export const log = {
  info: (message: string, fields: Fields = {}) => write("info", message, fields),
  warn: (message: string, fields: Fields = {}) => write("warn", message, fields),
  error: (message: string, error: unknown, fields: Fields = {}) => write("error", message, { ...fields, ...describe(error) }),
};
