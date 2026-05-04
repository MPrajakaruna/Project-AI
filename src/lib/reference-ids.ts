import type { Employee, Payment } from "@/types";

export function peekNextEmployeeReferenceId(employees: Employee[]): string {
  let max = 0;
  let hasAny = false;
  for (const e of employees) {
    const raw = (e.employeeReferenceId || "").trim();
    const m = /^EMP(\d+)$/i.exec(raw);
    if (!m) continue;
    const n = parseInt(m[1], 10);
    if (!Number.isNaN(n)) {
      hasAny = true;
      max = Math.max(max, n);
    }
  }
  const next = hasAny ? max + 1 : 1;
  return `EMP${String(next).padStart(4, "0")}`;
}

/** Next EMP#### after `ref` (for resolving global unique conflicts). */
export function incrementEmployeeReferenceId(ref: string): string {
  const m = /^EMP(\d+)$/i.exec(ref.trim());
  if (!m) return ref;
  const n = parseInt(m[1], 10) + 1;
  return `EMP${String(n).padStart(4, "0")}`;
}

export function peekNextPaymentReferenceId(payments: Payment[]): string {
  let max = 0;
  let hasAny = false;
  for (const p of payments) {
    const raw = (p.paymentReferenceId || "").trim();
    const m = /^MP(\d+)$/i.exec(raw);
    if (!m) continue;
    const n = parseInt(m[1], 10);
    if (!Number.isNaN(n)) {
      hasAny = true;
      max = Math.max(max, n);
    }
  }
  const next = hasAny ? max + 1 : 1;
  return `MP${String(next).padStart(4, "0")}`;
}

/**
 * Creates the next human-readable payment reference (`MP0001`, `MP0002`, …) by scanning
 * existing rows’ `paymentReferenceId` values and taking max + 1.
 */
export function createPaymentReferenceId(existingPayments: Payment[]): string {
  return peekNextPaymentReferenceId(existingPayments);
}

/** Same as {@link createPaymentReferenceId}, but merges multiple lists (e.g. local store + Supabase fetch). */
export function createPaymentReferenceIdFromPools(...pools: Payment[][]): string {
  const merged: Payment[] = [];
  for (const pool of pools) merged.push(...pool);
  return peekNextPaymentReferenceId(merged);
}

export function incrementPaymentReferenceId(ref: string): string {
  const m = /^MP(\d+)$/i.exec(ref.trim());
  if (!m) return ref;
  const n = parseInt(m[1], 10) + 1;
  return `MP${String(n).padStart(4, "0")}`;
}

