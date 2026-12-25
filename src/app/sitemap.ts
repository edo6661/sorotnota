import type { MetadataRoute } from "next";
import { getEnv } from "@/server/config/env";

export const dynamic = "force-dynamic";

export default function sitemap(): MetadataRoute.Sitemap {
  const origin = getEnv().APP_ORIGIN;
  return [{ url: origin }, { url: `${origin}/accuracy` }];
}
