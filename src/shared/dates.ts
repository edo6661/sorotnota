const MONTHS: Record<string, number> = { jan: 1, feb: 2, peb: 2, mar: 3, apr: 4, may: 5, mei: 5, jun: 6, jul: 7, aug: 8, agu: 8, ags: 8, sep: 9, oct: 10, okt: 10, nov: 11, nop: 11, dec: 12, des: 12 };
const MONTH_NAME = Object.keys(MONTHS).join("|");

export function isoDate(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (year < 1990 || year > 2100 || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return [year, String(month).padStart(2, "0"), String(day).padStart(2, "0")].join("-");
}

export function isIsoDate(text: string): boolean {
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match !== null && isoDate(Number(match[1]), Number(match[2]), Number(match[3])) === text;
}

const fullYear = (text: string) => (text.length === 2 ? 2000 + Number(text) : Number(text));

// far longer than any printed date; the patterns below get slow on long text
const MAX_TEXT = 200;

// every calendar date the printed text can mean; two results mean that day and month could be swapped
export function parseDates(printed: string): string[] {
  if (printed.length > MAX_TEXT) return [];
  const text = printed.toLowerCase();
  const found = (...dates: (string | null)[]) => [...new Set(dates.filter((date) => date !== null))];

  const iso = text.match(/\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
  if (iso) return found(isoDate(Number(iso[1]), Number(iso[2]), Number(iso[3])));

  const numeric = text.match(/(?<!\d)(\d{1,2})\s?[-/.]\s?(\d{1,2})\s?[-/.]\s?(\d{4}|\d{2})(?!\d)/);
  if (numeric) {
    const [first, second, year] = [Number(numeric[1]), Number(numeric[2]), fullYear(numeric[3]!)];
    return found(isoDate(year, second, first), isoDate(year, first, second));
  }

  const dayFirst = text.match(new RegExp(`(?<!\\d)(\\d{1,2})(?:st|nd|rd|th)?[\\s\\-/.,]*(${MONTH_NAME})[a-z]*[\\s\\-/.,']*(\\d{4}|\\d{2})(?!\\d)`));
  if (dayFirst) return found(isoDate(fullYear(dayFirst[3]!), MONTHS[dayFirst[2]!]!, Number(dayFirst[1])));

  const monthFirst = text.match(new RegExp(`\\b(${MONTH_NAME})[a-z]*[\\s\\-/.,]*(\\d{1,2})(?:st|nd|rd|th)?[\\s\\-/.,']+(\\d{4}|\\d{2})(?!\\d)`));
  if (monthFirst) return found(isoDate(fullYear(monthFirst[3]!), MONTHS[monthFirst[1]!]!, Number(monthFirst[2])));
  return [];
}
