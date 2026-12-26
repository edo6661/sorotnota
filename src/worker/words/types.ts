import type { Word } from "@/shared/extraction";
import type { WordSource } from "@/shared/vocabulary";

export type Box = { x0: number; y0: number; x1: number; y1: number };
// box in the units of the displayed page, origin top left
export type RawWord = { text: string; box: Box };
export type RawPage = { width: number; height: number; words: RawWord[] };

export type WordPage = { pageNumber: number; width: number; height: number; words: Word[] };
// a page that needed OCR, so the model can check the words against what is printed
export type PagePicture = { pageNumber: number; jpeg: Buffer };
export type ReadWords = { pages: WordPage[]; wordSource: WordSource; pictures: PagePicture[] };

export const MAX_WORDS = 6_000;
// a few endless words cost as much as many short ones
export const MAX_CHARACTERS = 60_000;
