import { useCallback, useState } from "react";
import type { DigitalReceipt } from "@/types";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useToast } from "@/hooks/use-toast";
import {
  buildDigitalReceiptPlainText,
  buildDigitalReceiptShortCaption,
  copyTextToClipboard,
  downloadDigitalReceiptHtml,
  getShareableReceiptText,
  openEmailShare,
  openTwitterShare,
  openWhatsAppShare,
} from "@/lib/digital-receipt";
import {
  downloadReceiptAsJpg,
  downloadReceiptAsPdf,
  downloadReceiptAsPng,
} from "@/lib/digital-receipt-export";
import { ChevronDown, Download, Share2, Mail, MessageCircle, Facebook, Instagram, Twitter } from "lucide-react";
import { cn } from "@/lib/utils";

type Props = {
  receipt: DigitalReceipt;
  projectId?: string;
  className?: string;
};

export function DigitalReceiptToolbar({ receipt, projectId, className }: Props) {
  const { toast } = useToast();
  const [busy, setBusy] = useState<string | null>(null);

  const run = useCallback(
    async (key: string, fn: () => void | Promise<void>) => {
      setBusy(key);
      try {
        await fn();
      } finally {
        setBusy(null);
      }
    },
    [],
  );

  const fullText = buildDigitalReceiptPlainText(receipt);
  const shareText = getShareableReceiptText(receipt);
  const subject = `Digital receipt — ${receipt.snapshot.projectName}`;
  const canNativeShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  const fileKey = receipt.snapshot.projectReferenceId?.trim() || projectId || "project";

  const handleDownloadHtml = () => {
    downloadDigitalReceiptHtml(receipt, projectId);
    toast({
      title: "HTML downloaded",
      description: "Open the file in your browser; use Print → Save as PDF if you need a PDF from the desktop.",
    });
  };

  const exportRaster = (format: "png" | "jpg" | "pdf", busyKey: string) =>
    run(busyKey, async () => {
      try {
        if (format === "png") await downloadReceiptAsPng(receipt, fileKey);
        else if (format === "jpg") await downloadReceiptAsJpg(receipt, fileKey);
        else await downloadReceiptAsPdf(receipt, fileKey);
        toast({
          title: `Saved as ${format.toUpperCase()}`,
          description: "Check your Downloads folder.",
        });
      } catch {
        toast({
          title: "Could not export image or PDF",
          description: "Try the HTML download, or disable browser extensions that block canvas.",
          variant: "destructive",
        });
      }
    });

  const handleNativeShare = () =>
    run("native", async () => {
      try {
        await navigator.share({
          title: subject,
          text: shareText,
        });
      } catch (e) {
        const err = e as { name?: string };
        if (err?.name === "AbortError") return;
        toast({
          title: "Could not open share sheet",
          description: "Try WhatsApp or copy text instead.",
          variant: "destructive",
        });
      }
    });

  const handleWhatsApp = () => {
    openWhatsAppShare(shareText);
  };

  const handleTwitter = () => {
    openTwitterShare(shareText);
  };

  const handleEmail = () => {
    openEmailShare(subject, fullText);
  };

  const handleFacebook = () =>
    run("fb", async () => {
      const ok = await copyTextToClipboard(fullText);
      if (ok) {
        toast({
          title: "Copied for Facebook",
          description: "Paste into a post or message. We opened facebook.com in a new tab.",
        });
        window.open("https://www.facebook.com/", "_blank", "noopener,noreferrer");
      } else {
        toast({ title: "Could not copy", description: "Copy the receipt manually from the preview.", variant: "destructive" });
      }
    });

  const handleInstagram = () =>
    run("ig", async () => {
      const caption = buildDigitalReceiptShortCaption(receipt);
      const ok = await copyTextToClipboard(caption);
      if (ok) {
        toast({
          title: "Copied for Instagram",
          description: "Paste into a post or story. Attach a PNG/JPG from Download if you share as an image.",
        });
        window.open("https://www.instagram.com/", "_blank", "noopener,noreferrer");
      } else {
        toast({ title: "Could not copy", variant: "destructive" });
      }
    });

  const handleCopyAll = () =>
    run("copy", async () => {
      const ok = await copyTextToClipboard(fullText);
      if (ok) toast({ title: "Receipt copied", description: "Paste into any app." });
      else toast({ title: "Could not copy", variant: "destructive" });
    });

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-muted-foreground">Download & share</p>
      <div className="flex flex-wrap gap-1.5">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 gap-1 px-2.5"
              disabled={!!busy}
              aria-label="Download receipt — choose format"
            >
              <Download className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">Download</span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-70" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-52">
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Choose format</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="text-sm cursor-pointer" disabled={!!busy} onClick={handleDownloadHtml}>
              HTML (print / save as PDF)
            </DropdownMenuItem>
            <DropdownMenuItem
              className="text-sm cursor-pointer"
              disabled={!!busy}
              onClick={() => void exportRaster("png", "png")}
            >
              PNG image
            </DropdownMenuItem>
            <DropdownMenuItem
              className="text-sm cursor-pointer"
              disabled={!!busy}
              onClick={() => void exportRaster("jpg", "jpg")}
            >
              JPG image
            </DropdownMenuItem>
            <DropdownMenuItem
              className="text-sm cursor-pointer"
              disabled={!!busy}
              onClick={() => void exportRaster("pdf", "pdf")}
            >
              PDF document
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {canNativeShare && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 gap-1.5 px-2.5"
            disabled={busy === "native"}
            onClick={() => void handleNativeShare()}
            aria-label="Share using your device"
          >
            <Share2 className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden sm:inline">Share…</span>
          </Button>
        )}
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-8 gap-1.5 px-2.5"
          disabled={!!busy}
          onClick={handleWhatsApp}
          aria-label="Share via WhatsApp"
        >
          <MessageCircle className="h-3.5 w-3.5 shrink-0" />
          <span className="hidden sm:inline">WhatsApp</span>
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-8 gap-1.5 px-2.5"
          disabled={!!busy}
          onClick={handleTwitter}
          aria-label="Share on X"
        >
          <Twitter className="h-3.5 w-3.5 shrink-0" />
          <span className="hidden sm:inline">X</span>
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-8 gap-1.5 px-2.5"
          disabled={!!busy}
          onClick={handleEmail}
          aria-label="Share via email"
        >
          <Mail className="h-3.5 w-3.5 shrink-0" />
          <span className="hidden sm:inline">Email</span>
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-8 gap-1.5 px-2.5"
          disabled={busy === "fb"}
          onClick={() => void handleFacebook()}
          aria-label="Copy for Facebook"
        >
          <Facebook className="h-3.5 w-3.5 shrink-0" />
          <span className="hidden sm:inline">Facebook</span>
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-8 gap-1.5 px-2.5"
          disabled={busy === "ig"}
          onClick={() => void handleInstagram()}
          aria-label="Copy for Instagram"
        >
          <Instagram className="h-3.5 w-3.5 shrink-0" />
          <span className="hidden sm:inline">Instagram</span>
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-8 gap-1.5 px-2.5"
          disabled={busy === "copy"}
          onClick={() => void handleCopyAll()}
          aria-label="Copy receipt text"
        >
          <span className="text-xs font-medium">Copy</span>
        </Button>
      </div>
      <p className="text-[10px] text-muted-foreground leading-relaxed">
        PNG, JPG, and PDF are generated from a clean printable layout. Facebook and Instagram work best when you paste
        text or attach a downloaded image; use WhatsApp or email to send the full text in one step.
      </p>
    </div>
  );
}
