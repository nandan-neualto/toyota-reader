export type LendingSummary = { kind: "digital" | "print"; copies: number; available: number; waiting: number; loanDays: number; location?: string };
export type LoanStatus = "waiting" | "ready" | "active";
export type Loan = { id: string; bookId: string; status: LoanStatus; createdAt: string; startedAt?: string; dueAt?: string; renewals: number; position?: number; canRenew: boolean; notified: boolean };
export type LendingPolicy = { kind: "digital" | "print"; copies: number; loanDays: number; location: string; licence: string };
export const LENDING_LIMITS: { loans: number; holds: number; renewals: number; pickupDays: number; maxCopies: number; maxLoanDays: number };
export const OPEN_STATUSES: LoanStatus[];
export function cleanLendingPolicy(input: unknown, kind: "digital" | "print"): LendingPolicy;
export function addDaysTo(iso: string, days: number): string;
export function describeLoan(loan: Loan, book?: { lending?: LendingSummary }, today?: string): string;
