// Lending rules shared by the server and the reader. A lendable book has a fixed number of copies:
// licensed digital copies the server only sends to current borrowers, or printed copies collected from a desk.

// Administrators can change these rules; the defaults apply until they do.
export const DEFAULT_LENDING_RULES = { loans: 5, holds: 5, renewals: 2, pickupDays: 3 };
export const LENDING_RULE_RANGES = { loans: [1, 50], holds: [1, 50], renewals: [0, 10], pickupDays: [1, 14] };
export const LENDING_LIMITS = { ...DEFAULT_LENDING_RULES, maxCopies: 500, maxLoanDays: 90 };
export const OPEN_STATUSES = ['waiting', 'ready', 'active'];

const text = (value, label, max) => {
  const clean = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
  if (clean.length > max) throw new Error(`Keep ${label} under ${max} characters.`);
  return clean;
};
const whole = (value, label, min, max) => {
  const number = Number(value);
  if (!Number.isInteger(number) || number < min || number > max) throw new Error(`${label} must be a whole number from ${min} to ${max}.`);
  return number;
};

/** Validates a lending policy from an administrator. Throws an Error whose message can be shown as is. */
export function cleanLendingPolicy(input, kind) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Invalid lending details.');
  const location = text(input.location, 'the location', 120);
  if (kind === 'print' && !location) throw new Error('Add where the printed copies are kept, for example "Plant library, shelf B3".');
  return {
    kind,
    copies: whole(input.copies, 'Copies', 1, LENDING_LIMITS.maxCopies),
    loanDays: whole(input.loanDays, 'The loan period', 1, LENDING_LIMITS.maxLoanDays),
    location,
    licence: text(input.licence, 'the licence note', 500),
  };
}

const ruleLabels = { loans: 'Loans per employee', holds: 'Waiting lists per employee', renewals: 'Renewals per loan', pickupDays: 'Days to collect a printed copy' };

/** Validates lending rules from an administrator; missing rules keep their defaults. Throws an Error whose message can be shown as is. */
export function cleanLendingRules(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Invalid lending rules.');
  return Object.fromEntries(Object.entries(LENDING_RULE_RANGES).map(([key, [min, max]]) => [key, whole(input[key] ?? DEFAULT_LENDING_RULES[key], ruleLabels[key], min, max)]));
}

/**
 * Reminders for loans the employee has already been told about: a loan due back within soonDays,
 * a printed copy past its due date, and a copy set aside that must be collected within a day.
 */
export function loanReminders(loans, at = new Date().toISOString(), soonDays = 2) {
  const soon = addDaysTo(at, soonDays), collect = addDaysTo(at, 1);
  return loans.flatMap(loan => {
    if (!loan.dueAt || !loan.notified) return [];
    if (loan.status === 'active') return loan.dueAt <= at ? [{ loan, kind: 'overdue' }] : loan.dueAt <= soon ? [{ loan, kind: 'due-soon' }] : [];
    if (loan.status === 'ready' && loan.dueAt <= collect) return [{ loan, kind: 'collect-soon' }];
    return [];
  });
}

/** Adds whole days to an ISO time. */
export const addDaysTo = (iso, days) => new Date(Date.parse(iso) + days * 86400000).toISOString();

/** A reader-facing summary of one loan, for the employee who holds it. */
export function describeLoan(loan, book, today = new Date().toISOString()) {
  const due = loan.dueAt ? new Date(loan.dueAt) : null;
  const date = due ? due.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '';
  if (loan.status === 'active') return loan.dueAt && loan.dueAt < today ? `Overdue since ${date}` : `On loan until ${date}`;
  if (loan.status === 'ready') return book?.lending?.location ? `Ready to collect at ${book.lending.location} by ${date}` : `Ready to collect by ${date}`;
  if (loan.status === 'waiting') return loan.position ? `Waiting · number ${loan.position} in line` : 'Waiting';
  return '';
}
