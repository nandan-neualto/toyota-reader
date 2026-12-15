// What colleagues are reading, "because you read", and searches that found nothing.
// Reading records are read in bulk at most every few minutes; rows of figures never name anyone.
import { becauseYouRead, cleanSearchMiss, popularBooks } from '../lib/discovery.mjs';

export function createDiscovery({ db, now, cacheMs = 300000 }) {
  const parse = row => { let record = null; try { record = JSON.parse(row.record); } catch {} return { userId: row.user_id, bookId: row.book_id, record }; };
  let cache = null;
  /** Every active employee's reading records, parsed; shared with learning-path totals. */
  async function readingRows() {
    if (cache && Date.now() - cache.at < cacheMs) return cache.rows;
    const rows = (await db.query('SELECT r.user_id,r.book_id,r.record FROM library_reading r JOIN library_users u ON u.id=r.user_id WHERE u.active=1')).map(parse);
    cache = { at: Date.now(), rows };
    return rows;
  }
  const forget = () => { cache = null; };

  /** Popular books this month and "because you read", for one employee. Their own records are always current. */
  async function discover(userId, today) {
    const own = (await db.query('SELECT user_id,book_id,record FROM library_reading WHERE user_id=$1', [userId])).map(parse);
    const rows = (await readingRows()).filter(row => row.userId !== userId).concat(own);
    return { popular: popularBooks(rows, today), because: becauseYouRead(rows, userId) };
  }

  // Searches each employee reported this hour, so one person can't flood the list.
  const reported = new Map();
  async function searchMiss(userId, query) {
    const text = cleanSearchMiss(query);
    if (!text) return;
    const hour = now().slice(0, 13), tally = reported.get(userId), count = tally?.hour === hour ? tally.count : 0;
    if (count >= 30) return;
    reported.set(userId, { hour, count: count + 1 });
    if (reported.size > 5000) reported.clear();
    await db.query('INSERT INTO library_search_misses(query,count,last_at) VALUES($1,1,$2) ON CONFLICT(query) DO UPDATE SET count=library_search_misses.count+1,last_at=excluded.last_at', [text, now()]);
  }
  /** The 50 most frequent searches that found nothing in the last 90 days. */
  async function searchMisses(days = 90) {
    const since = new Date(Date.parse(now()) - days * 86400000).toISOString();
    return (await db.query('SELECT query,count,last_at FROM library_search_misses WHERE last_at>=$1 ORDER BY count DESC,last_at DESC LIMIT 50', [since]))
      .map(row => ({ query: row.query, count: Number(row.count), lastAt: row.last_at }));
  }
  const dismissMiss = query => db.query('DELETE FROM library_search_misses WHERE query=$1', [String(query ?? '')]);

  return { readingRows, forget, discover, searchMiss, searchMisses, dismissMiss };
}
