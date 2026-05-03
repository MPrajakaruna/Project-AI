import type { Project } from "@/types";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function formatDisplayIso(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export type HoldReceiptPayload = {
  holdReason: string;
  holdAtIso: string;
  issuedAtIso: string;
  issuedByName?: string;
};

export function buildHoldReceiptHtml(project: Project, payload: HoldReceiptPayload): string {
  const p = project;
  const rows: { label: string; value: string }[] = [
    { label: "Document", value: "Project hold notice / receipt" },
    { label: "Project ID", value: p.id },
    { label: "Project name", value: p.name },
    { label: "Description", value: p.description || "—" },
    { label: "Schedule", value: `${p.startDate || "—"} → ${p.endDate || "Ongoing"}` },
    { label: "Delivery date", value: p.deliveryDate || p.endDate || "—" },
    { label: "Progress", value: `${p.progress ?? 0}%` },
    { label: "Customer name", value: p.customerName || "—" },
    { label: "Customer mobile", value: p.customerMobile || "—" },
    {
      label: "Project price",
      value:
        typeof p.projectPrice === "number" && Number.isFinite(p.projectPrice)
          ? String(p.projectPrice)
          : "—",
    },
    {
      label: "Advance payment",
      value:
        typeof p.advancePaymentAmount === "number" && Number.isFinite(p.advancePaymentAmount)
          ? String(p.advancePaymentAmount)
          : "—",
    },
    { label: "Hold reason", value: payload.holdReason },
    { label: "Holding effective (date & time)", value: formatDisplayIso(payload.holdAtIso) },
    { label: "Recorded at", value: formatDisplayIso(payload.issuedAtIso) },
    { label: "Recorded by", value: payload.issuedByName || "—" },
  ];

  const bodyRows = rows
    .map(
      (r) =>
        `<tr><th>${escapeHtml(r.label)}</th><td>${escapeHtml(r.value)}</td></tr>`,
    )
    .join("\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Hold receipt — ${escapeHtml(p.name)}</title>
  <style>
    body { font-family: system-ui, Segoe UI, Roboto, sans-serif; margin: 0; padding: 32px; color: #111; background: #fafafa; }
    .sheet { max-width: 720px; margin: 0 auto; background: #fff; border: 1px solid #e5e5e5; border-radius: 8px; padding: 28px 32px; box-shadow: 0 1px 3px rgba(0,0,0,.06); }
    h1 { font-size: 1.35rem; margin: 0 0 8px; }
    .sub { color: #666; font-size: 0.875rem; margin-bottom: 24px; }
    table { width: 100%; border-collapse: collapse; font-size: 0.9rem; }
    th { text-align: left; width: 38%; padding: 10px 12px; border-bottom: 1px solid #eee; color: #444; font-weight: 600; vertical-align: top; }
    td { padding: 10px 12px; border-bottom: 1px solid #eee; vertical-align: top; word-break: break-word; }
    tr:last-child th, tr:last-child td { border-bottom: none; }
    footer { margin-top: 28px; font-size: 0.75rem; color: #888; }
    @media print { body { background: #fff; } .sheet { box-shadow: none; border: none; } }
  </style>
</head>
<body>
  <div class="sheet">
    <h1>Project on hold — receipt</h1>
    <p class="sub">This document records that the following project was placed on hold with the stated reason and effective date/time.</p>
    <table>
      ${bodyRows}
    </table>
    <footer>Generated locally for your records. Print or save as PDF from your browser if needed.</footer>
  </div>
</body>
</html>`;
}

export function downloadHoldReceiptHtml(project: Project, payload: HoldReceiptPayload): void {
  const html = buildHoldReceiptHtml(project, payload);
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const safeName = project.name.replace(/[^\w\d-]+/g, "_").slice(0, 48);
  const a = document.createElement("a");
  a.href = url;
  a.download = `hold-receipt_${safeName}_${project.id}.html`;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
