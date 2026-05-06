import type { DigitalReceipt } from "@/types";
import { cn } from "@/lib/utils";
import { DigitalReceiptToolbar } from "@/components/receipt/DigitalReceiptToolbar";

function fmtAmount(n: number) {
  return n.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

function fmtDate(iso: string) {
  if (!iso) return "—";
  try {
    return new Date(iso + "T12:00:00").toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  } catch {
    return iso;
  }
}

export function DigitalReceiptPreview({
  receipt,
  className,
  showToolbar = false,
  projectId,
}: {
  receipt: DigitalReceipt;
  className?: string;
  /** When true, shows download + social / share actions (e.g. on project page). */
  showToolbar?: boolean;
  projectId?: string;
}) {
  const { snapshot, issuerCompanyName, customerEmail, balancePaymentDue, projectDeliveryDeadline, notes, issuedOn } =
    receipt;

  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-none border border-border/80 bg-card/80 p-6 text-sm shadow-sm",
        "ring-1 ring-black/[0.03] dark:ring-white/[0.06]",
        className,
      )}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-r from-primary/25 via-primary/10 to-transparent"
      />
      <div aria-hidden="true" className="pointer-events-none absolute left-0 top-0 h-full w-1 bg-primary/40" />

      <div className="relative flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between border-b border-border/70 pb-5">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-primary/10 text-primary ring-1 ring-primary/20">
              <span className="h-2.5 w-2.5 rounded-full bg-primary" />
            </span>
            <div className="leading-tight">
              <p className="text-[10px] font-medium uppercase tracking-[0.22em] text-muted-foreground">Digital receipt</p>
              <p className="text-lg font-semibold tracking-tight text-foreground">{issuerCompanyName || "—"}</p>
            </div>
          </div>
        </div>
        <div className="text-left sm:text-right text-xs text-muted-foreground space-y-0.5">
          <p className="uppercase tracking-wider text-[10px]">Issued</p>
          <p className="font-medium text-foreground tabular-nums">{fmtDate(issuedOn)}</p>
          {snapshot.projectReferenceId?.trim() ? (
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
              Project ID <span className="font-mono font-semibold text-foreground">{snapshot.projectReferenceId.trim()}</span>
            </p>
          ) : null}
        </div>
      </div>

      <div className="mt-5 grid gap-5 grid-cols-1 sm:grid-cols-2">
        <div className="space-y-3 min-w-0">
          <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-muted-foreground">Bill to</p>
          <div className="space-y-0.5">
            <p className="font-medium text-foreground break-words">{snapshot.customerName || "—"}</p>
            <p className="text-xs text-muted-foreground break-all">{snapshot.customerMobile || "—"}</p>
            {customerEmail ? <p className="text-xs text-muted-foreground">{customerEmail}</p> : null}
          </div>
        </div>
        <div className="space-y-3 min-w-0">
          <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-muted-foreground">Project</p>
          <p className="font-medium text-foreground leading-snug break-words">{snapshot.projectName || "—"}</p>
          {snapshot.projectReferenceId?.trim() ? (
            <p className="text-xs font-semibold tabular-nums text-muted-foreground">
              ID {snapshot.projectReferenceId.trim()}
            </p>
          ) : null}
        </div>
      </div>

      <div className="mt-6 rounded-none border border-border/60 bg-muted/20 px-4 py-3.5 space-y-2.5">
        <div className="flex justify-between gap-4 text-xs">
          <span className="text-muted-foreground">Contract total</span>
          <span className="tabular-nums font-medium text-foreground">{fmtAmount(snapshot.totalPrice)}</span>
        </div>
        <div className="flex justify-between gap-4 text-xs">
          <span className="text-muted-foreground">Advance received</span>
          <span className="tabular-nums font-medium text-foreground">{fmtAmount(snapshot.advancePaid)}</span>
        </div>
        <div className="flex justify-between gap-4 border-t border-border/50 pt-2.5 text-sm">
          <span className="font-medium text-foreground">Balance due</span>
          <span className="tabular-nums font-semibold text-primary">{fmtAmount(snapshot.balanceDue)}</span>
        </div>
      </div>

      <div className="mt-5 grid gap-3 text-xs grid-cols-1 sm:grid-cols-2">
        <div className="rounded-none border border-border/50 bg-background/50 px-3 py-2.5">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1">Balance payment due</p>
          <p className="font-medium text-foreground tabular-nums">{fmtDate(balancePaymentDue)}</p>
        </div>
        <div className="rounded-none border border-border/50 bg-background/50 px-3 py-2.5">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1">Project delivery deadline</p>
          <p className="font-medium text-foreground tabular-nums">{fmtDate(projectDeliveryDeadline)}</p>
        </div>
      </div>

      {notes?.trim() ? (
        <div className="mt-5 pt-4 border-t border-border/60">
          <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-muted-foreground mb-1.5">Notes</p>
          <p className="text-xs text-muted-foreground leading-relaxed whitespace-pre-wrap">{notes.trim()}</p>
        </div>
      ) : null}

      <p className="mt-6 text-[10px] text-muted-foreground/80 leading-relaxed">
        This document summarizes agreed amounts and deadlines for your records. It is not a tax invoice unless issued
        separately by your finance team.
      </p>

      {showToolbar ? (
        <div className="mt-6 pt-5 border-t border-border/60">
          <DigitalReceiptToolbar receipt={receipt} projectId={projectId} />
        </div>
      ) : null}
    </div>
  );
}
