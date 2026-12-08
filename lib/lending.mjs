// Lending rules shared by the server and the reader. A lendable book has a fixed number of copies:
// licensed digital copies the server only sends to current borrowers, or printed copies collected from a desk.

export const LENDING_LIMITS = { loans: 5, holds: 5, renewals: 2, pickupDays: 3, maxCopies: 500, maxLoanDays: 90 };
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
