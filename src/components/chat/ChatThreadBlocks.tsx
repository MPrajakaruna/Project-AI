import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import {
  Copy,
  Sparkles,
  CheckSquare,
  Target,
  Users,
  Check,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ChatAssistantMessageBody } from "@/components/chat/ChatAssistantMessageBody";
import type { ChatAction, ChatMessage, ChatToolTrace } from "@/types";

export function formatAiToolLabel(tool: string): string {
  if (!tool || tool === "none") return "Response";
  return tool
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(" ");
}

function ToolTraceLine({ trace }: { trace: ChatToolTrace }) {
  const ok = trace.success && trace.state === "success";
  const pending = trace.state === "pending";
  const soft = trace.state === "not_implemented";

  return (
    <div className="mt-2 flex items-center gap-2 text-[11px] text-muted-foreground">
      <span
        className={cn(
          "h-1.5 w-1.5 shrink-0 rounded-full",
          ok && "bg-emerald-500/90",
          !ok && !pending && !soft && "bg-destructive/90",
          soft && "bg-amber-500/90",
          pending && "bg-muted-foreground/50",
        )}
        aria-hidden
      />
      <span className="truncate font-medium text-foreground/60">
        {formatAiToolLabel(trace.tool)}
      </span>
      <span className="text-border/80">·</span>
      <span
        className={cn(
          "shrink-0 tabular-nums",
          ok && "text-emerald-600 dark:text-emerald-400/90",
          soft && "text-amber-700 dark:text-amber-400/90",
          !ok && !pending && !soft && "text-destructive",
        )}
      >
        {trace.state.replace(/_/g, " ")}
      </span>
    </div>
  );
}

export function ChatTypingIndicator() {
  return (
    <motion.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: "easeOut" }}
      className="flex items-center gap-1.5 pl-0.5 pt-1"
      aria-label="Assistant is typing"
    >
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="h-1 w-1 rounded-full bg-muted-foreground/45 animate-typing-dot"
          style={{ animationDelay: `${i * 160}ms` }}
        />
      ))}
    </motion.div>
  );
}

export function ChatActionProposalRow({
  action,
  messageId,
  onApply,
}: {
  action: ChatAction;
  messageId: string;
  onApply: (msgId: string, actionId: string) => void;
}) {
  const labels: Record<string, string> = {
    CREATE_TASK: "Task",
    UPDATE_TASK: "Update",
    ASSIGN_TASK: "Assign",
    CREATE_MILESTONE: "Milestone",
  };
  const icons: Record<string, typeof CheckSquare> = {
    CREATE_TASK: CheckSquare,
    UPDATE_TASK: Sparkles,
    ASSIGN_TASK: Users,
    CREATE_MILESTONE: Target,
  };
  const Icon = icons[action.type] || Sparkles;

  return (
    <div
      className={cn(
        "flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors",
        "ring-1 ring-inset ring-border/50 bg-background/60 hover:bg-muted/25",
        action.applied && "ring-emerald-500/25 bg-emerald-500/[0.04] hover:bg-emerald-500/[0.06]",
      )}
    >
      <div
        className={cn(
          "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
          action.applied
            ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
            : "bg-muted/50 text-muted-foreground",
        )}
      >
        <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-medium tracking-wide text-muted-foreground">
          {labels[action.type] ?? "Action"}
        </p>
        <p className="truncate text-[13px] font-medium text-foreground/90 leading-snug">
          {(action.payload.title as string) || JSON.stringify(action.payload)}
        </p>
      </div>
      {action.applied ? (
        <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
          <Check className="h-3.5 w-3.5" strokeWidth={2} />
          Done
        </span>
      ) : (
        <Button
          size="sm"
          variant="secondary"
          className="h-8 shrink-0 rounded-lg px-3 text-xs font-medium shadow-none"
          onClick={() => onApply(messageId, action.id)}
        >
          Apply
        </Button>
      )}
    </div>
  );
}

export function ChatMessageRow({
  msg,
  onCopy,
  onApply,
  copyReveal = "hover",
}: {
  msg: ChatMessage;
  onCopy: (content: string) => void;
  onApply: (messageId: string, actionId: string) => void;
  /** hover: hidden until row hover. mobile_visible: always on small screens, hover on sm+. */
  copyReveal?: "hover" | "mobile_visible";
}) {
  const isUser = msg.role === "user";
  const isAssistant = msg.role === "assistant";

  return (
    <div
      className={cn(
        "group/row flex",
        isUser ? "justify-end" : "justify-start",
      )}
    >
      <div
        className={cn(
          "flex min-w-0 max-w-[min(92vw,40rem)] flex-col gap-2 sm:max-w-[min(85%,42rem)]",
          isUser && "items-end",
        )}
      >
        <div className="relative w-full">
          <div
            className={cn(
              "text-[14px] leading-[1.65] tracking-[-0.01em]",
              isUser &&
                "rounded-2xl rounded-br-md bg-primary px-4 py-3 text-primary-foreground shadow-sm",
              isAssistant &&
                "rounded-2xl rounded-bl-md border border-border/40 bg-muted/15 px-4 py-3 text-foreground/95 dark:bg-muted/10",
              msg.role === "system" &&
                "rounded-lg border border-dashed border-border/50 bg-transparent px-3 py-2.5 text-[12px] leading-relaxed text-muted-foreground",
            )}
          >
            {isAssistant && (
              <div
                className={cn(
                  "absolute right-2 top-2 transition-opacity duration-150",
                  copyReveal === "mobile_visible" &&
                    "opacity-100 sm:opacity-0 sm:group-hover/row:opacity-100",
                  copyReveal === "hover" && "opacity-0 group-hover/row:opacity-100",
                )}
              >
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 rounded-md text-muted-foreground hover:bg-muted/80 hover:text-foreground"
                  onClick={() => onCopy(msg.content)}
                  title="Copy"
                >
                  <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
                </Button>
              </div>
            )}
            <div
              className={cn(
                isAssistant && "pr-8 sm:pr-2",
                !isAssistant && "whitespace-pre-wrap",
              )}
            >
              {isAssistant ? (
                <ChatAssistantMessageBody content={msg.content} />
              ) : (
                msg.content
              )}
            </div>
          </div>
        </div>

        {isAssistant && msg.toolTrace && <ToolTraceLine trace={msg.toolTrace} />}

        {msg.actions && msg.actions.length > 0 && (
          <div className="flex w-full flex-col gap-1.5 pt-0.5">
            {msg.actions.map((action) => (
              <ChatActionProposalRow
                key={action.id}
                action={action}
                messageId={msg.id}
                onApply={onApply}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
