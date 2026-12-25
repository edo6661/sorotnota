import { build } from "esbuild";

await build({
  entryPoints: { worker: "src/worker/main.ts", setup: "src/server/setup.ts", "check-queue": "scripts/check-queue.ts" },
  outdir: "dist",
  outExtension: { ".js": ".mjs" },
  bundle: true,
  platform: "node",
  target: "node26",
  format: "esm",
  sourcemap: "linked",
  tsconfig: "tsconfig.json",
  external: ["pg-native"],
  // bundled CommonJS packages still call require() for Node built-ins
  banner: { js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);' },
  logLevel: "warning",
});
