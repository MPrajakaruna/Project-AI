import * as React from "react";
import { format, isValid, parse } from "date-fns";
import type { Matcher } from "react-day-picker";
import { Calendar as CalendarIcon, X } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export type DatePickerProps = {
  value: string;
  onChange: (value: string) => void;
  /** ISO date `YYYY-MM-DD` — inclusive lower bound */
  min?: string;
  /** ISO date `YYYY-MM-DD` — inclusive upper bound */
  max?: string;
  placeholder?: string;
  disabled?: boolean;
  id?: string;
  className?: string;
  /** Show clear control when a date is selected */
  allowClear?: boolean;
};

function parseIsoDate(value: string): Date | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const d = parse(value, "yyyy-MM-dd", new Date());
  return isValid(d) ? d : undefined;
}

export function DatePicker({
  value,
  onChange,
  min,
  max,
  placeholder = "Select date",
  disabled,
  id,
  className,
  allowClear = false,
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false);

  const selected = parseIsoDate(value);

  const minD = React.useMemo(() => (min ? parseIsoDate(min) : undefined), [min]);
  const maxD = React.useMemo(() => (max ? parseIsoDate(max) : undefined), [max]);

  const disabledMatchers = React.useMemo(() => {
    const matchers: Matcher[] = [];
    if (minD) matchers.push({ before: minD });
    if (maxD) matchers.push({ after: maxD });
    return matchers;
  }, [minD, maxD]);

  const label =
    selected != null ? format(selected, "MMM d, yyyy") : placeholder;

  return (
    <div className={cn("flex gap-1.5", className)}>
      <Popover modal={false} open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            id={id}
            type="button"
            variant="outline"
            disabled={disabled}
            className={cn(
              "min-h-11 flex-1 justify-start gap-2 px-3 text-left font-normal sm:min-h-10",
              !value && "text-muted-foreground",
            )}
            aria-expanded={open}
            aria-haspopup="dialog"
          >
            <CalendarIcon className="h-4 w-4 shrink-0 opacity-70" aria-hidden />
            <span className="truncate">{label}</span>
          </Button>
        </PopoverTrigger>
        <PopoverContent className="z-[60] w-auto p-0" align="start" sideOffset={4}>
          <Calendar
            mode="single"
            captionLayout="buttons"
            selected={selected}
            onSelect={(d) => {
              onChange(d ? format(d, "yyyy-MM-dd") : "");
              setOpen(false);
            }}
            initialFocus
            defaultMonth={selected ?? minD ?? maxD ?? new Date()}
            fromDate={minD}
            toDate={maxD}
            disabled={disabledMatchers.length ? disabledMatchers : undefined}
          />
        </PopoverContent>
      </Popover>
      {allowClear && Boolean(value) && !disabled ? (
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="min-h-11 shrink-0 sm:min-h-10"
          onClick={() => onChange("")}
          aria-label="Clear date"
        >
          <X className="h-4 w-4" />
        </Button>
      ) : null}
    </div>
  );
}
