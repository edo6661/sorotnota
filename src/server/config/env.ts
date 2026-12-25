import { z } from "zod";

const LOCAL_ONLY = "local-dev-only";

const perWindow = (fallback: number) => z.coerce.number().int().min(1).default(fallback);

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
    RATE_LIMIT_WORKSPACES_PER_HOUR: perWindow(20),
    RATE_LIMIT_UPLOADS_PER_MINUTE: perWindow(30),
    RATE_LIMIT_SAMPLES_PER_MINUTE: perWindow(30),
    RATE_LIMIT_EXPORTS_PER_MINUTE: perWindow(20),
    RATE_LIMIT_MUTATIONS_PER_MINUTE: perWindow(120),
    // 0 blocks every real AI call
    QUOTA_WORKSPACE_PER_DAY: z.coerce.number().int().min(0).default(10),
    QUOTA_IP_PER_DAY: z.coerce.number().int().min(0).default(20),
    QUOTA_TOTAL_PER_DAY: z.coerce.number().int().min(0).default(100),
    // off: uploads answer 503, samples still work; mock: fixed local rules, never in production
    AI_PROVIDER: z.enum(["off", "mock", "gemini"]).default("off"),
    // only the worker gets the key
    GEMINI_API_KEY: z.string().min(1).optional(),
    GEMINI_MODEL: z.string().min(1).max(64).default("gemini-3.5-flash-lite"),
    WORKER_HEALTH_PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  })
  .superRefine((env, ctx) => {
    if (env.APP_ENV !== "production") return;
    if (!env.APP_ORIGIN.startsWith("https://")) ctx.addIssue({ code: "custom", path: ["APP_ORIGIN"], message: "must use https in production" });
    if (env.AI_PROVIDER === "mock") ctx.addIssue({ code: "custom", path: ["AI_PROVIDER"], message: "must not be mock in production" });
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
