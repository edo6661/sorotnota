export const MAX_LENGTH = { vendor: 200, documentNumber: 100, description: 500 } as const;

// PostgreSQL refuses these characters, and none of them is visible
export const cleanText = (text: string): string => text.replace(/[\p{Cc}\p{Cs}]+/gu, " ").trim();

// null when the text is blank, undefined when it is too long
export function normalizeText(text: string, maxLength: number): string | null | undefined {
  const trimmed = cleanText(text);
  if (trimmed === "") return null;
  return trimmed.length > maxLength ? undefined : trimmed;
}
