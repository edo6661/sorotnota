import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["src/features/**", "src/components/**", "src/lib/**", "src/shared/**"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [{ group: ["@/server/*", "@/worker/*", "**/server/*"], message: "Server code must not reach client bundles." }] }],
    },
  },
  globalIgnores([".next/**", "dist/**", "public/pdfjs/**", "next-env.d.ts", "coverage/**"]),
]);
