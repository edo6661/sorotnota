import sharp from "sharp";

const MAX_PIXELS = 40_000_000;
// enough for small print, and it bounds the memory of one OCR run
const MAX_SIDE = 2_200;
const MIN_SIDE = 1_200;

export type OcrImage = { png: Buffer; width: number; height: number; scale: number };

// applies the EXIF orientation, so coordinates describe the image as people see it
export async function prepareImage(bytes: Uint8Array): Promise<OcrImage> {
  const { autoOrient } = await sharp(bytes, { limitInputPixels: MAX_PIXELS }).metadata();
  const { width, height } = autoOrient;
  const longest = Math.max(width, height);
  const scale = longest > MAX_SIDE ? MAX_SIDE / longest : longest < MIN_SIDE ? Math.min(2, MIN_SIDE / longest) : 1;
  const png = await sharp(bytes, { limitInputPixels: MAX_PIXELS })
    .autoOrient()
    .flatten({ background: "#fff" })
    .grayscale()
    .resize({ width: Math.round(width * scale), height: Math.round(height * scale), fit: "fill" })
    .normalise()
    .png({ compressionLevel: 3 })
    .toBuffer();
  return { png, width, height, scale };
}
