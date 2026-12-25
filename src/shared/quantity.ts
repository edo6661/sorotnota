// far longer than any real quantity; the patterns below get very slow on long text
const MAX_TEXT = 40;

// numeric(12,3) rounds silently, so extra decimals are refused here; trailing zeros carry no value
export function normalizeQuantity(text: string): string | null {
  if (text.length > MAX_TEXT) return null;
  const match = text.trim().replace(",", ".").match(/^0*(\d+)(?:\.(\d+))?$/);
  if (!match) return null;
  const decimals = (match[2] ?? "").replace(/0+$/, "");
  if (match[1]!.length > 9 || decimals.length > 3) return null;
  return decimals ? `${match[1]}.${decimals}` : match[1]!;
}
