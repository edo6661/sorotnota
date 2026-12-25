import { getEnv } from "@/server/config/env";

try {
  getEnv();
} catch (error) {
  console.error(error instanceof Error ? error.message : "Invalid environment");
  process.exit(1);
}
