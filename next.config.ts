import path from "node:path";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const config: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  // pinned so a parent lockfile never changes the traced output
  outputFileTracingRoot: path.resolve(import.meta.dirname),
  turbopack: { root: path.resolve(import.meta.dirname) },
  serverExternalPackages: ["pg", "pg-boss", "pdfjs-dist", "sharp"],
  // pdf.js is loaded inside a worker thread, which tracing cannot see
  outputFileTracingIncludes: { "/api/v1/documents": ["./node_modules/pdfjs-dist/package.json", "./node_modules/pdfjs-dist/legacy/build/pdf.mjs", "./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs"] },
};

export default createNextIntlPlugin("./src/i18n/request.ts")(config);
