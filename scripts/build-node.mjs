import { execFileSync } from "node:child_process";
import { build } from "esbuild";

const SERVICES = { worker: "src/worker/main.ts", setup: "src/server/setup.ts", "check-queue": "scripts/check-queue.ts", "demo-reset": "scripts/demo-reset.ts" };
// local tools are built only when they are named, so they never reach an image
const TOOLS = { "extract-samples": "scripts/documents/extract-samples.ts", evaluate: "scripts/documents/evaluate.ts" };

const names = process.argv.slice(2);
const entryPoints = names.length > 0 ? Object.fromEntries(names.map((name) => [name, TOOLS[name]])) : SERVICES;

await build({
  entryPoints,
  outdir: "dist",
  outExtension: { ".js": ".mjs" },
  bundle: true,
  platform: "node",
  target: "node26",
  format: "esm",
  sourcemap: "linked",
  tsconfig: "tsconfig.json",
  // native modules, and packages that load their own files, stay in node_modules
  external: ["pg-native", "sharp", "@napi-rs/canvas", "pdfjs-dist", "tesseract.js"],
  // bundled CommonJS packages still call require() for Node built-ins
  banner: { js: 'import { createRequire as createBundleRequire } from "node:module"; const require = createBundleRequire(import.meta.url);' },
  logLevel: "warning",
});

// a clash between the banner and a source file only shows up when Node.js reads the result
for (const name of Object.keys(entryPoints)) execFileSync(process.execPath, ["--check", `dist/${name}.mjs`], { stdio: "inherit" });
