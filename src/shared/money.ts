import type { Currency } from "./vocabulary";

// 1/100 units for both currencies; 100 billion units keeps every possible sum a safe integer
export const MAX_AMOUNT_MINOR = 10_000_000_000_000;

function group(digits: string, separator: string): string {
  return digits.replace(/\B(?=(\d{3})+$)/g, separator);
}

// "Rp 1.500.000" (cents only when non-zero) and "$1,500.00", in both languages
export function formatMoney(minor: number, currency: Currency | null): string {
  const sign = minor < 0 ? "-" : "";
  const absolute = Math.abs(minor);
  const units = String(Math.trunc(absolute / 100));
  const cents = String(absolute % 100).padStart(2, "0");
  if (currency === "IDR") return `${sign}Rp ${group(units, ".")}${cents === "00" ? "" : `,${cents}`}`;
  return `${sign}${currency === "USD" ? "$" : ""}${group(units, ",")}.${cents}`;
}

// far longer than any printed amount; the patterns below get very slow on long text
const MAX_TEXT = 100;
const GROUPED = /^(?:0|[1-9]\d{0,2}(?:([.,])\d{3})?(?:\1\d{3})*)$/;

function parseUnsigned(text: string): number | null {
  const separators = text.match(/[.,]/g) ?? [];
  let whole = text;
  let cents = "";
  const last = Math.max(text.lastIndexOf("."), text.lastIndexOf(","));
  const fraction = text.slice(last + 1);
  const mixed = new Set(separators).size === 2;
  // with one separator, exactly three digits after it are a thousands group; money never has three decimals
  if (last >= 0 && (mixed || (separators.length === 1 && fraction.length !== 3))) {
    if (!/^\d{1,2}$/.test(fraction)) return null;
    whole = text.slice(0, last);
    cents = fraction;
    if (whole.includes(text.charAt(last))) return null;
  }
  const plain = /^\d+$/.test(whole);
  if (!plain && !GROUPED.test(whole)) return null;
  const minor = Number(whole.replace(/[.,]/g, "")) * 100 + Number(cents.padEnd(2, "0"));
  return Number.isSafeInteger(minor) && minor <= MAX_AMOUNT_MINOR ? minor : null;
}

// reads "Rp 1.500.000,00", "1,500.00", "(25.00)", and "-5.000" as integer minor units; null when it is not one amount
export function parseMoney(text: string): number | null {
  if (text.length > MAX_TEXT) return null;
  let body = text.trim().replace(/^[-−]\s*(?=rp|idr|usd|\$)/i, "−").replace(/(?:rp\.?|idr|usd|us\$|\$)/gi, "").replace(/\s+/g, "");
  // Indonesian receipts print whole amounts as "1.500,-"; that dash is not a minus sign
  body = body.replace(/(?<=\d)[,.][-−–]+$/, "");
  let negative = false;
  const wrapped = body.match(/^\((.+)\)$/)?.[1];
  if (wrapped) {
    negative = true;
    body = wrapped;
  } else if (/^[-−]/.test(body) || /[-−]$/.test(body)) {
    negative = true;
    body = body.replace(/^[-−]|[-−]$/, "");
  }
  if (!/^\d[\d.,]*$/.test(body)) return null;
  const minor = parseUnsigned(body);
  if (minor === null) return null;
  return negative && minor !== 0 ? -minor : minor;
}

// plain decimal for editing and export, e.g. "1500000.00"
export function toPlainDecimal(minor: number): string {
  const absolute = Math.abs(minor);
  return `${minor < 0 ? "-" : ""}${Math.trunc(absolute / 100)}.${String(absolute % 100).padStart(2, "0")}`;
}
