import type { OwnReview } from './reading-stats.mjs';
export type BadgeIcon = 'book' | 'books' | 'library' | 'flame' | 'compass' | 'star' | 'target' | 'route' | 'moon' | 'sun';
export type Badge = { id: string; name: string; description: string; icon: BadgeIcon };
export type EarnedBadge = { id: string; earnedAt: string };
export declare const BADGES: Badge[];
export declare function earnedBadges(input: { records?: Record<string, { activity?: Record<string, number>; completed?: boolean; completedAt?: string; [key: string]: unknown }>; bookOf?: (id: string) => { category?: string } | undefined; reviews?: OwnReview[]; goal?: { year: number; books: number | null } | null; paths?: { bookIds: string[] }[]; hour?: (iso: string) => number }): EarnedBadge[];
