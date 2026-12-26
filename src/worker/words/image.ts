import sharp from "sharp";

const MAX_PIXELS = 40_000_000;
// enough for small print, and it bounds the memory of one OCR run
const MAX_SIDE = 2_200;
const MIN_SIDE = 1_200;
// readable for the model, and small enough for five pages in one request
const PICTURE_SIDE = 1_600;
// a long receipt may be taller, or its print becomes too narrow to read
const PICTURE_WIDTH = 900;
const PICTURE_MAX_SIDE = 4_000;

export type OcrImage = { png: Buffer; width: number; height: number; scale: number };

// evens out shadows and paper color, and turns a dark table around the paper white
async function cleanPaper(gray: Buffer, width: number, height: number): Promise<Buffer> {
  const raw = { width, height, channels: 1 } as const;
  // the brightness of the paper around each point, measured on a small copy without its print
  const small = await sharp(gray, { raw })
    .resize({ width: Math.max(16, Math.ceil(width / 8)), height: Math.max(16, Math.ceil(height / 8)), fit: "fill" })
    .median(9)
    .blur(Math.max(0.5, Math.max(width, height) / 160))
    .toColourspace("b-w")
    .raw()
    .toBuffer({ resolveWithObject: true });
  const around = await sharp(small.data, { raw: small.info }).resize({ width, height, fit: "fill" }).toColourspace("b-w").raw().toBuffer();
  const paper = small.data.toSorted()[Math.floor(small.data.length * 0.9)] ?? 255;
  const clean = Buffer.alloc(gray.length);
  // a higher limit also removes more of the table, but then print in a deep shadow is lost
  for (let index = 0; index < gray.length; index++) {
    const light = around[index]!;
    clean[index] = light < paper * 0.3 ? 255 : Math.min(255, Math.max(0, (255 * (gray[index]! / Math.max(1, light) - 0.35)) / 0.55));
  }
  return clean;
}

// the page as the model sees it; writing it anew also drops the location and other data a phone stores in the file
export async function takePicture(bytes: Uint8Array): Promise<Buffer> {
  const { autoOrient } = await sharp(bytes, { limitInputPixels: MAX_PIXELS }).metadata();
  const longest = Math.max(autoOrient.width, autoOrient.height);
  const scale = Math.max(PICTURE_SIDE / longest, Math.min(PICTURE_WIDTH / Math.min(autoOrient.width, autoOrient.height), PICTURE_MAX_SIDE / longest));
  const side = Math.round(longest * scale);
  return sharp(bytes, { limitInputPixels: MAX_PIXELS })
    .autoOrient()
    .flatten({ background: "#fff" })
    .resize({ width: side, height: side, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 85 })
    .toBuffer();
}

// applies the EXIF orientation, so coordinates describe the image as people see it
export async function prepareImage(bytes: Uint8Array): Promise<OcrImage> {
  const { autoOrient } = await sharp(bytes, { limitInputPixels: MAX_PIXELS }).metadata();
  const { width, height } = autoOrient;
  const longest = Math.max(width, height);
  const scale = longest > MAX_SIDE ? MAX_SIDE / longest : longest < MIN_SIDE ? Math.min(2, MIN_SIDE / longest) : 1;
  const { data, info } = await sharp(bytes, { limitInputPixels: MAX_PIXELS })
    .autoOrient()
    .flatten({ background: "#fff" })
    .grayscale()
    .resize({ width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)), fit: "fill" })
    .toColourspace("b-w")
    .raw()
    .toBuffer({ resolveWithObject: true });
  const png = await sharp(await cleanPaper(data, info.width, info.height), { raw: { width: info.width, height: info.height, channels: 1 } })
    .blur(0.7)
    .normalise()
    // without a density the OCR engine logs a warning for every page
    .withMetadata({ density: 72 })
    .png({ compressionLevel: 3 })
    .toBuffer();
  return { png, width, height, scale };
}
