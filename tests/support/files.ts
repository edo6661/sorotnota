import { randomBytes } from "node:crypto";
import { deflateSync } from "node:zlib";
import sharp from "sharp";

// a small valid PDF with one line of text per page
export function makePdf(pages: string[], options: { encrypt?: boolean; rotate?: 90 | 180 | 270 } = {}): Uint8Array<ArrayBuffer> {
  const objects: string[] = ["<< /Type /Catalog /Pages 2 0 R >>", ""];
  const kids: string[] = [];
  for (const text of pages) {
    const stream = `BT /F1 12 Tf 72 700 Td (${text}) Tj ET`;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Rotate ${options.rotate ?? 0} /Contents ${objects.length + 2} 0 R /Resources << /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >> >> >>`);
    kids.push(`${objects.length} 0 R`);
    objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  }
  objects[1] = `<< /Type /Pages /Kids [${kids.join(" ")}] /Count ${kids.length} >>`;
  let trailer = "";
  if (options.encrypt) {
    // random keys can never match the empty password
    objects.push(`<< /Filter /Standard /V 1 /R 2 /P -4 /O <${randomBytes(32).toString("hex")}> /U <${randomBytes(32).toString("hex")}> >>`);
    trailer = ` /Encrypt ${objects.length} 0 R /ID [<00> <00>]`;
  }
  let body = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const offset = body.length;
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")}`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R${trailer} >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(body, "latin1"));
}

// a small object stream that unpacks to `megabytes` of spaces, which grows buffers instead of the heap
export function makePaddedPdf(megabytes: number): Uint8Array<ArrayBuffer> {
  const size = megabytes * 1024 * 1024;
  const objects = Buffer.alloc(size, " ");
  const catalog = "<< /Type /Catalog /Pages 2 0 R >>";
  const index = `1 0 2 ${catalog.length + 1} `;
  objects.write(index, 0);
  objects.write(`${catalog} << /Type /Pages /Kids [] /Count 0 >>`, size - 200);
  const packed = deflateSync(objects, { level: 9 });
  const header = Buffer.from("%PDF-1.5\n");
  const stream = Buffer.concat([Buffer.from(`5 0 obj\n<< /Type /ObjStm /N 2 /First ${size - 200} /Filter /FlateDecode /Length ${packed.length} >>\nstream\n`), packed, Buffer.from("\nendstream\nendobj\n")]);
  const row = (type: number, value: number, last: number) => {
    const bytes = Buffer.alloc(6);
    bytes.writeUInt8(type, 0);
    bytes.writeUInt32BE(value, 1);
    bytes.writeUInt8(last, 5);
    return bytes;
  };
  const rows = Buffer.concat([row(0, 0, 0), row(2, 5, 0), row(2, 5, 1), row(1, header.length, 0)]);
  const xref = Buffer.concat([Buffer.from(`6 0 obj\n<< /Type /XRef /W [1 4 1] /Index [0 3 5 1] /Size 7 /Root 1 0 R /Length ${rows.length} >>\nstream\n`), rows, Buffer.from(`\nendstream\nendobj\nstartxref\n${header.length + stream.length}\n%%EOF\n`)]);
  return new Uint8Array(Buffer.concat([header, stream, xref]));
}

export async function makeImage(format: "png" | "jpeg", size = 64): Promise<Uint8Array<ArrayBuffer>> {
  const noise = randomBytes(size * size * 3);
  return new Uint8Array(await sharp(noise, { raw: { width: size, height: size, channels: 3 } }).toFormat(format).toBuffer());
}

export function formWith(bytes: Uint8Array<ArrayBuffer>, name = "document.pdf"): FormData {
  const form = new FormData();
  form.set("file", new File([bytes], name));
  return form;
}

// a few kilobytes that unpack to `megabytes` of cross-reference entries
export function makePdfBomb(megabytes: number): Uint8Array<ArrayBuffer> {
  const size = megabytes * 1024 * 1024;
  const packed = deflateSync(Buffer.alloc(size), { level: 9 });
  const count = Math.floor(size / 6);
  const header = Buffer.from("%PDF-1.5\n");
  const dictionary = `1 0 obj\n<< /Type /XRef /W [1 4 1] /Index [0 ${count}] /Size ${count} /Root 2 0 R /Filter /FlateDecode /Length ${packed.length} >>\nstream\n`;
  return new Uint8Array(Buffer.concat([header, Buffer.from(dictionary), packed, Buffer.from(`\nendstream\nendobj\nstartxref\n${header.length}\n%%EOF\n`)]));
}
