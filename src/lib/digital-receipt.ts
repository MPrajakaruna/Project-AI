import type { DigitalReceipt } from "@/types";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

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

const SHARE_TEXT_MAX = 1800;

/** Plain text for messaging / social paste (WhatsApp, copy, native share). */
export function buildDigitalReceiptPlainText(receipt: DigitalReceipt): string {
  const { snapshot, issuerCompanyName, customerEmail, balancePaymentDue, projectDeliveryDeadline, notes, issuedOn } =
    receipt;
  const parts: string[] = [
    "DIGITAL RECEIPT",
    "",
    issuerCompanyName,
    `Issued: ${fmtDate(issuedOn)}`,
    "",
    "Bill to",
    snapshot.customerName || "—",
  ];
  if (snapshot.customerMobile?.trim()) parts.push(snapshot.customerMobile.trim());
  if (customerEmail?.trim()) parts.push(customerEmail.trim());
  parts.push("", "Project", snapshot.projectName || "—");
  if (snapshot.projectReferenceId?.trim()) {
    parts.push(`Project ID: ${snapshot.projectReferenceId.trim()}`);
  }
  parts.push(
    "",
    `Contract total:    ${fmtAmount(snapshot.totalPrice)}`,
    `Advance received:  ${fmtAmount(snapshot.advancePaid)}`,
    `Balance due:       ${fmtAmount(snapshot.balanceDue)}`,
    "",
    `Balance payment due:       ${fmtDate(balancePaymentDue)}`,
    `Project delivery deadline: ${fmtDate(projectDeliveryDeadline)}`,
  );
  if (notes?.trim()) {
    parts.push("", "Notes", notes.trim());
  }
  parts.push(
    "",
    "This document summarizes agreed amounts and deadlines. Not a tax invoice unless issued separately by your finance team.",
  );
  return parts.join("\n");
}

/** Shorter caption for Instagram / character-limited paste. */
export function buildDigitalReceiptShortCaption(receipt: DigitalReceipt): string {
  const { snapshot, issuerCompanyName, balancePaymentDue } = receipt;
  const idLine = snapshot.projectReferenceId?.trim()
    ? `ID ${snapshot.projectReferenceId.trim()}`
    : "";
  return [
    `Receipt · ${snapshot.projectName}`,
    idLine,
    `${issuerCompanyName}`,
    `Balance due ${fmtAmount(snapshot.balanceDue)} · Pay by ${fmtDate(balancePaymentDue)}`,
    "",
    "Download PNG, JPG, PDF, or HTML from the app for the full document.",
  ]
    .filter(Boolean)
    .join("\n");
}

export function getShareableReceiptText(receipt: DigitalReceipt): string {
  const full = buildDigitalReceiptPlainText(receipt);
  if (full.length <= SHARE_TEXT_MAX) return full;
  return `${full.slice(0, SHARE_TEXT_MAX - 1)}…`;
}

export function buildDigitalReceiptHtml(receipt: DigitalReceipt): string {
  const { snapshot, issuerCompanyName, customerEmail, balancePaymentDue, projectDeliveryDeadline, notes, issuedOn } =
    receipt;
  const emailRow = customerEmail
    ? `<p class="muted">${escapeHtml(customerEmail)}</p>`
    : "";
  const notesBlock = notes?.trim()
    ? `<div class="section"><div class="label">Notes</div><p class="muted pre">${escapeHtml(notes.trim())}</p></div>`
    : "";
  const projectIdRow = snapshot.projectReferenceId?.trim()
    ? `<p class="muted idrow">Project ID <span class="mono">${escapeHtml(snapshot.projectReferenceId.trim())}</span></p>`
    : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Digital receipt — ${escapeHtml(snapshot.projectName)}</title>
  <style>
    * { box-sizing: border-box; }
    :root{
      --bg: #f4f4f5;
      --border: #e4e4e7;
      --muted: #71717a;
      --text: #0f172a;
      --card: #ffffff;
      --accent1: #3b82f6;
      --accent2: #6366f1;
      --accentSoft: rgba(59,130,246,.10);
    }
    body { font-family: ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif; margin: 0; padding: 28px; color: var(--text); background: var(--bg); }
    .sheet { max-width: 660px; margin: 0 auto; background: var(--card); border: 1px solid var(--border); border-radius: 0; padding: 28px 32px; box-shadow: 0 1px 2px rgba(0,0,0,.04); position: relative; overflow: hidden; }
    .accent { position:absolute; left:0; top:0; bottom:0; width:6px; background: linear-gradient(180deg, var(--accent1), var(--accent2)); }
    .topwash { position:absolute; left:0; right:0; top:0; height:120px; background: linear-gradient(90deg, rgba(59,130,246,.22), rgba(99,102,241,.10), rgba(255,255,255,0)); pointer-events:none; }
    .head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; padding-bottom: 20px; border-bottom: 1px solid var(--border); margin-bottom: 20px; position: relative; }
    .k { font-size: 10px; letter-spacing: 0.14em; text-transform: uppercase; color: #71717a; font-weight: 600; }
    .brand { display:flex; gap:12px; align-items:flex-start; }
    .mark { width:34px; height:34px; border-radius:6px; background: var(--accentSoft); border: 1px solid rgba(59,130,246,.22); display:flex; align-items:center; justify-content:center; }
    .dot { width:10px; height:10px; border-radius:999px; background: linear-gradient(135deg, var(--accent1), var(--accent2)); }
    .issuer { font-size: 1.25rem; font-weight: 650; margin: 4px 0 0; letter-spacing: -0.01em; }
    .issued { text-align: right; font-size: 12px; color: var(--muted); }
    .issued strong { display: block; color: #111827; font-weight: 650; margin-top: 4px; }
    .idrow { margin-top: 8px; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, \"Liberation Mono\", \"Courier New\", monospace; font-weight: 700; color: #111827; }
    .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-bottom: 20px; }
    @media (max-width: 520px) { .grid2 { grid-template-columns: 1fr; } }
    .label { font-size: 10px; letter-spacing: 0.12em; text-transform: uppercase; color: var(--muted); font-weight: 650; margin-bottom: 8px; }
    .val { font-weight: 650; font-size: 14px; color: #111827; }
    .muted { font-size: 12px; color: var(--muted); margin: 2px 0 0; }
    .pre { white-space: pre-wrap; }
    .amounts { border: 1px solid var(--border); border-radius: 0; padding: 14px 16px; background: #fafafa; margin-bottom: 20px; }
    .row { display: flex; justify-content: space-between; font-size: 12px; margin-bottom: 8px; }
    .row.total { border-top: 1px solid var(--border); padding-top: 10px; margin-top: 8px; margin-bottom: 0; font-size: 14px; font-weight: 750; color: #111827; }
    .row.total span:last-child{ color: #2563eb; }
    .dates { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    @media (max-width: 520px) { .dates { grid-template-columns: 1fr; } }
    .datebox { border: 1px solid var(--border); border-radius: 0; padding: 10px 12px; font-size: 12px; background: #ffffff; }
    .foot { margin-top: 22px; font-size: 10px; color: #a1a1aa; line-height: 1.5; }
    @media print { body { background: #fff; padding: 0; } .sheet { box-shadow: none; border: none; border-radius: 0; } }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="accent"></div>
    <div class="topwash"></div>
    <div class="head">
      <div class="brand">
        <div class="mark"><div class="dot"></div></div>
        <div>
          <div class="k">Digital receipt</div>
          <h1 class="issuer">${escapeHtml(issuerCompanyName || "—")}</h1>
        </div>
      </div>
      <div class="issued">
        <span class="k" style="display:block;text-align:right;">Issued</span>
        <strong>${escapeHtml(fmtDate(issuedOn))}</strong>
        ${projectIdRow}
      </div>
    </div>
    <div class="grid2">
      <div>
        <div class="label">Bill to</div>
        <p class="val">${escapeHtml(snapshot.customerName || "—")}</p>
        <p class="muted">${escapeHtml(snapshot.customerMobile || "—")}</p>
        ${emailRow}
      </div>
      <div>
        <div class="label">Project</div>
        <p class="val">${escapeHtml(snapshot.projectName || "—")}</p>
        ${snapshot.projectReferenceId?.trim() ? `<p class="muted idrow">Project ID <span class="mono">${escapeHtml(snapshot.projectReferenceId.trim())}</span></p>` : ""}
      </div>
    </div>
    <div class="amounts">
      <div class="row"><span class="muted">Contract total</span><span>${escapeHtml(fmtAmount(snapshot.totalPrice))}</span></div>
      <div class="row"><span class="muted">Advance received</span><span>${escapeHtml(fmtAmount(snapshot.advancePaid))}</span></div>
      <div class="row total"><span>Balance due</span><span>${escapeHtml(fmtAmount(snapshot.balanceDue))}</span></div>
    </div>
    <div class="dates">
      <div class="datebox">
        <div class="label" style="margin-bottom:4px;">Balance payment due</div>
        <strong>${escapeHtml(fmtDate(balancePaymentDue))}</strong>
      </div>
      <div class="datebox">
        <div class="label" style="margin-bottom:4px;">Project delivery deadline</div>
        <strong>${escapeHtml(fmtDate(projectDeliveryDeadline))}</strong>
      </div>
    </div>
    ${notesBlock}
    <p class="foot">This document summarizes agreed amounts and deadlines for your records. It is not a tax invoice unless issued separately by your finance team.</p>
  </div>
</body>
</html>`;
}

export function downloadDigitalReceiptHtml(receipt: DigitalReceipt, projectId?: string): void {
  const html = buildDigitalReceiptHtml(receipt);
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const safe = receipt.snapshot.projectName.replace(/[^\w\d-]+/g, "_").slice(0, 40);
  const a = document.createElement("a");
  a.href = url;
  const idPart = receipt.snapshot.projectReferenceId?.trim() || projectId || "project";
  a.download = `digital-receipt_${safe}_${idPart}.html`;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function openWhatsAppShare(text: string): void {
  const q = encodeURIComponent(text);
  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const url = isMobile ? `https://wa.me/?text=${q}` : `https://web.whatsapp.com/send?text=${q}`;
  window.open(url, "_blank", "noopener,noreferrer");
}

export function openTwitterShare(text: string): void {
  window.open(
    `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`,
    "_blank",
    "noopener,noreferrer,width=560,height=420",
  );
}

export function openEmailShare(subject: string, body: string): void {
  window.location.href = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.left = "-9999px";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }
}
