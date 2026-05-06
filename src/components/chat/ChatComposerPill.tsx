import { forwardRef, useCallback } from "react";
import { Plus, Mic, AudioLines } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { useLiveSpeechDictation } from "@/hooks/use-live-speech-dictation";

export type ChatComposerPillProps = {
  value: string;
  onChange: React.ChangeEventHandler<HTMLTextAreaElement>;
  onKeyDown?: React.KeyboardEventHandler<HTMLTextAreaElement>;
  onSend: () => void;
  placeholder?: string;
  disabled?: boolean;
  /** When true, disables the send button (e.g. empty input or loading). */
  sendDisabled?: boolean;
  /** Show + control and call when files are chosen. */
  attachable?: boolean;
  attachAccept?: string;
  attachMultiple?: boolean;
  onAttachFiles?: (files: FileList | null) => void;
  /** Renders above the pill (e.g. attachment chips). */
  attachmentsSlot?: React.ReactNode;
  /** Small text or hints under the bar. */
  footer?: React.ReactNode;
  className?: string;
};

export const ChatComposerPill = forwardRef<HTMLTextAreaElement, ChatComposerPillProps>(
  function ChatComposerPill(
    {
      value,
      onChange,
      onKeyDown,
      onSend,
      placeholder = "Ask anything",
      disabled,
      sendDisabled = false,
      attachable = false,
      attachAccept = "image/*,application/pdf",
      attachMultiple = false,
      onAttachFiles,
      attachmentsSlot,
      footer,
      className,
    },
    ref,
  ) {
    const blocked = Boolean(disabled || sendDisabled);

    const setValue = useCallback(
      (next: string) => {
        onChange({ target: { value: next } } as React.ChangeEvent<HTMLTextAreaElement>);
      },
      [onChange],
    );

    const voice = useLiveSpeechDictation({
      value,
      setValue,
      disabled: Boolean(disabled),
    });

    return (
      <div className={cn("w-full space-y-2", className)}>
        {attachmentsSlot}

        {voice.error ? (
          <p className="px-1 text-center text-[11px] text-red-400/90">{voice.error}</p>
        ) : null}

        <div
          className={cn(
            "flex min-h-[52px] items-center gap-0.5 rounded-[2rem] bg-[#1a1a1a] px-1 py-1 sm:gap-1 sm:px-1.5",
            "transition-shadow duration-200 focus-within:shadow-[0_0_0_2px_rgba(139,92,246,0.35)]",
            disabled && "pointer-events-none opacity-55",
          )}
        >
          {attachable && onAttachFiles ? (
            <label
              className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-zinc-400 transition-colors hover:bg-white/[0.06] hover:text-zinc-200"
              title="Add attachment"
            >
              <Plus className="h-5 w-5" strokeWidth={1.5} />
              <input
                type="file"
                className="sr-only"
                accept={attachAccept}
                multiple={attachMultiple}
                onChange={(e) => {
                  onAttachFiles(e.target.files);
                  e.target.value = "";
                }}
              />
            </label>
          ) : (
            <div className="w-2 shrink-0 sm:w-3" aria-hidden />
          )}

          <Textarea
            ref={ref}
            value={value}
            onChange={onChange}
            onKeyDown={onKeyDown}
            placeholder={placeholder}
            disabled={disabled}
            rows={1}
            className={cn(
              "max-h-32 min-h-[44px] flex-1 resize-none border-0 bg-transparent py-2.5 text-[15px] leading-snug text-zinc-100",
              "placeholder:text-zinc-500 focus-visible:ring-0 focus-visible:ring-offset-0",
            )}
          />

          <button
            type="button"
            className={cn(
              "flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors",
              voice.listening
                ? "bg-red-500/20 text-red-400"
                : "text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-200",
              (!voice.supported || disabled) && "cursor-not-allowed opacity-40 hover:bg-transparent hover:text-zinc-400",
            )}
            title={
              !voice.supported
                ? "Voice typing needs Chrome, Edge, or Safari"
                : voice.listening
                  ? "Stop dictation"
                  : "Speak to type (live transcript)"
            }
            aria-pressed={voice.listening}
            disabled={disabled || !voice.supported}
            onClick={() => voice.toggle()}
          >
            <Mic className={cn("h-5 w-5", voice.listening && "animate-pulse")} strokeWidth={1.5} />
          </button>

          <button
            type="button"
            className={cn(
              "mr-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-violet-600 text-white shadow-sm transition-colors",
              "hover:bg-violet-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#1a1a1a]",
              blocked && "cursor-not-allowed opacity-35 hover:bg-violet-600",
            )}
            disabled={blocked}
            onClick={() => {
              if (!blocked) onSend();
            }}
            title="Send"
          >
            <AudioLines className="h-5 w-5" strokeWidth={1.75} />
          </button>
        </div>

        {footer}
      </div>
    );
  },
);
