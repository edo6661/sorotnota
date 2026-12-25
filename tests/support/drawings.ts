import path from "node:path";
import { createCanvas, GlobalFonts } from "@napi-rs/canvas";
import sharp from "sharp";

GlobalFonts.registerFromPath(path.resolve("node_modules/pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf"), "Test Sans");

export type Drawn = { text: string; x: number; y: number };

// black text on white; x and y are the left end of the baseline
export function drawText(width: number, height: number, texts: Drawn[], fontSize = 32): Buffer {
  const canvas = createCanvas(width, height);
  const context = canvas.getContext("2d");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, width, height);
  context.fillStyle = "#000";
  context.font = `${fontSize}px "Test Sans"`;
  for (const { text, x, y } of texts) context.fillText(text, x, y);
  return canvas.toBuffer("image/png");
}

// a page that is only a picture, like the output of a scanner
export async function makeScannedPdf(png: Buffer, width: number, height: number): Promise<Uint8Array<ArrayBuffer>> {
  const jpeg = await sharp(png).jpeg({ quality: 90 }).toBuffer();
  const content = `q ${width / 2} 0 0 ${height / 2} 0 0 cm /Im Do Q`;
  const parts = [
    Buffer.from("<< /Type /Catalog /Pages 2 0 R >>"),
    Buffer.from("<< /Type /Pages /Kids [3 0 R] /Count 1 >>"),
    Buffer.from(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width / 2} ${height / 2}] /Contents 4 0 R /Resources << /XObject << /Im 5 0 R >> >> >>`),
    Buffer.from(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`),
    Buffer.concat([Buffer.from(`<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`), jpeg, Buffer.from("\nendstream")]),
  ];
  let body: Buffer = Buffer.from("%PDF-1.4\n");
  const offsets: number[] = [];
  parts.forEach((part, index) => {
    offsets.push(body.length);
    body = Buffer.concat([body, Buffer.from(`${index + 1} 0 obj\n`), part, Buffer.from("\nendobj\n")]);
  });
  const xref = `xref\n0 ${parts.length + 1}\n0000000000 65535 f \n${offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${parts.length + 1} /Root 1 0 R >>\nstartxref\n${body.length}\n%%EOF\n`;
  return new Uint8Array(Buffer.concat([body, Buffer.from(xref)]));
}

const BLACK_JPEG_2000 = "AAAADGpQICANCocKAAAAFGZ0eXBqcDIgAAAAAGpwMiAAAAAtanAyaAAAABZpaGRyAAAAEAAAABAAAQcHAAAAAAAPY29scgEAAAAAABEAAACKanAyY/9P/1EAKQAAAAAAEAAAABAAAAAAAAAAAAAAABAAAAAQAAAAAAAAAAAAAQcBAf9SAAwAAAABAAAEBAAB/1wABEBA/2QAJQABQ3JlYXRlZCBieSBPcGVuSlBFRyB2ZXJzaW9uIDIuNS40/5AACgAAAAAAGAAB/5PfgDgRUFSv9Mh//9k=";

// one page that is completely covered by a black JPEG 2000 image
export function makeJpeg2000Pdf(): Uint8Array {
  const image = Buffer.from(BLACK_JPEG_2000, "base64").toString("latin1");
  const stream = (dictionary: string, body: string) => `<< ${dictionary} /Length ${body.length} >>
stream
${body}
endstream`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] /Contents 4 0 R /Resources << /XObject << /Scan 5 0 R >> >> >>",
    stream("", "100 0 0 100 0 0 cm /Scan Do"),
    stream("/Type /XObject /Subtype /Image /Width 16 /Height 16 /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /JPXDecode", image),
  ];
  const body = objects.map((object, index) => `${index + 1} 0 obj
${object}
endobj
`).join("");
  // without an index table the reader finds the objects by itself
  return new Uint8Array(Buffer.from(`%PDF-1.5
${body}trailer
<< /Size 6 /Root 1 0 R >>
%%EOF
`, "latin1"));
}
