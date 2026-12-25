import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright";
import { DATASET } from "./dataset.mjs";
import { renderDocument } from "./render.mjs";
import { truthOf } from "./templates.mjs";

// needs an installed Chrome; writes the files and the answer key that belongs to them
await mkdir("evaluation/files", { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
const documents = [];
try {
  for (const [index, document] of DATASET.entries()) {
    const { extension, bytes } = await renderDocument(browser, document, 1_000 + index);
    const file = `${document.key}.${extension}`;
    await writeFile(`evaluation/files/${file}`, bytes);
    documents.push({ key: document.key, file, capture: document.capture, synthetic: true, truth: truthOf(document) });
  }
} finally {
  await browser.close();
}
await writeFile("evaluation/dataset.json", `[\n${documents.map((document) => JSON.stringify(document)).join(",\n")}\n]\n`);
console.log(`${documents.length} documents`);
