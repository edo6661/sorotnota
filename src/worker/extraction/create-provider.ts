import { EnvError, type Env } from "@/server/config/env";
import { createGeminiProvider } from "./gemini";
import { createMockProvider } from "./mock";
import type { ExtractionProvider } from "./provider";

// only the worker needs the key, so only the worker checks it
export function createProvider(env: Pick<Env, "AI_PROVIDER" | "GEMINI_API_KEY" | "GEMINI_MODEL">): ExtractionProvider | null {
  if (env.AI_PROVIDER === "off") return null;
  if (env.AI_PROVIDER === "mock") return createMockProvider();
  if (!env.GEMINI_API_KEY) throw new EnvError("Invalid environment: GEMINI_API_KEY (is required when AI_PROVIDER is gemini)");
  return createGeminiProvider({ apiKey: env.GEMINI_API_KEY, model: env.GEMINI_MODEL });
}
