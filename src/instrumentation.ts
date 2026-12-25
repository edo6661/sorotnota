export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { getEnv } = await import("@/server/config/env");
  try {
    getEnv();
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Invalid environment");
    process.exit(1);
  }
}
