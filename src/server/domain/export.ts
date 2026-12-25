import type { HeaderValues } from "@/shared/validation";
import type { LineItem } from "@/shared/documents";
import { toPlainDecimal } from "@/shared/money";
import type { DocumentType } from "@/shared/vocabulary";

export type ExportDocument = { id: string; originalFilename: string; documentType: DocumentType | null; fields: HeaderValues; lineItems: LineItem[] };

const COLUMNS = [
  "document_id", "file_name", "document_type", "vendor", "document_number", "issue_date", "due_date", "currency", "subtotal", "discount", "tax", "tax_included", "service_charge", "total",
  "line_number", "description", "quantity", "unit_price", "line_total",
];

const money = (value: number | null) => (value === null ? null : toPlainDecimal(value));

// a spreadsheet would run text such as "=1+1" as a formula; numbers never pass through here, so "-5.00" stays a number
export function textCell(value: string | null): string {
  if (value === null) return "";
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}
const plainCell = (value: string | number | null) => (value === null ? "" : String(value));

export function toCsv(documents: ExportDocument[]): string {
  const rows = [COLUMNS.join(",")];
  for (const { id, originalFilename, documentType, fields, lineItems } of documents) {
    const header = [
      id, textCell(originalFilename), plainCell(documentType), textCell(fields.vendor), textCell(fields.documentNumber), plainCell(fields.issueDate), plainCell(fields.dueDate), plainCell(fields.currency),
      ...[fields.subtotal, fields.discount, fields.tax].map((value) => plainCell(money(value))), String(fields.taxIncluded), ...[fields.serviceCharge, fields.total].map((value) => plainCell(money(value))),
    ];
    const lines = lineItems.map((line, index) => [String(index + 1), textCell(line.description), plainCell(line.quantity), plainCell(money(line.unitPrice)), plainCell(money(line.lineTotal))]);
    for (const line of lines.length > 0 ? lines : [["", "", "", "", ""]]) rows.push([...header, ...line].join(","));
  }
  // the mark tells spreadsheets that the file is UTF-8
  return `\ufeff${rows.join("\r\n")}\r\n`;
}

// decimals are strings, so no reader turns them into floating point numbers by accident
export function toJson(documents: ExportDocument[]): string {
  const result = documents.map(({ id, originalFilename, documentType, fields, lineItems }) => ({
    documentId: id,
    fileName: originalFilename,
    documentType,
    vendor: fields.vendor,
    documentNumber: fields.documentNumber,
    issueDate: fields.issueDate,
    dueDate: fields.dueDate,
    currency: fields.currency,
    subtotal: money(fields.subtotal),
    discount: money(fields.discount),
    tax: money(fields.tax),
    taxIncluded: fields.taxIncluded,
    serviceCharge: money(fields.serviceCharge),
    total: money(fields.total),
    lineItems: lineItems.map((line) => ({ description: line.description, quantity: line.quantity, unitPrice: money(line.unitPrice), lineTotal: money(line.lineTotal) })),
  }));
  return `${JSON.stringify({ documents: result }, null, 2)}\n`;
}
