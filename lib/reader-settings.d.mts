export type ReaderFont = 'book' | 'serif' | 'sans' | 'hyperlegible' | 'dyslexic';
export type ReaderSettings = { font: ReaderFont; spacing: 1 | 2 | 3; margins: 1 | 2 | 3; justify: boolean; ruler: boolean; spread: boolean };
export declare const READER_FONTS: ReaderFont[];
export declare const DEFAULT_READER_SETTINGS: ReaderSettings;
export declare const READER_FONT_STACKS: Record<ReaderFont, string>;
export declare const READER_LINE_HEIGHTS: Record<1 | 2 | 3, number>;
export declare const READER_MARGINS: Record<1 | 2 | 3, { stage: string; page: string; text: string }>;
export declare function cleanReaderSettings(input: unknown): ReaderSettings;
export declare function readReaderSettings(value: unknown): ReaderSettings;
