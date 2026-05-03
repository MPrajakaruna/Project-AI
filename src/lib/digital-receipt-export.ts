import html2canvas from "html2canvas";
import jsPDF from "jspdf";
import type { DigitalReceipt } from "@/types";
import { buildDigitalReceiptHtml } from "./digital-receipt";

function safeBaseName(receipt: DigitalReceipt, projectIdFallback: string): string {
  const safe = receipt.snapshot.projectName.replace(/[^\w\d-]+/g, "_").slice(0, 40);
  const id = receipt.snapshot.projectReferenceId || projectIdFallback;
  return `digital-receipt_${safe}_${id}`;
}

function triggerDownload(href: string, filename: string) {
  const a = document.createElement("a");
  a.href = href;
  a.download = filename;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** Renders the light-theme HTML receipt and captures it as a canvas (for PNG / JPG / PDF). */
export async function receiptHtmlToCanvas(receipt: DigitalReceipt): Promise<HTMLCanvasElement> {
  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.title = "receipt-export";
  iframe.style.cssText =
    "position:fixed;left:-9999px;top:0;width:820px;height:2600px;border:0;opacity:0;pointer-events:none;";
  document.body.appendChild(iframe);
  try {
    const doc = iframe.contentDocument!;
    doc.open();
    doc.write(buildDigitalReceiptHtml(receipt));
    doc.close();
    await new Promise<void>((resolve) => setTimeout(resolve, 320));
    const sheet = doc.body.querySelector(".sheet") as HTMLElement | null;
    const target = sheet ?? doc.body;
    return await html2canvas(target, {
      scale: 2,
      backgroundColor: "#ffffff",
      logging: false,
      useCORS: true,
      windowWidth: target.scrollWidth,
      windowHeight: target.scrollHeight,
    });
  } finally {
    iframe.remove();
  }
}

export async function downloadReceiptAsPng(receipt: DigitalReceipt, projectIdFallback: string): Promise<void> {
  const canvas = await receiptHtmlToCanvas(receipt);
  triggerDownload(canvas.toDataURL("image/png"), `${safeBaseName(receipt, projectIdFallback)}.png`);
}

export async function downloadReceiptAsJpg(receipt: DigitalReceipt, projectIdFallback: string): Promise<void> {
  const canvas = await receiptHtmlToCanvas(receipt);
  triggerDownload(canvas.toDataURL("image/jpeg", 0.92), `${safeBaseName(receipt, projectIdFallback)}.jpg`);
}

export async function downloadReceiptAsPdf(receipt: DigitalReceipt, projectIdFallback: string): Promise<void> {
  const canvas = await receiptHtmlToCanvas(receipt);
  const img = canvas.toDataURL("image/png");
  const pdf = new jsPDF({ orientation: "p", unit: "pt", format: "a4" });
  const margin = 40;
  const pageW = pdf.internal.pageSize.getWidth() - 2 * margin;
  const pageH = pdf.internal.pageSize.getHeight() - 2 * margin;
  const ratio = Math.min(pageW / canvas.width, pageH / canvas.height);
  const w = canvas.width * ratio;
  const h = canvas.height * ratio;
  const x = margin + (pageW - w) / 2;
  const y = margin + (pageH - h) / 2;
  pdf.addImage(img, "PNG", x, y, w, h);
  pdf.save(`${safeBaseName(receipt, projectIdFallback)}.pdf`);
}
