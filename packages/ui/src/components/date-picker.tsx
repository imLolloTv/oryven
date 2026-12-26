import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "../utils.ts";

function CalendarIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M8 2v4" />
      <path d="M16 2v4" />
      <rect width="18" height="18" x="3" y="4" rx="2" />
      <path d="M3 10h18" />
    </svg>
  );
}

function ChevronLeftIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="m15 18-6-6 6-6" />
    </svg>
  );
}

function ChevronRightIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="m9 18 6-6-6-6" />
    </svg>
  );
}

function XIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );
}

function ClockIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <circle cx="12" cy="12" r="10" />
      <polyline points="12 6 12 12 16 14" />
    </svg>
  );
}

export interface DatePickerLabels {
  clearDate: string;
  openCalendar: string;
  datePicker: string;
  previousMonth: string;
  nextMonth: string;
  month: string;
  year: string;
  today: string;
  close: string;
  clearTime: string;
  pickTime: string;
  timePicker: string;
  hour: string;
  minute: string;
  now: string;
}

export interface DatePickerProps {
  id?: string;
  value: string;
  onChange: (isoDate: string) => void;
  min?: string;
  max?: string;
  placeholder?: string;
  locale?: string;
  labels?: Partial<DatePickerLabels>;
  disabled?: boolean;
  clearable?: boolean;
  "aria-label"?: string;
  className?: string;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function parseIsoDate(iso: string): { year: number; month: number; day: number } | null {
  if (!ISO_DATE_RE.test(iso)) return null;
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const check = new Date(Date.UTC(y, m - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) {
    return null;
  }
  return { year: y, month: m - 1, day: d };
}

function toIsoDate(year: number, monthIndex: number, day: number): string {
  const m = String(monthIndex + 1).padStart(2, "0");
  const d = String(day).padStart(2, "0");
  return `${year}-${m}-${d}`;
}

function todayIso(): string {
  const now = new Date();
  return toIsoDate(now.getFullYear(), now.getMonth(), now.getDate());
}

/**
 * Oryven Design-System DatePicker (#156).
 * Replaces native browser `<input type="date">` with a consistent, accessible,
 * theme-native portal calendar supporting keyboard entry, quick month/year jump,
 * min/max bounds, and EN/IT localization.
 */
export function DatePicker({
  id,
  value,
  onChange,
  min,
  max,
  placeholder = "YYYY-MM-DD",
  locale = "en",
  labels,
  disabled = false,
  clearable = false,
  "aria-label": ariaLabel,
  className,
}: DatePickerProps) {
  const isItalian = locale.toLowerCase().startsWith("it");
  const mondayFirst = isItalian;
  const parsed = parseIsoDate(value);
  const today = todayIso();
  const todayParts = parseIsoDate(today) ?? { year: 2026, month: 0, day: 1 };

  const [open, setOpen] = useState(false);
  const [textValue, setTextValue] = useState(value);
  const [viewYear, setViewYear] = useState(parsed?.year ?? todayParts.year);
  const [viewMonth, setViewMonth] = useState(parsed?.month ?? todayParts.month);
  const [coords, setCoords] = useState<{ top: number; left: number }>({ top: 0, left: 0 });

  const triggerRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setTextValue(value);
    const p = parseIsoDate(value);
    if (p) {
      setViewYear(p.year);
      setViewMonth(p.month);
    }
  }, [value]);

  useEffect(() => {
    if (!open) return;

    const updatePosition = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const popW = 292;
      const popH = 340;
      const spaceBelow = window.innerHeight - rect.bottom;
      const top =
        spaceBelow < popH && rect.top > popH
          ? Math.max(8, rect.top - popH - 6)
          : Math.min(window.innerHeight - popH - 8, rect.bottom + 6);
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - popW - 8));
      setCoords({ top, left });
    };

    updatePosition();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current &&
        !triggerRef.current.contains(target) &&
        popoverRef.current &&
        !popoverRef.current.contains(target)
      ) {
        setOpen(false);
      }
    };

    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onPointerDown);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onPointerDown);
    };
  }, [open]);

  const monthNames = useMemo(() => {
    let fmt: Intl.DateTimeFormat;
    try {
      fmt = new Intl.DateTimeFormat(locale, { month: "long" });
    } catch {
      fmt = new Intl.DateTimeFormat("en-US", { month: "long" });
    }
    return Array.from({ length: 12 }, (_, m) => {
      const label = fmt.format(new Date(Date.UTC(2026, m, 1)));
      return label.charAt(0).toUpperCase() + label.slice(1);
    });
  }, [locale]);

  const weekdayLabels = useMemo(() => {
    let fmt: Intl.DateTimeFormat;
    try {
      fmt = new Intl.DateTimeFormat(locale, { weekday: "short" });
    } catch {
      fmt = new Intl.DateTimeFormat("en-US", { weekday: "short" });
    }
    // 2026-01-04 is Sunday, 2026-01-05 is Monday
    const startDay = mondayFirst ? 5 : 4;
    return Array.from({ length: 7 }, (_, i) => {
      const raw = fmt.format(new Date(Date.UTC(2026, 0, startDay + i))).replace(/\.$/, "");
      return raw.charAt(0).toUpperCase() + raw.slice(1, 2);
    });
  }, [locale, mondayFirst]);

  const yearOptions = useMemo(() => {
    const minY = min && parseIsoDate(min) ? (parseIsoDate(min)?.year ?? 1950) : 1950;
    const maxY =
      max && parseIsoDate(max)
        ? (parseIsoDate(max)?.year ?? todayParts.year + 2)
        : todayParts.year + 2;
    const list: number[] = [];
    for (let y = maxY; y >= minY; y -= 1) {
      list.push(y);
    }
    return list;
  }, [min, max, todayParts.year]);

  const calendarCells = useMemo(() => {
    const firstDayOfMonth = new Date(Date.UTC(viewYear, viewMonth, 1));
    const rawDow = firstDayOfMonth.getUTCDay(); // 0=Sun..6=Sat
    const leadingBlanks = mondayFirst ? (rawDow + 6) % 7 : rawDow;
    const daysInMonth = new Date(Date.UTC(viewYear, viewMonth + 1, 0)).getUTCDate();
    const prevMonthDays = new Date(Date.UTC(viewYear, viewMonth, 0)).getUTCDate();

    const cells: Array<{ iso: string; day: number; inMonth: boolean }> = [];
    for (let i = leadingBlanks - 1; i >= 0; i -= 1) {
      const d = prevMonthDays - i;
      const pm = viewMonth === 0 ? 11 : viewMonth - 1;
      const py = viewMonth === 0 ? viewYear - 1 : viewYear;
      cells.push({ iso: toIsoDate(py, pm, d), day: d, inMonth: false });
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      cells.push({ iso: toIsoDate(viewYear, viewMonth, d), day: d, inMonth: true });
    }
    const remaining = 42 - cells.length;
    for (let d = 1; d <= remaining; d += 1) {
      const nm = viewMonth === 11 ? 0 : viewMonth + 1;
      const ny = viewMonth === 11 ? viewYear + 1 : viewYear;
      cells.push({ iso: toIsoDate(ny, nm, d), day: d, inMonth: false });
    }
    return cells;
  }, [viewYear, viewMonth, mondayFirst]);

  const isDisabledIso = (iso: string) => {
    if (min && iso < min) return true;
    if (max && iso > max) return true;
    return false;
  };

  const selectDate = (iso: string) => {
    if (isDisabledIso(iso)) return;
    setTextValue(iso);
    onChange(iso);
    setOpen(false);
  };

  const shiftMonth = (delta: number) => {
    const next = new Date(Date.UTC(viewYear, viewMonth + delta, 1));
    setViewYear(next.getUTCFullYear());
    setViewMonth(next.getUTCMonth());
  };

  const handleManualChange = (raw: string) => {
    setTextValue(raw);
    const trimmed = raw.trim();
    if (trimmed === "") {
      onChange("");
      return;
    }
    const p = parseIsoDate(trimmed);
    if (p && !isDisabledIso(trimmed)) {
      onChange(trimmed);
      setViewYear(p.year);
      setViewMonth(p.month);
    }
  };

  return (
    <div ref={triggerRef} className={cn("relative flex items-center", className)}>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        disabled={disabled}
        value={textValue}
        placeholder={placeholder}
        aria-label={ariaLabel}
        onChange={(e) => handleManualChange(e.target.value)}
        onFocus={() => {
          if (!disabled) setOpen(true);
        }}
        className={cn(
          "h-10 w-full rounded-xl border border-ink/[0.14] bg-canvas-subtle px-3 pr-14 text-base text-ink placeholder:text-ink-muted transition-colors focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/25 disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm",
        )}
      />
      <div className="absolute right-1.5 flex items-center gap-0.5">
        {clearable && value && !disabled && (
          <button
            type="button"
            onClick={() => {
              setTextValue("");
              onChange("");
            }}
            aria-label={labels?.clearDate ?? (isItalian ? "Cancella data" : "Clear date")}
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-ink/[0.08] hover:text-ink"
          >
            <XIcon className="h-3.5 w-3.5" />
          </button>
        )}
        <button
          type="button"
          disabled={disabled}
          onClick={() => setOpen((prev) => !prev)}
          aria-label={labels?.openCalendar ?? (isItalian ? "Apri calendario" : "Open calendar")}
          aria-expanded={open}
          className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-secondary transition-colors hover:bg-ink/[0.08] hover:text-ink disabled:opacity-50"
        >
          <CalendarIcon className="h-4 w-4" />
        </button>
      </div>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label={
              ariaLabel ?? labels?.datePicker ?? (isItalian ? "Selettore data" : "Date picker")
            }
            style={{ top: coords.top, left: coords.left }}
            className="fixed z-[120] w-[292px] rounded-2xl border border-ink/[0.14] bg-surface p-3 shadow-2xl"
          >
            {/* Header: Prev / Month + Year / Next */}
            <div className="mb-2.5 flex items-center justify-between gap-1">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                aria-label={
                  labels?.previousMonth ?? (isItalian ? "Mese precedente" : "Previous month")
                }
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-ink-secondary hover:bg-ink/[0.08] hover:text-ink"
              >
                <ChevronLeftIcon className="h-4 w-4" />
              </button>

              <div className="flex items-center gap-1">
                <select
                  aria-label={labels?.month ?? (isItalian ? "Mese" : "Month")}
                  value={viewMonth}
                  onChange={(e) => setViewMonth(Number(e.target.value))}
                  className="rounded-lg border border-ink/[0.1] bg-canvas-subtle px-1.5 py-1 text-xs font-medium text-ink focus:border-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  {monthNames.map((label, mIdx) => (
                    <option key={label} value={mIdx}>
                      {label}
                    </option>
                  ))}
                </select>
                <select
                  aria-label={labels?.year ?? (isItalian ? "Anno" : "Year")}
                  value={viewYear}
                  onChange={(e) => setViewYear(Number(e.target.value))}
                  className="rounded-lg border border-ink/[0.1] bg-canvas-subtle px-1.5 py-1 text-xs font-medium text-ink focus:border-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  {yearOptions.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={() => shiftMonth(1)}
                aria-label={labels?.nextMonth ?? (isItalian ? "Mese successivo" : "Next month")}
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-ink-secondary hover:bg-ink/[0.08] hover:text-ink"
              >
                <ChevronRightIcon className="h-4 w-4" />
              </button>
            </div>

            {/* Weekdays */}
            <div className="mb-1 grid grid-cols-7 text-center text-[11px] font-medium text-ink-muted">
              {weekdayLabels.map((wd) => (
                <div key={wd} className="py-1">
                  {wd}
                </div>
              ))}
            </div>

            {/* Days grid */}
            <div className="grid grid-cols-7 gap-0.5">
              {calendarCells.map((cell) => {
                const selected = value === cell.iso;
                const isToday = cell.iso === today;
                const cellDisabled = isDisabledIso(cell.iso);
                return (
                  <button
                    key={cell.iso}
                    type="button"
                    disabled={cellDisabled}
                    onClick={() => selectDate(cell.iso)}
                    className={cn(
                      "flex h-8 w-full items-center justify-center rounded-lg text-xs tabular-nums transition-colors",
                      selected
                        ? "bg-accent font-semibold text-accent-ink"
                        : isToday
                          ? "border border-accent/60 font-semibold text-accent hover:bg-accent/15"
                          : cell.inMonth
                            ? "text-ink hover:bg-ink/[0.08]"
                            : "text-ink-muted/50 hover:bg-ink/[0.05]",
                      cellDisabled && "cursor-not-allowed opacity-30 hover:bg-transparent",
                    )}
                  >
                    {cell.day}
                  </button>
                );
              })}
            </div>

            {/* Footer */}
            <div className="mt-2.5 flex items-center justify-between border-t border-ink/[0.08] pt-2">
              <button
                type="button"
                disabled={isDisabledIso(today)}
                onClick={() => selectDate(today)}
                className="rounded-lg px-2 py-1 text-xs font-medium text-accent transition-colors hover:bg-accent/10 disabled:opacity-40"
              >
                {labels?.today ?? (isItalian ? "Oggi" : "Today")}
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg px-2 py-1 text-xs text-ink-muted transition-colors hover:bg-ink/[0.06] hover:text-ink"
              >
                {labels?.close ?? (isItalian ? "Chiudi" : "Close")}
              </button>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

export interface TimePickerProps {
  id?: string;
  value: string;
  onChange: (hhmm: string) => void;
  placeholder?: string;
  locale?: string;
  labels?: Partial<DatePickerLabels>;
  disabled?: boolean;
  clearable?: boolean;
  "aria-label"?: string;
  className?: string;
}

const HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const HOURS_24 = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
const MINUTES_60 = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, "0"));

/**
 * Oryven Design-System TimePicker (#156).
 * Custom 24h hours/minutes portal picker with keyboard HH:MM input, "Now", and "Clear".
 */
export function TimePicker({
  id,
  value,
  onChange,
  placeholder = "HH:MM",
  locale = "en",
  labels,
  disabled = false,
  clearable = true,
  "aria-label": ariaLabel,
  className,
}: TimePickerProps) {
  const isItalian = locale.toLowerCase().startsWith("it");
  const [open, setOpen] = useState(false);
  const [textValue, setTextValue] = useState(value);
  const [coords, setCoords] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const triggerRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setTextValue(value);
  }, [value]);

  const parsedMatch = HHMM_RE.exec(value);
  const selectedHour = parsedMatch?.[1] ?? "20";
  const selectedMinute = parsedMatch?.[2] ?? "00";

  useEffect(() => {
    if (!open) return;
    const updatePosition = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const popW = 216;
      const popH = 264;
      const spaceBelow = window.innerHeight - rect.bottom;
      const top =
        spaceBelow < popH && rect.top > popH
          ? Math.max(8, rect.top - popH - 6)
          : Math.min(window.innerHeight - popH - 8, rect.bottom + 6);
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - popW - 8));
      setCoords({ top, left });
    };
    updatePosition();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current &&
        !triggerRef.current.contains(target) &&
        popoverRef.current &&
        !popoverRef.current.contains(target)
      ) {
        setOpen(false);
      }
    };
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onPointerDown);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onPointerDown);
    };
  }, [open]);

  const handleManualChange = (raw: string) => {
    setTextValue(raw);
    const trimmed = raw.trim();
    if (!trimmed) {
      onChange("");
      return;
    }
    if (HHMM_RE.test(trimmed)) {
      onChange(trimmed);
    }
  };

  const applyParts = (hh: string, mm: string) => {
    const next = `${hh}:${mm}`;
    setTextValue(next);
    onChange(next);
  };

  const setNow = () => {
    const now = new Date();
    applyParts(String(now.getHours()).padStart(2, "0"), String(now.getMinutes()).padStart(2, "0"));
    setOpen(false);
  };

  return (
    <div ref={triggerRef} className={cn("relative flex items-center", className)}>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        disabled={disabled}
        value={textValue}
        placeholder={placeholder}
        aria-label={ariaLabel}
        onChange={(e) => handleManualChange(e.target.value)}
        onFocus={() => {
          if (!disabled) setOpen(true);
        }}
        className="h-10 w-full rounded-xl border border-ink/[0.14] bg-canvas-subtle px-3 pr-14 text-base tabular-nums text-ink placeholder:text-ink-muted transition-colors focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/25 disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm"
      />
      <div className="absolute right-1.5 flex items-center gap-0.5">
        {clearable && value && !disabled && (
          <button
            type="button"
            onClick={() => {
              setTextValue("");
              onChange("");
            }}
            aria-label={labels?.clearTime ?? (isItalian ? "Cancella ora" : "Clear time")}
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-ink/[0.08] hover:text-ink"
          >
            <XIcon className="h-3.5 w-3.5" />
          </button>
        )}
        <button
          type="button"
          disabled={disabled}
          onClick={() => setOpen((prev) => !prev)}
          aria-label={labels?.pickTime ?? (isItalian ? "Seleziona ora" : "Pick time")}
          aria-expanded={open}
          className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-secondary transition-colors hover:bg-ink/[0.08] hover:text-ink disabled:opacity-50"
        >
          <ClockIcon className="h-4 w-4" />
        </button>
      </div>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label={
              ariaLabel ?? labels?.timePicker ?? (isItalian ? "Selettore orario" : "Time picker")
            }
            style={{ top: coords.top, left: coords.left }}
            className="fixed z-[120] w-[216px] rounded-2xl border border-ink/[0.14] bg-surface p-3 shadow-2xl"
          >
            <div className="mb-1.5 grid grid-cols-2 gap-2 text-center text-[11px] font-medium text-ink-muted">
              <span>{labels?.hour ?? (isItalian ? "Ore" : "Hour")}</span>
              <span>{labels?.minute ?? (isItalian ? "Min" : "Min")}</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="max-h-44 space-y-0.5 overflow-y-auto pr-1">
                {HOURS_24.map((hh) => (
                  <button
                    key={hh}
                    type="button"
                    onClick={() => applyParts(hh, value ? selectedMinute : "00")}
                    className={cn(
                      "flex h-7 w-full items-center justify-center rounded-lg text-xs tabular-nums transition-colors",
                      value && selectedHour === hh
                        ? "bg-accent font-semibold text-accent-ink"
                        : "text-ink hover:bg-ink/[0.08]",
                    )}
                  >
                    {hh}
                  </button>
                ))}
              </div>
              <div className="max-h-44 space-y-0.5 overflow-y-auto pr-1">
                {MINUTES_60.map((mm) => (
                  <button
                    key={mm}
                    type="button"
                    onClick={() => applyParts(value ? selectedHour : "20", mm)}
                    className={cn(
                      "flex h-7 w-full items-center justify-center rounded-lg text-xs tabular-nums transition-colors",
                      value && selectedMinute === mm
                        ? "bg-accent font-semibold text-accent-ink"
                        : "text-ink hover:bg-ink/[0.08]",
                    )}
                  >
                    {mm}
                  </button>
                ))}
              </div>
            </div>
            <div className="mt-2.5 flex items-center justify-between border-t border-ink/[0.08] pt-2">
              <button
                type="button"
                onClick={setNow}
                className="rounded-lg px-2 py-1 text-xs font-medium text-accent transition-colors hover:bg-accent/10"
              >
                {labels?.now ?? (isItalian ? "Adesso" : "Now")}
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg px-2 py-1 text-xs text-ink-muted transition-colors hover:bg-ink/[0.06] hover:text-ink"
              >
                {labels?.close ?? (isItalian ? "Chiudi" : "Close")}
              </button>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

export interface DateTimePickerProps {
  id?: string;
  /** Combined local ISO string: `YYYY-MM-DDTHH:MM` or empty string */
  value: string;
  onChange: (dateTimeLocal: string) => void;
  min?: string;
  max?: string;
  locale?: string;
  labels?: Partial<DatePickerLabels>;
  disabled?: boolean;
  "aria-label"?: string;
  className?: string;
}

/**
 * Oryven Design-System DateTimePicker (#156).
 * Combines custom DatePicker + TimePicker while preserving the standard `YYYY-MM-DDTHH:MM` contract.
 */
export function DateTimePicker({
  id,
  value,
  onChange,
  min,
  max,
  locale = "en",
  labels,
  disabled = false,
  "aria-label": ariaLabel,
  className,
}: DateTimePickerProps) {
  const [datePart = "", timePart = ""] = value ? value.split("T") : ["", ""];
  const safeTime = timePart.slice(0, 5);

  const handleDateChange = (nextDate: string) => {
    if (!nextDate) {
      onChange("");
      return;
    }
    onChange(`${nextDate}T${safeTime || "20:00"}`);
  };

  const handleTimeChange = (nextTime: string) => {
    const baseDate = datePart || todayIso();
    if (!nextTime) {
      onChange(datePart ? `${datePart}T00:00` : "");
      return;
    }
    onChange(`${baseDate}T${nextTime}`);
  };

  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)}>
      <DatePicker
        id={id}
        value={datePart}
        onChange={handleDateChange}
        min={min?.slice(0, 10)}
        max={max?.slice(0, 10)}
        locale={locale}
        labels={labels}
        disabled={disabled}
        aria-label={ariaLabel}
        className="w-40"
      />
      <TimePicker
        value={safeTime}
        onChange={handleTimeChange}
        locale={locale}
        labels={labels}
        disabled={disabled}
        clearable={false}
        aria-label={ariaLabel ? `${ariaLabel} (time)` : undefined}
        className="w-28"
      />
    </div>
  );
}
