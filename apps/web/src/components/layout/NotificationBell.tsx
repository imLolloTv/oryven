import { Avatar, Button } from "@oryven/ui";
import { Bell, CheckCheck, X } from "lucide-react";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { useAuth } from "../../contexts/AuthContext.tsx";
import { useI18n } from "../../i18n/I18nContext.tsx";
import { useRealtimeRefresh } from "../../realtime/RealtimeContext.tsx";

interface InboxNotification {
  id: string;
  type: string;
  title: string;
  titleParams?: Record<string, string | number>;
  body: string | null;
  linkPath: string | null;
  readAt: string | null;
  createdAt: string;
  actor: {
    id: string;
    username: string;
    displayName: string | null;
    avatarUrl: string | null;
  } | null;
}

interface NotificationBellProps {
  variant?: "default" | "mobile-sheet";
  onNavigate?: () => void;
}

export function NotificationBell({ variant = "default", onNavigate }: NotificationBellProps) {
  const { user } = useAuth();
  const { t, formatDate } = useI18n();
  const [open, setOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [items, setItems] = useState<InboxNotification[]>([]);
  const [loading, setLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const fetchUnread = useCallback(async () => {
    if (!user) return;
    try {
      const res = await fetch("/api/v1/notifications/unread-count", { credentials: "include" });
      if (res.ok) {
        const data = (await res.json()) as { unreadCount?: number };
        setUnreadCount(Number(data.unreadCount ?? 0));
      }
    } catch {
      // Non-fatal
    }
  }, [user]);

  const fetchInbox = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const res = await fetch("/api/v1/notifications/inbox?pageSize=20", {
        credentials: "include",
      });
      if (res.ok) {
        const data = (await res.json()) as {
          items?: InboxNotification[];
          unreadCount?: number;
        };
        setItems(data.items ?? []);
        setUnreadCount(Number(data.unreadCount ?? 0));
      }
    } catch {
      // Non-fatal
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void fetchUnread();
  }, [fetchUnread]);

  useRealtimeRefresh(
    ["notifications"],
    useCallback(() => {
      void fetchUnread();
      if (open) {
        void fetchInbox();
      }
    }, [fetchUnread, fetchInbox, open]),
    Boolean(user),
  );

  useEffect(() => {
    if (!open || variant !== "default") return;
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [open, variant]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open]);

  if (!user) return null;

  const handleToggle = () => {
    const next = !open;
    setOpen(next);
    if (next) {
      void fetchInbox();
    }
  };

  const handleMarkAllRead = async () => {
    try {
      const res = await fetch("/api/v1/notifications/read-all", {
        method: "POST",
        credentials: "include",
      });
      if (res.ok) {
        const nowIso = new Date().toISOString();
        setUnreadCount(0);
        setItems((prev) => prev.map((it) => ({ ...it, readAt: it.readAt ?? nowIso })));
      }
    } catch {
      // ignore
    }
  };

  const handleMarkRead = async (id: string) => {
    try {
      await fetch(`/api/v1/notifications/${encodeURIComponent(id)}/read`, {
        method: "POST",
        credentials: "include",
      });
      setItems((prev) =>
        prev.map((it) => (it.id === id ? { ...it, readAt: new Date().toISOString() } : it)),
      );
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch {
      // ignore
    }
  };

  const renderNotificationTitle = (item: InboxNotification): string => {
    const actorParam = item.titleParams?.actor;
    const actor =
      actorParam !== undefined && String(actorParam).trim().length > 0
        ? String(actorParam)
        : item.actor
          ? `@${item.actor.username}`
          : "";
    switch (item.type) {
      case "follow":
        return actor ? t("notificationsInbox.typeFollow", { actor }) : item.title;
      case "follow_request":
        return actor ? t("notificationsInbox.typeFollowRequest", { actor }) : item.title;
      case "follow_accepted":
        return actor ? t("notificationsInbox.typeFollowAccepted", { actor }) : item.title;
      case "friend_request":
        return actor ? t("notificationsInbox.typeFriendRequest", { actor }) : item.title;
      case "friend_accepted":
        return actor ? t("notificationsInbox.typeFriendAccepted", { actor }) : item.title;
      case "review_comment":
        return actor ? t("notificationsInbox.typeReviewComment", { actor }) : item.title;
      case "review_reaction":
        return actor ? t("notificationsInbox.typeReviewReaction", { actor }) : item.title;
      case "collaborator_added":
        return actor ? t("notificationsInbox.typeCollaboratorAdded", { actor }) : item.title;
      case "moderation_action":
        return t("notificationsInbox.typeModerationAction");
      case "appeal_resolved":
        return t("notificationsInbox.typeAppealResolved");
      case "media_reminder": {
        const titleParam = item.titleParams?.title;
        return titleParam
          ? t("notificationsInbox.typeMediaReminder", { title: String(titleParam) })
          : item.title;
      }
      default:
        return item.title;
    }
  };

  const isMobileSheet = variant === "mobile-sheet";

  const panelContent = (
    <>
      <div className="flex items-center justify-between border-b border-ink/[0.08] px-3.5 py-2.5">
        <span className="text-xs font-semibold text-ink">{t("notificationsInbox.title")}</span>
        <div className="flex items-center gap-1">
          {unreadCount > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => void handleMarkAllRead()}
              className="h-6 px-2 text-[11px]"
            >
              <CheckCheck className="h-3 w-3" />
              {t("notificationsInbox.markAllRead")}
            </Button>
          )}
          {isMobileSheet && (
            <button
              type="button"
              aria-label={t("nav.close")}
              onClick={() => setOpen(false)}
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
      <div
        className={`${isMobileSheet ? "max-h-[65dvh]" : "max-h-96"} divide-y divide-ink/[0.06] overflow-y-auto`}
      >
        {loading && items.length === 0 ? (
          <p className="p-4 text-center text-xs text-ink-muted">
            {t("notificationsInbox.loading")}
          </p>
        ) : items.length === 0 ? (
          <p className="p-6 text-center text-xs text-ink-muted">{t("notificationsInbox.empty")}</p>
        ) : (
          items.map((item) => {
            const body = (
              <div
                key={item.id}
                className={`flex items-start gap-2.5 px-3.5 py-2.5 text-left transition-colors hover:bg-surface-hover ${
                  item.readAt ? "opacity-75" : "bg-accent/[0.06]"
                }`}
              >
                {item.actor && (
                  <Avatar
                    src={item.actor.avatarUrl ?? undefined}
                    name={item.actor.displayName ?? item.actor.username}
                    size="sm"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-ink">{renderNotificationTitle(item)}</p>
                  {item.body && (
                    <p className="mt-0.5 line-clamp-2 text-[11px] text-ink-secondary">
                      {item.body}
                    </p>
                  )}
                  <p className="mt-1 text-[10px] text-ink-muted">{formatDate(item.createdAt)}</p>
                </div>
              </div>
            );

            return item.linkPath ? (
              <Link
                key={item.id}
                to={item.linkPath}
                onClick={() => {
                  if (!item.readAt) void handleMarkRead(item.id);
                  setOpen(false);
                  onNavigate?.();
                }}
                className="block"
              >
                {body}
              </Link>
            ) : (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (!item.readAt) void handleMarkRead(item.id);
                }}
                className="block w-full"
              >
                {body}
              </button>
            );
          })
        )}
      </div>
    </>
  );

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-label={t("notificationsInbox.ariaLabel")}
        onClick={handleToggle}
        className={
          isMobileSheet
            ? "relative inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-ink/[0.09] bg-surface text-ink-secondary transition-colors hover:border-ink/[0.2] hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            : "relative inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-ink/[0.08] bg-surface text-ink-secondary transition-colors hover:border-accent/35 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        }
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span
            className={`absolute flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-bold text-accent-ink ${
              isMobileSheet ? "-right-0.5 -top-0.5" : "-right-1 -top-1"
            }`}
          >
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {isMobileSheet
        ? typeof document !== "undefined" &&
          createPortal(
            <AnimatePresence>
              {open && (
                <m.div
                  key="mobile-notifications-sheet"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.24, ease: [0.19, 1, 0.22, 1] }}
                  className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-4"
                  style={{ paddingTop: "max(1rem, env(safe-area-inset-top, 1rem))" }}
                >
                  <button
                    type="button"
                    aria-label={t("nav.close")}
                    onClick={() => setOpen(false)}
                    className="fixed inset-0 bg-black/60 backdrop-blur-[3px]"
                  />
                  <m.div
                    initial={{ y: 48, opacity: 0.4 }}
                    animate={{ y: 0, opacity: 1 }}
                    exit={{ y: 48, opacity: 0 }}
                    transition={{ duration: 0.32, ease: [0.19, 1, 0.22, 1] }}
                    className="oryven-glass-panel relative z-10 flex max-h-[82dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-[28px] border-b-0 shadow-2xl sm:rounded-2xl sm:border-b"
                    style={{ paddingBottom: "calc(1.25rem + env(safe-area-inset-bottom, 0px))" }}
                  >
                    <div
                      className="mx-auto mt-3 mb-1 h-1 w-9 shrink-0 rounded-full bg-ink/[0.18] sm:hidden"
                      aria-hidden="true"
                    />
                    {panelContent}
                  </m.div>
                </m.div>
              )}
            </AnimatePresence>,
            document.body,
          )
        : open && (
            <div className="absolute right-0 top-10 z-50 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-ink/[0.12] bg-surface-elevated shadow-2xl">
              {panelContent}
            </div>
          )}
    </div>
  );
}
