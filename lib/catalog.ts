import type {LendingSummary} from "./lending.mjs";
/** "print" books are catalogue entries for printed copies: they are lent from a desk and have no file. */
export type BookEntry = {
  id: string; title: string; subtitle?: string; author: string; format: "pdf" | "epub" | "print";
  url?: string; file?: File; cover?: string; pages?: number; language: string;
  category?: string; description?: string; active?: boolean; bytes?: number; addedAt?: string; personal?: boolean; builtIn?: boolean; lending?: LendingSummary; licence?: string;
};
export const featuredBook: BookEntry = {
  id: "toyota-way-continuous-improvement",
  title: "The Toyota Way to Continuous Improvement",
  subtitle: "Linking Strategy and Operational Excellence to Achieve Superior Performance",
  author: "Jeffrey K. Liker & James K. Franz", format: "pdf",
  // Licensed, so it is sent only to signed-in employees.
  url: "/api/books/toyota-way-continuous-improvement/file",
  cover: "/books/toyota-way-cover.jpg", pages: 481, language: "en",
  addedAt: "2026-09-28T00:00:00.000Z", category: "Continuous improvement", description: "Linking Strategy and Operational Excellence to Achieve Superior Performance",
};
/** A book the reader can open: printed books never reach it. */
export type ReadableBook = BookEntry & { format: "pdf" | "epub" };
export type TocEntry = { title: string; target: string | number; depth: number };
/** One search result: a PDF page (with its match count) or an EPUB location. */
export type SearchHit = { key: string; target: string | number; label: string; count: number; before: string; match: string; after: string };
/** Streams results as the book is searched; resolves when finished or aborted. */
export type SearchRunner = (query: string, signal: AbortSignal, onProgress: (hits: SearchHit[], searched: number, total: number, matches: number) => void) => Promise<void>;
