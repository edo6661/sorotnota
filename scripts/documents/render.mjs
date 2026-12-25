import sharp from "sharp";
import { htmlOf } from "./templates.mjs";

// small fixed random numbers, so the same document always gets the same dirt
function random(seed) {
  let state = seed;
  return () => {
    state = (state * 1_664_525 + 1_013_904_223) % 4_294_967_296;
    return state / 4_294_967_296;
  };
}

function noise(width, height, strength, next) {
  const pixels = Buffer.alloc(width * height * 4);
  for (let index = 0; index < pixels.length; index += 4) {
    const dark = next() > 0.5 ? 255 : 0;
    pixels.set([dark, dark, dark, Math.round(next() * strength)], index);
  }
  return sharp(pixels, { raw: { width, height, channels: 4 } }).png().toBuffer();
}

async function scan(png, seed) {
  const next = random(seed);
  const paper = await sharp(png).rotate((next() - 0.5) * 1.6, { background: "#fff" }).grayscale().linear(0.86, 24).blur(0.5).toBuffer({ resolveWithObject: true });
  const dirt = await noise(paper.info.width, paper.info.height, 26, next);
  return sharp(paper.data).composite([{ input: dirt }]).jpeg({ quality: 82 }).toBuffer();
}

// paper on a dark table, a little turned, with uneven light
async function photo(png, seed) {
  const next = random(seed);
  const paper = await sharp(png).ensureAlpha().rotate((next() - 0.5) * 6, { background: "#0000" }).png().toBuffer({ resolveWithObject: true });
  const margin = 90;
  const [width, height] = [paper.info.width + 2 * margin, paper.info.height + 2 * margin];
  const light = Buffer.from(
    `<svg width="${width}" height="${height}"><defs><linearGradient id="g" x1="${next().toFixed(2)}" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff4dc" stop-opacity=".12"/><stop offset=".55" stop-color="#000" stop-opacity=".06"/><stop offset="1" stop-color="#000" stop-opacity=".34"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/></svg>`,
  );
  const table = sharp({ create: { width, height, channels: 3, background: "#4a3f36" } });
  const flat = await table.composite([{ input: paper.data, left: margin, top: margin }, { input: light }, { input: await noise(width, height, 34, next) }]).png().toBuffer();
  return sharp(flat).blur(0.7).jpeg({ quality: 78 }).toBuffer();
}

// `browser` is a Playwright browser; the result is one file as a guest would upload it
export async function renderDocument(browser, document, seed) {
  const { width, html } = htmlOf(document);
  const page = await browser.newPage({ viewport: { width, height: 300 }, deviceScaleFactor: document.type === "INVOICE" ? 1.8 : 2 });
  try {
    await page.setContent(`<!doctype html><style>html,body{margin:0;background:#fff;color:#111}</style><main>${html}</main>`);
    if (document.capture === "digital") return { extension: "pdf", mimeType: "application/pdf", bytes: await page.pdf({ format: "A4", printBackground: true }) };
    const png = await page.screenshot({ fullPage: true });
    return { extension: "jpg", mimeType: "image/jpeg", bytes: await (document.capture === "photo" ? photo : scan)(png, seed) };
  } finally {
    await page.close();
  }
}
