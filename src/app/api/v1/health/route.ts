import { getPool, isDatabaseUp } from "@/server/db/client";
import { AppError } from "@/server/http/app-error";
import { handle, ok } from "@/server/http/respond";

export const dynamic = "force-dynamic";

export const GET = handle(async () => {
  if (!(await isDatabaseUp(getPool()))) throw new AppError("SERVICE_UNAVAILABLE", "The service is temporarily unavailable.");
  return ok({ status: "ok" });
});
