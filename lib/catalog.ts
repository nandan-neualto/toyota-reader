import type {LendingSummary} from "./lending.mjs";
import type {RatingSummary} from "./feedback.mjs";
import {msg} from "./i18n.mjs";
/** "print" books are catalogue entries for printed copies: they are lent from a desk and have no file. */
export type BookEntry = {
  id: string; title: string; subtitle?: string; author: string; format: "pdf" | "epub" | "print";
  url?: string; file?: File; cover?: string; pages?: number; language: string;
  category?: string; description?: string; active?: boolean; bytes?: number; addedAt?: string; personal?: boolean; builtIn?: boolean; lending?: LendingSummary; licence?: string; rating?: RatingSummary; series?: string; seriesIndex?: number; tags?: string[];
};
/** A book the reader can open: printed books never reach it. */
export type ReadableBook = BookEntry & { format: "pdf" | "epub" };
export type TocEntry = { title: string; target: string | number; depth: number };
/** One search result: a PDF page (with its match count) or an EPUB location. */
export type SearchHit = { key: string; target: string | number; label: string; count: number; before: string; match: string; after: string };
/** Streams results as the book is searched; resolves when finished or aborted. */
export type SearchRunner = (query: string, signal: AbortSignal, onProgress: (hits: SearchHit[], searched: number, total: number, matches: number) => void) => Promise<void>;

/** Collection names, marked for translation: they are stored in English, and screens show them through t(). */
export const COLLECTION_NAMES=[msg("Adventure & mystery"),msg("Art, music & architecture"),msg("Biographies & memoirs"),msg("Business & economics"),msg("Character & habits"),msg("Children & young readers"),msg("Classic novels"),msg("Engineering & technology"),msg("Essays & speeches"),msg("General reading"),msg("History & politics"),msg("Humour"),msg("Indian classics"),msg("Inventors & engineers"),msg("Japanese culture"),msg("Japanese-language books"),msg("Leadership & strategy"),msg("Looms & weaving"),msg("Machines & engines"),msg("Manufacturing & management"),msg("Myths & folklore"),msg("Philosophy"),msg("Practical skills & hobbies"),msg("Science & mathematics"),msg("Science fiction & fantasy"),msg("Short stories & poetry"),msg("Travel writing"),msg("Writing & communication"),msg("General"),msg("Continuous improvement"),msg("Other")];
