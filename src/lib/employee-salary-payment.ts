import type { Payment } from "@/types";

/** Canonical marker in `Payment.description` for payroll month (employee salary rows). */
export function payrollMonthTag(yyyyMm: string): string {
  return `Month: ${yyyyMm.trim()}`;
}

/** One salary expense per employee per calendar month in the ledger. */
export function findEmployeeSalaryPaymentForMonth(
  payments: Payment[],
  employeeId: string,
  monthYyyyMm: string,
): Payment | undefined {
  const tag = payrollMonthTag(monthYyyyMm);
  return payments.find(
    (p) =>
      p.employeeId === employeeId &&
      p.type === "expense" &&
      (p.description || "").includes(tag),
  );
}
