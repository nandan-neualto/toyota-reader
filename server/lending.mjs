// Lending: books with a fixed number of copies, loans with due dates, and a first-come waiting list.
// Digital copies are sent only to current borrowers and return themselves on the due date.
// Printed copies are set aside for collection, then checked out and in at the library desk.
import { randomUUID } from 'node:crypto';
import { DEFAULT_LENDING_RULES, LENDING_LIMITS, addDaysTo, cleanLendingPolicy, cleanLendingRules } from '../lib/lending.mjs';

export function createLending({ db, now, fail, audit, settleEvery = 30000, onReady = null }) {
  const lock = db.kind === 'postgres' ? ' FOR UPDATE' : '';
  const count = async (q, sql, values) => Number((await q(sql, values))[0].total);
  const policyOf = async (q, bookId) => (await q('SELECT * FROM library_lending WHERE book_id=$1', [bookId]))[0];
  const clean = (input, kind) => { try { return cleanLendingPolicy(input, kind); } catch (error) { fail(400, error.message); } };
  const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

  // Lending rules are kept with the home-page content; this server is their only writer, so they are cached.
  let cachedRules = null;
  async function rules() {
    if (cachedRules) return cachedRules;
    const [row] = await db.query("SELECT value FROM library_content WHERE key='lending-rules'");
    let stored = {};
    try { stored = row ? JSON.parse(row.value) : {}; } catch {}
    try { cachedRules = cleanLendingRules({ ...DEFAULT_LENDING_RULES, ...stored }); } catch { cachedRules = { ...DEFAULT_LENDING_RULES }; }
    return cachedRules;
  }
  async function setRules(admin, input) {
    let next;
    try { next = cleanLendingRules(input); } catch (error) { fail(400, error.message); }
    await db.query(`INSERT INTO library_content(key,value,version,updated_at,updated_by) VALUES('lending-rules',$1,1,$2,$3)
      ON CONFLICT(key) DO UPDATE SET value=excluded.value,version=library_content.version+1,updated_at=excluded.updated_at,updated_by=excluded.updated_by`, [JSON.stringify(next), now(), admin.id]);
    cachedRules = next;
    await audit(admin, 'lending.rules', 'Lending rules', `${plural(next.loans, 'loan')} and ${plural(next.holds, 'waiting list')} per employee · ${plural(next.renewals, 'renewal')} · ${plural(next.pickupDays, 'day')} to collect`);
    return next;
  }

  /** Applies due dates and gives free copies to the people waiting longest, for one book. Runs inside a transaction. */
  async function settleBook(q, bookId, at = now()) {
    const [policy] = await q(`SELECT * FROM library_lending WHERE book_id=$1${lock}`, [bookId]);
    if (!policy) return;
    if (policy.kind === 'digital') await q("UPDATE library_loans SET status='returned',ended_at=due_at WHERE book_id=$1 AND status='active' AND due_at<=$2", [bookId, at]);
    await q("UPDATE library_loans SET status='expired',ended_at=$2 WHERE book_id=$1 AND status='ready' AND due_at<=$2", [bookId, at]);
    const free = Number(policy.copies) - await count(q, "SELECT COUNT(*) AS total FROM library_loans WHERE book_id=$1 AND status IN ('active','ready')", [bookId]);
    if (free <= 0) return;
    const next = await q("SELECT id FROM library_loans WHERE book_id=$1 AND status='waiting' ORDER BY created_at,id LIMIT $2", [bookId, free]);
    for (const { id } of next) {
      if (policy.kind === 'digital') await q("UPDATE library_loans SET status='active',started_at=$2,due_at=$3,notified=0 WHERE id=$1", [id, at, addDaysTo(at, Number(policy.loan_days))]);
      else await q("UPDATE library_loans SET status='ready',due_at=$2,notified=0 WHERE id=$1", [id, addDaysTo(at, (await rules()).pickupDays)]);
      if (onReady) await onReady(q, id, policy.kind);
    }
  }
  let lastSettled = 0;
  /** Settles every lendable book; reads call it at most every 30 seconds, and the server's timer every minute. */
  async function settleAll(force = false) {
    if (!force && Date.now() - lastSettled < settleEvery) return;
    lastSettled = Date.now();
    for (const { book_id } of await db.query('SELECT book_id FROM library_lending')) await db.transaction(q => settleBook(q, book_id));
  }

  /** Availability of every lendable book, keyed by book id, for the catalogue. */
  async function summaries() {
    await settleAll();
    const { pickupDays } = await rules();
    const policies = await db.query('SELECT * FROM library_lending');
    if (!policies.length) return new Map();
    const counts = new Map();
    for (const row of await db.query("SELECT book_id,status,COUNT(*) AS total FROM library_loans WHERE status IN ('active','ready','waiting') GROUP BY book_id,status")) {
      counts.set(row.book_id, { ...counts.get(row.book_id), [row.status]: Number(row.total) });
    }
    return new Map(policies.map(policy => {
      const open = counts.get(policy.book_id) || {};
      return [policy.book_id, { kind: policy.kind, copies: Number(policy.copies), available: Math.max(0, Number(policy.copies) - (open.active || 0) - (open.ready || 0)), waiting: open.waiting || 0, loanDays: Number(policy.loan_days), ...(policy.location ? { location: policy.location } : {}), ...(policy.kind === 'print' ? { pickupDays } : {}) }];
    }));
  }

  const loanColumns = "l.*,(SELECT COUNT(*) FROM library_loans w WHERE w.book_id=l.book_id AND w.status='waiting' AND (w.created_at<l.created_at OR (w.created_at=l.created_at AND w.id<l.id))) AS ahead,(SELECT COUNT(*) FROM library_loans w WHERE w.book_id=l.book_id AND w.status='waiting') AS queue";
  const publicLoan = (row, limits) => ({
    id: row.id, bookId: row.book_id, status: row.status, createdAt: row.created_at,
    ...(row.started_at ? { startedAt: row.started_at } : {}), ...(row.due_at ? { dueAt: row.due_at } : {}),
    renewals: Number(row.renewals), ...(row.status === 'waiting' ? { position: Number(row.ahead) + 1 } : {}),
    canRenew: row.status === 'active' && Number(row.renewals) < limits.renewals && Number(row.queue) === 0, notified: !!Number(row.notified),
  });
  async function myLoans(userId) {
    await settleAll();
    const limits = await rules();
    return (await db.query(`SELECT ${loanColumns} FROM library_loans l WHERE l.user_id=$1 AND l.status IN ('waiting','ready','active') ORDER BY l.created_at,l.id`, [userId])).map(row => publicLoan(row, limits));
  }

  /** The employee's past loans and requests, newest first: a borrowing history like a library account's. */
  async function history(userId) {
    const rows = await db.query(`SELECT l.id,l.book_id,l.status,l.created_at,l.started_at,l.ended_at,l.renewals,b.title,b.author,b.active FROM library_loans l JOIN library_books b ON b.id=l.book_id
      WHERE l.user_id=$1 AND l.status IN ('returned','expired','cancelled') ORDER BY COALESCE(l.ended_at,l.created_at) DESC LIMIT 100`, [userId]);
    return rows.map(row => ({ id: row.id, bookId: row.book_id, title: row.title, author: row.author, available: !!Number(row.active), status: row.status, createdAt: row.created_at, ...(row.started_at ? { startedAt: row.started_at } : {}), ...(row.ended_at ? { endedAt: row.ended_at } : {}), renewals: Number(row.renewals) }));
  }

  /** Borrows a free copy, or joins the waiting list when every copy is out. Printed copies are set aside for collection. */
  async function borrow(user, bookId) {
    const limits = await rules();
    await db.transaction(async q => {
      const [book] = await q('SELECT id,active FROM library_books WHERE id=$1', [bookId]);
      if (!book || !Number(book.active)) fail(404, 'Book unavailable.');
      await settleBook(q, bookId);
      const policy = await policyOf(q, bookId);
      if (!policy) fail(400, 'This book is free to read. Open it from the library.');
      if (await count(q, "SELECT COUNT(*) AS total FROM library_loans WHERE book_id=$1 AND user_id=$2 AND status IN ('waiting','ready','active')", [bookId, user.id])) fail(409, 'You already have this book on loan or on your waiting list.');
      const used = await count(q, "SELECT COUNT(*) AS total FROM library_loans WHERE book_id=$1 AND status IN ('active','ready')", [bookId]);
      const queue = await count(q, "SELECT COUNT(*) AS total FROM library_loans WHERE book_id=$1 AND status='waiting'", [bookId]);
      const at = now();
      if (used < Number(policy.copies) && queue === 0) {
        if (await count(q, "SELECT COUNT(*) AS total FROM library_loans WHERE user_id=$1 AND status IN ('ready','active')", [user.id]) >= limits.loans) fail(409, `You can have ${plural(limits.loans, 'book')} on loan at a time. Return one first.`);
        const digital = policy.kind === 'digital';
        await q('INSERT INTO library_loans(id,book_id,user_id,status,created_at,started_at,due_at,renewals,notified) VALUES($1,$2,$3,$4,$5,$6,$7,0,1)',
          [randomUUID(), bookId, user.id, digital ? 'active' : 'ready', at, digital ? at : null, digital ? addDaysTo(at, Number(policy.loan_days)) : addDaysTo(at, limits.pickupDays)]);
      } else {
        if (await count(q, "SELECT COUNT(*) AS total FROM library_loans WHERE user_id=$1 AND status='waiting'", [user.id]) >= limits.holds) fail(409, `You can be on ${plural(limits.holds, 'waiting list')} at a time.`);
        await q("INSERT INTO library_loans(id,book_id,user_id,status,created_at,renewals,notified) VALUES($1,$2,$3,'waiting',$4,0,1)", [randomUUID(), bookId, user.id, at]);
      }
    });
  }

  async function ownLoan(q, user, loanId) {
    const [loan] = await q('SELECT * FROM library_loans WHERE id=$1 AND user_id=$2', [loanId, user.id]);
    if (!loan) fail(404, 'Loan not found.');
    return loan;
  }
  async function returnLoan(user, loanId) {
    await db.transaction(async q => {
      const loan = await ownLoan(q, user, loanId), policy = await policyOf(q, loan.book_id);
      if (loan.status !== 'active') fail(409, 'This book is not on loan to you.');
      if (policy?.kind === 'print') fail(409, 'Return printed books to the library desk.');
      await q("UPDATE library_loans SET status='returned',ended_at=$2 WHERE id=$1", [loanId, now()]);
      await settleBook(q, loan.book_id);
    });
  }
  async function renew(user, loanId) {
    const limits = await rules();
    await db.transaction(async q => {
      const loan = await ownLoan(q, user, loanId);
      await settleBook(q, loan.book_id);
      const [current] = await q('SELECT * FROM library_loans WHERE id=$1', [loanId]), policy = await policyOf(q, loan.book_id);
      if (current.status !== 'active' || !policy) fail(409, 'This book is no longer on loan to you.');
      if (Number(current.renewals) >= limits.renewals) fail(409, limits.renewals ? `A loan can be renewed ${plural(limits.renewals, 'time')}.` : 'Loans cannot be renewed.');
      if (await count(q, "SELECT COUNT(*) AS total FROM library_loans WHERE book_id=$1 AND status='waiting'", [loan.book_id])) fail(409, 'Someone is waiting for this book, so it cannot be renewed.');
      await q('UPDATE library_loans SET due_at=$2,renewals=renewals+1 WHERE id=$1', [loanId, addDaysTo(now(), Number(policy.loan_days))]);
    });
  }
  async function cancel(user, loanId) {
    await db.transaction(async q => {
      const loan = await ownLoan(q, user, loanId);
      if (!['waiting', 'ready'].includes(loan.status)) fail(409, 'Only a waiting place or a copy set aside can be cancelled.');
      await q("UPDATE library_loans SET status='cancelled',ended_at=$2 WHERE id=$1", [loanId, now()]);
      await settleBook(q, loan.book_id);
    });
  }
  async function seen(user, loanId) {
    await db.transaction(async q => { await ownLoan(q, user, loanId); await q('UPDATE library_loans SET notified=1 WHERE id=$1', [loanId]); });
  }

  /** Digital lendable books are sent only to administrators and current borrowers. */
  async function canRead(user, bookId) {
    const policy = await policyOf(db.query, bookId);
    if (!policy || user.role === 'admin') return true;
    return db.transaction(async q => {
      await settleBook(q, bookId);
      return !!await count(q, "SELECT COUNT(*) AS total FROM library_loans WHERE book_id=$1 AND user_id=$2 AND status='active'", [bookId, user.id]);
    });
  }

  // Administration
  async function overview() {
    await settleAll(true);
    const at = now();
    const titles = await db.query(`SELECT p.*,b.title,b.author,b.format,b.active,
      (SELECT COUNT(*) FROM library_loans l WHERE l.book_id=p.book_id AND l.status='active') AS on_loan,
      (SELECT COUNT(*) FROM library_loans l WHERE l.book_id=p.book_id AND l.status='ready') AS ready,
      (SELECT COUNT(*) FROM library_loans l WHERE l.book_id=p.book_id AND l.status='waiting') AS waiting,
      (SELECT COUNT(*) FROM library_loans l WHERE l.book_id=p.book_id AND l.status='active' AND l.due_at<$1) AS overdue
      FROM library_lending p JOIN library_books b ON b.id=p.book_id ORDER BY b.title`, [at]);
    const loans = await db.query(`SELECT l.id,l.book_id,l.status,l.created_at,l.started_at,l.due_at,l.renewals,b.title,p.kind,u.name,u.employee_id
      FROM library_loans l JOIN library_books b ON b.id=l.book_id JOIN library_lending p ON p.book_id=l.book_id JOIN library_users u ON u.id=l.user_id
      WHERE l.status IN ('waiting','ready','active') ORDER BY CASE l.status WHEN 'ready' THEN 0 WHEN 'active' THEN 1 ELSE 2 END,l.due_at,l.created_at LIMIT 1000`);
    return {
      titles: titles.map(row => ({ bookId: row.book_id, title: row.title, author: row.author, format: row.format, active: !!Number(row.active), kind: row.kind, copies: Number(row.copies), loanDays: Number(row.loan_days), location: row.location, licence: row.licence, onLoan: Number(row.on_loan), ready: Number(row.ready), waiting: Number(row.waiting), overdue: Number(row.overdue) })),
      loans: loans.map(row => ({ id: row.id, bookId: row.book_id, title: row.title, kind: row.kind, status: row.status, createdAt: row.created_at, startedAt: row.started_at || undefined, dueAt: row.due_at || undefined, renewals: Number(row.renewals), employee: `${row.name} (${row.employee_id})`, overdue: row.status === 'active' && !!row.due_at && row.due_at < at })),
      limits: { ...LENDING_LIMITS, ...await rules() },
    };
  }
  async function setPolicy(admin, bookId, input) {
    const [book] = await db.query('SELECT id,title,format,source_url FROM library_books WHERE id=$1', [bookId]);
    if (!book) fail(404, 'Book unavailable.');
    if (book.source_url?.startsWith('/books/library/')) fail(400, 'Built-in public-domain books are free for everyone to read, so they cannot be lent.');
    const policy = clean(input, book.format === 'print' ? 'print' : 'digital');
    await db.transaction(async q => {
      await q(`INSERT INTO library_lending(book_id,kind,copies,loan_days,location,licence,updated_at) VALUES($1,$2,$3,$4,$5,$6,$7)
        ON CONFLICT(book_id) DO UPDATE SET copies=excluded.copies,loan_days=excluded.loan_days,location=excluded.location,licence=excluded.licence,updated_at=excluded.updated_at`,
        [bookId, policy.kind, policy.copies, policy.loanDays, policy.location, policy.licence, now()]);
      await settleBook(q, bookId);
    });
    await audit(admin, 'lending.policy', book.title, `${policy.copies} ${policy.kind === 'print' ? 'printed' : 'digital'} ${policy.copies === 1 ? 'copy' : 'copies'} · ${policy.loanDays}-day loans`);
  }
  async function stopLending(admin, bookId) {
    const [book] = await db.query('SELECT title,format FROM library_books WHERE id=$1', [bookId]);
    if (!book) fail(404, 'Book unavailable.');
    if (book.format === 'print') fail(400, 'Printed books are always lent. Archive the book to remove it.');
    await db.transaction(async q => {
      const at = now();
      await q("UPDATE library_loans SET status='returned',ended_at=$2 WHERE book_id=$1 AND status='active'", [bookId, at]);
      await q("UPDATE library_loans SET status='cancelled',ended_at=$2 WHERE book_id=$1 AND status IN ('waiting','ready')", [bookId, at]);
      await q('DELETE FROM library_lending WHERE book_id=$1', [bookId]);
    });
    await audit(admin, 'lending.stop', book.title, 'Free to read for every employee');
  }
  /** Adds a catalogue entry for printed copies, which has no file to read. */
  async function addPrintBook(admin, details, input) {
    const policy = clean(input, 'print'), id = randomUUID();
    await db.transaction(async q => {
      await q("INSERT INTO library_books(id,title,author,category,description,language,format,active,digest,byte_size,data,created_at) VALUES($1,$2,$3,$4,$5,$6,'print',1,$7,0,NULL,$8)",
        [id, details.title, details.author, details.category, details.description, details.language, 'print-' + id, now()]);
      await q('INSERT INTO library_lending(book_id,kind,copies,loan_days,location,licence,updated_at) VALUES($1,$2,$3,$4,$5,$6,$7)', [id, 'print', policy.copies, policy.loanDays, policy.location, policy.licence, now()]);
    });
    await audit(admin, 'lending.print', details.title, `${policy.copies} printed ${policy.copies === 1 ? 'copy' : 'copies'} at ${policy.location}`);
    return id;
  }
  async function checkout(admin, loanId) {
    const loan = await db.transaction(async q => {
      const [row] = await q(`SELECT l.*,p.loan_days,b.title,u.name,u.employee_id FROM library_loans l JOIN library_lending p ON p.book_id=l.book_id JOIN library_books b ON b.id=l.book_id JOIN library_users u ON u.id=l.user_id WHERE l.id=$1${lock}`, [loanId]);
      if (!row || row.status !== 'ready') fail(409, 'This copy is not waiting to be collected.');
      const at = now();
      await q("UPDATE library_loans SET status='active',started_at=$2,due_at=$3,notified=1 WHERE id=$1", [loanId, at, addDaysTo(at, Number(row.loan_days))]);
      return row;
    });
    await audit(admin, 'loan.checkout', loan.title, `${loan.name} (${loan.employee_id})`);
  }
  async function checkin(admin, loanId) {
    const loan = await db.transaction(async q => {
      const [row] = await q(`SELECT l.*,b.title,u.name,u.employee_id FROM library_loans l JOIN library_books b ON b.id=l.book_id JOIN library_users u ON u.id=l.user_id WHERE l.id=$1${lock}`, [loanId]);
      if (!row || row.status !== 'active') fail(409, 'This book is not on loan.');
      await q("UPDATE library_loans SET status='returned',ended_at=$2 WHERE id=$1", [loanId, now()]);
      await settleBook(q, row.book_id);
      return row;
    });
    await audit(admin, 'loan.checkin', loan.title, `${loan.name} (${loan.employee_id})`);
  }
  /** Lends a copy at the desk: completes a collection, or lends a free copy straight away. */
  async function deskLend(admin, bookId, employeeId) {
    const [person] = await db.query('SELECT * FROM library_users WHERE employee_id=$1 AND active=1', [employeeId]);
    if (!person) fail(404, 'No active employee has that ID.');
    const [ready] = await db.query("SELECT id FROM library_loans WHERE book_id=$1 AND user_id=$2 AND status='ready'", [bookId, person.id]);
    if (ready) return checkout(admin, ready.id);
    await borrow(person, bookId);
    const [loan] = await db.query("SELECT id,status FROM library_loans WHERE book_id=$1 AND user_id=$2 AND status IN ('waiting','ready','active')", [bookId, person.id]);
    if (loan.status === 'waiting') {
      await db.query("UPDATE library_loans SET status='cancelled',ended_at=$2 WHERE id=$1", [loan.id, now()]);
      fail(409, 'Every copy is on loan or set aside for someone waiting.');
    }
    if (loan.status === 'ready') return checkout(admin, loan.id);
    const [book] = await db.query('SELECT title FROM library_books WHERE id=$1', [bookId]);
    await audit(admin, 'loan.checkout', book.title, `${person.name} (${person.employee_id})`);
  }

  return { rules, setRules, settleAll, summaries, myLoans, history, borrow, returnLoan, renew, cancel, seen, canRead, overview, setPolicy, stopLending, addPrintBook, checkout, checkin, deskLend };
}
