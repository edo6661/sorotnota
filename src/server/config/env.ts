import { z } from "zod";

const LOCAL_ONLY = "local-dev-only";

const schema = z
  .object({
    // missing means production, so a forgotten variable never relaxes the checks
    APP_ENV: z.enum(["local", "production"]).default("production"),
    APP_ORIGIN: z.url({ protocol: /^https?$/ }).refine((value) => URL.canParse(value) && new URL(value).origin === value, "must be an origin without a path"),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    S3_ENDPOINT: z.url({ protocol: /^https?$/ }),
    S3_REGION: z.string().min(1),
    S3_BUCKET: z.string().min(1),
    S3_ACCESS_KEY_ID: z.string().min(1),
    S3_SECRET_ACCESS_KEY: z.string().min(1),
    S3_CREATE_BUCKET: z.stringbool().default(false),
    // keys the hashed client address; rotating it only resets the per-address counters
    IP_HASH_SECRET: z.string().min(32),
    // set by the trusted proxy; without it every client shares one bucket
    TRUSTED_IP_HEADER: z.string().min(1).optional(),
    RATE_LIMIT_WORKSPACES_PER_HOUR: z.coerce.number().int().min(1).default(20),
    WORKER_HEALTH_PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  })
  .superRefine((env, ctx) => {
    if (env.APP_ENV !== "production") return;
    if (!env.APP_ORIGIN.startsWith("https://")) ctx.addIssue({ code: "custom", path: ["APP_ORIGIN"], message: "must use https in production" });
    if (!env.TRUSTED_IP_HEADER) ctx.addIssue({ code: "custom", path: ["TRUSTED_IP_HEADER"], message: "is required in production" });
    for (const [key, value] of Object.entries(env)) {
      if (typeof value === "string" && value.includes(LOCAL_ONLY)) ctx.addIssue({ code: "custom", path: [key], message: "uses a local-only value" });
    }
  });

export type Env = z.output<typeof schema>;

export class EnvError extends Error {}

export function parseEnv(source: Record<string, string | undefined>): Env {
  const filled = Object.fromEntries(Object.entries(source).filter(([, value]) => value !== ""));
  const result = schema.safeParse(filled);
  if (result.success) return result.data;
  // names and reasons only; values may be secrets
  throw new EnvError(`Invalid environment: ${result.error.issues.map((issue) => `${issue.path.join(".")} (${issue.message})`).join(", ")}`);
}

let cached: Env | undefined;

export function getEnv(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}
