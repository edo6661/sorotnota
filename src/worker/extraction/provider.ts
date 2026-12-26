import type { PagePicture, WordPage } from "../words/types";

export type ProviderAnswer = { data: unknown; inputTokens: number; outputTokens: number };

export interface ExtractionProvider {
  readonly model: string;
  // resolves with unchecked data; the caller validates it
  extract(pages: WordPage[], pictures: PagePicture[], signal: AbortSignal): Promise<ProviderAnswer>;
}
