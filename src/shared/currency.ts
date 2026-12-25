import type { Currency } from "./vocabulary";

const MARKS: Record<Currency, RegExp> = { IDR: /(?<!\p{L})(?:rp|idr)(?!\p{L})/iu, USD: /(?:(?<!\p{L})|(?<!\p{L})us)\$|(?<!\p{L})usd(?!\p{L})/iu };

export const hasCurrencyMark = (text: string, currency: Currency): boolean => MARKS[currency].test(text);
