import path from "node:path";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const config: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  // pinned so a parent lockfile never changes the traced output
  outputFileTracingRoot: path.resolve(import.meta.dirname),
  turbopack: { root: path.resolve(import.meta.dirname) },
  serverExternalPackages: ["pg", "pg-boss"],
};

export default createNextIntlPlugin("./src/i18n/request.ts")(config);
