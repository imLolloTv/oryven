import { Avatar, Button } from "@oryven/ui";
import { Bell, CheckCheck } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../contexts/AuthContext.tsx";
import { useI18n } from "../../i18n/I18nContext.tsx";
import { useRealtimeRefresh } from "../../realtime/RealtimeContext.tsx";

interface InboxNotification {
  id: string;
  type: string;
  title: string;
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

export function NotificationBell() {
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
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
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

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-label={t("notificationsInbox.ariaLabel")}
        onClick={handleToggle}
        className="relative inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-ink/[0.08] bg-surface text-ink-secondary transition-colors hover:border-accent/35 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-bold text-accent-ink">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-10 z-50 w-80 overflow-hidden rounded-xl border border-ink/[0.12] bg-surface-elevated shadow-2xl">
          <div className="flex items-center justify-between border-b border-ink/[0.08] px-3.5 py-2.5">
            <span className="text-xs font-semibold text-ink">{t("notificationsInbox.title")}</span>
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
          </div>
          <div className="max-h-96 overflow-y-auto divide-y divide-ink/[0.06]">
            {loading && items.length === 0 ? (
              <p className="p-4 text-center text-xs text-ink-muted">
                {t("notificationsInbox.loading")}
              </p>
            ) : items.length === 0 ? (
              <p className="p-6 text-center text-xs text-ink-muted">
                {t("notificationsInbox.empty")}
              </p>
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
                      <p className="text-xs font-medium text-ink">{item.title}</p>
                      {item.body && (
                        <p className="mt-0.5 line-clamp-2 text-[11px] text-ink-secondary">
                          {item.body}
                        </p>
                      )}
                      <p className="mt-1 text-[10px] text-ink-muted">
                        {formatDate(item.createdAt)}
                      </p>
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
        </div>
      )}
    </div>
  );
}
