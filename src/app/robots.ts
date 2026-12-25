import type { MetadataRoute } from "next";
import { getEnv } from "@/server/config/env";

// the address is only known when the server runs, not when the image is built
export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/inbox", "/documents/"] }, sitemap: `${getEnv().APP_ORIGIN}/sitemap.xml` };
}
