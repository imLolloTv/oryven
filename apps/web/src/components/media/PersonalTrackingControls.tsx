import type { LibraryStatus } from "@oryven/shared";
import { Button, cn, Textarea } from "@oryven/ui";
import {
  Ban,
  BookmarkCheck,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  PauseCircle,
  PlayCircle,
  Star,
  StickyNote,
  Trash2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useI18n } from "../../i18n/I18nContext.tsx";

type QuickStatusI18nKey =
  "common.inProgress" | "common.completed" | "common.onHold" | "common.dropped" | "common.planned";

const QUICK_STATUS_ITEMS: Array<{
  value: LibraryStatus;
  i18nKey: QuickStatusI18nKey;
  toneClass: string;
  Icon: typeof Clock;
}> = [
  {
    value: "in_progress",
    i18nKey: "common.inProgress",
    toneClass: "text-state-sky",
    Icon: PlayCircle,
  },
  {
    value: "completed",
    i18nKey: "common.completed",
    toneClass: "text-state-emerald",
    Icon: CheckCircle2,
  },
  { value: "paused", i18nKey: "common.onHold", toneClass: "text-state-amber", Icon: PauseCircle },
  { value: "dropped", i18nKey: "common.dropped", toneClass: "text-state-crimson-soft", Icon: Ban },
  {
    value: "planned",
    i18nKey: "common.planned",
    toneClass: "text-ink-secondary",
    Icon: BookmarkCheck,
  },
];

export interface QuickStatusMenuProps {
  currentStatus: LibraryStatus | null;
  disabled?: boolean;
  onSelectStatus: (next: LibraryStatus) => Promise<void>;
  onRemoveFromLibrary?: () => Promise<void>;
}

/**
 * Hero action menu for 1-click status changes (including immediate On Hold / Dropped)
 * without scrolling to a form or clicking Save.
 */
export function QuickStatusMenu({
  currentStatus,
  disabled,
  onSelectStatus,
  onRemoveFromLibrary,
}: QuickStatusMenuProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    maxHeight: number;
  } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const updatePosition = useCallback(() => {
    const anchor = containerRef.current;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const menuWidth = menuRef.current?.offsetWidth ?? 216;
    const gap = 6;
    const margin = 8;
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;

    const left = Math.max(margin, Math.min(rect.left, viewportW - menuWidth - margin));
    const spaceBelow = viewportH - rect.bottom - gap - margin;
    const spaceAbove = rect.top - gap - margin;
    const openUpward = spaceBelow < 240 && spaceAbove > spaceBelow;

    if (openUpward) {
      setCoords({
        bottom: viewportH - rect.top + gap,
        left,
        maxHeight: Math.max(140, Math.min(340, spaceAbove)),
      });
    } else {
      setCoords({
        top: rect.bottom + gap,
        left,
        maxHeight: Math.max(140, Math.min(340, spaceBelow)),
      });
    }
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const rafId = window.requestAnimationFrame(() => updatePosition());

    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (target && !containerRef.current?.contains(target) && !menuRef.current?.contains(target)) {
        setOpen(false);
      }
    };
    const onScroll = (e: Event) => {
      const target = e.target as Node | null;
      if (target && menuRef.current?.contains(target)) return;
      updatePosition();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.cancelAnimationFrame(rafId);
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open, updatePosition]);

  const activeItem = QUICK_STATUS_ITEMS.find((item) => item.value === currentStatus);
  const ActiveIcon = activeItem?.Icon ?? Clock;

  return (
    <div ref={containerRef} className="relative inline-flex">
      <Button
        ref={triggerRef}
        type="button"
        variant={currentStatus === "dropped" || currentStatus === "paused" ? "subtle" : "secondary"}
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
      >
        <ActiveIcon className={cn("h-4 w-4", activeItem?.toneClass ?? "text-ink-secondary")} />
        <span>{activeItem ? t(activeItem.i18nKey) : t("common.status")}</span>
        <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")} />
      </Button>

      {open &&
        coords &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            style={{
              position: "fixed",
              top: coords.top,
              bottom: coords.bottom,
              left: coords.left,
              maxHeight: coords.maxHeight,
              maxWidth: "calc(100vw - 16px)",
            }}
            className="animate-scale-in z-[80] w-56 overflow-y-auto overscroll-contain rounded-xl border border-ink/[0.12] bg-surface p-1.5 shadow-[0_18px_48px_rgba(0,0,0,0.72)]"
          >
            <div className="px-2.5 py-1 text-[11px] font-medium text-ink-muted">
              {t("detail.quickStatusTitle")}
            </div>
            {QUICK_STATUS_ITEMS.map(({ value, i18nKey, toneClass, Icon }) => {
              const isSelected = currentStatus === value;
              return (
                <button
                  key={value}
                  type="button"
                  role="menuitemradio"
                  aria-checked={isSelected}
                  disabled={disabled}
                  onClick={() => {
                    setOpen(false);
                    void onSelectStatus(value);
                  }}
                  className={cn(
                    "flex min-h-10 sm:min-h-9 w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                    isSelected
                      ? "bg-ink/[0.1] text-ink"
                      : "text-ink-subtle hover:bg-ink/[0.06] hover:text-ink",
                  )}
                >
                  <span className="inline-flex items-center gap-2">
                    <Icon className={cn("h-3.5 w-3.5", toneClass)} />
                    {t(i18nKey)}
                  </span>
                  {isSelected && <Check className="h-3.5 w-3.5 text-ink" />}
                </button>
              );
            })}

            {currentStatus && onRemoveFromLibrary && (
              <>
                <div className="my-1 border-t border-ink/[0.08]" />
                <button
                  type="button"
                  role="menuitem"
                  disabled={disabled}
                  onClick={() => {
                    setOpen(false);
                    void onRemoveFromLibrary();
                  }}
                  className="flex min-h-10 sm:min-h-9 w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-state-crimson-soft transition-colors hover:bg-state-crimson/12 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {t("detail.removeFromLibrary")}
                </button>
              </>
            )}
          </div>,
          document.body,
        )}
    </div>
  );
}

export interface CompactPersonalControlsProps {
  rating: number | null;
  notes: string;
  disabled?: boolean;
  onSaveRating: (rating: number | null) => Promise<void>;
  onSaveNotes: (notes: string | null) => Promise<void>;
  contextualSlot?: React.ReactNode;
}

/**
 * Lightweight, auto-saving replacement for the monolithic Personal Tracking form:
 * - Compact inline 1–10 rating selector with instant autosave
 * - Optional contextual slot (e.g. playback progress when in_progress/paused)
 * - Discreet collapsible private notes with autosave on blur
 */
export function CompactPersonalControls({
  rating,
  notes,
  disabled,
  onSaveRating,
  onSaveNotes,
  contextualSlot,
}: CompactPersonalControlsProps) {
  const { t, formatNumber } = useI18n();
  const [notesOpen, setNotesOpen] = useState(false);
  const [draftNotes, setDraftNotes] = useState(notes);
  const [savingNotes, setSavingNotes] = useState(false);
  const [notesSaved, setNotesSaved] = useState(false);

  useEffect(() => {
    setDraftNotes(notes);
  }, [notes]);

  const commitNotes = async () => {
    const trimmed = draftNotes.trim();
    const normalized = trimmed ? trimmed : null;
    const prevNormalized = notes.trim() ? notes.trim() : null;
    if (normalized === prevNormalized) return;
    setSavingNotes(true);
    setNotesSaved(false);
    try {
      await onSaveNotes(normalized);
      setNotesSaved(true);
      window.setTimeout(() => setNotesSaved(false), 2000);
    } finally {
      setSavingNotes(false);
    }
  };

  const roundedRating = rating !== null ? Math.round(rating) : null;

  return (
    <div className="space-y-3 rounded-2xl border border-ink/[0.08] bg-surface/70 p-4">
      {/* Compact Inline Rating Row */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2 text-xs font-medium text-ink-subtle">
          <Star
            className={cn(
              "h-4 w-4",
              rating !== null ? "fill-state-amber text-state-amber" : "text-ink-muted",
            )}
          />
          <span>{t("detail.yourRating")}</span>
          {rating !== null && (
            <span className="font-semibold text-ink tabular-nums">
              {formatNumber(rating, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} / 10
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((val) => {
            const active = roundedRating === val;
            const filled = roundedRating !== null && val <= roundedRating;
            return (
              <button
                key={val}
                type="button"
                disabled={disabled}
                aria-label={`${val} / 10`}
                aria-pressed={active}
                onClick={() => void onSaveRating(active ? null : val)}
                className={cn(
                  "inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border text-xs font-medium tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:h-7 sm:w-7",
                  active
                    ? "border-state-amber/60 bg-state-amber/20 text-ink"
                    : filled
                      ? "border-ink/[0.12] bg-ink/[0.08] text-ink"
                      : "border-ink/[0.08] bg-canvas-subtle text-ink-secondary hover:border-ink/25 hover:text-ink",
                )}
              >
                {val}
              </button>
            );
          })}
          {rating !== null && (
            <button
              type="button"
              disabled={disabled}
              aria-label={t("detail.clearRating")}
              title={t("detail.clearRating")}
              onClick={() => void onSaveRating(null)}
              className="ml-0.5 inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-ink/[0.08] hover:text-ink sm:h-7 sm:w-7"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Optional contextual playback progress */}
      {contextualSlot && <div className="border-t border-ink/[0.06] pt-3">{contextualSlot}</div>}

      {/* Discreet collapsible Private Notes with autosave */}
      <div className="border-t border-ink/[0.06] pt-2.5">
        <button
          type="button"
          onClick={() => setNotesOpen((prev) => !prev)}
          className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg py-1 text-left text-xs text-ink-secondary transition-colors hover:text-ink"
        >
          <span className="inline-flex min-w-0 items-center gap-2">
            <StickyNote className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
            <span className="font-medium text-ink-subtle">{t("detail.privateNotes")}</span>
            {!notesOpen && notes.trim() && (
              <span className="truncate text-ink-muted">— {notes.trim()}</span>
            )}
          </span>
          <span className="inline-flex shrink-0 items-center gap-1.5 text-[11px] text-ink-muted">
            {savingNotes
              ? t("common.saving")
              : notesSaved
                ? t("settings.saved")
                : !notesOpen && !notes.trim()
                  ? t("detail.addNote")
                  : null}
            {notesOpen ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </span>
        </button>

        {notesOpen && (
          <div className="mt-2 space-y-1.5">
            <Textarea
              rows={3}
              maxLength={10000}
              value={draftNotes}
              disabled={disabled || savingNotes}
              onChange={(e) => setDraftNotes(e.target.value)}
              onBlur={() => void commitNotes()}
              placeholder={t("detail.privateNotesPlaceholder")}
            />
            <p className="text-[11px] text-ink-muted">{t("detail.privateNotesAutosaveHint")}</p>
          </div>
        )}
      </div>
    </div>
  );
}
