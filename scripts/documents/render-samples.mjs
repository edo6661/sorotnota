import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright";
import { renderDocument } from "./render.mjs";
import { SAMPLES } from "./samples.mjs";

// needs an installed Chrome; run samples:extract afterwards
await mkdir("samples/files", { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const [index, sample] of SAMPLES.entries()) {
    const { extension, bytes } = await renderDocument(browser, sample, 100 + index);
    await writeFile(`samples/files/${sample.key}.${extension}`, bytes);
    console.log(sample.key, extension, bytes.length);
  }
} finally {
  await browser.close();
}
