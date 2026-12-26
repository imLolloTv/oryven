import type { CommunityMemberSummary } from "@oryven/shared";
import { Avatar, Button, Dialog, useToast } from "@oryven/ui";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../contexts/AuthContext.tsx";
import { useI18n } from "../../i18n/I18nContext.tsx";

export type RelationListType = "followers" | "following" | "friends";

export interface RelationListDialogProps {
  open: boolean;
  onClose: () => void;
  username: string;
  listType: RelationListType | null;
  isOwnProfile: boolean;
  onChanged?: () => void;
}

export function RelationListDialog({
  open,
  onClose,
  username,
  listType,
  isOwnProfile,
  onChanged,
}: RelationListDialogProps) {
  const { user } = useAuth();
  const { t } = useI18n();
  const { notify } = useToast();

  const [items, setItems] = useState<CommunityMemberSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadList = useCallback(async () => {
    if (!open || !listType || !username) return;
    setLoading(true);
    try {
      const res = await fetch(
        `/api/v1/community/profiles/${encodeURIComponent(username)}/${listType}?pageSize=50`,
        { credentials: "include" },
      );
      if (res.ok) {
        const data = (await res.json()) as { items?: CommunityMemberSummary[] };
        setItems(data.items ?? []);
      } else {
        setItems([]);
      }
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [open, listType, username]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const title =
    listType === "followers"
      ? t("profile.followers")
      : listType === "following"
        ? t("profile.following")
        : t("profile.friends");

  const handleRemoveFollower = async (member: CommunityMemberSummary) => {
    setBusyId(member.id);
    try {
      const res = await fetch(`/api/v1/community/followers/${encodeURIComponent(member.id)}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (res.ok) {
        setItems((prev) => prev.filter((it) => it.id !== member.id));
        onChanged?.();
        notify(`@${member.username}`, "info");
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleFollow = async (member: CommunityMemberSummary) => {
    setBusyId(member.id);
    try {
      const isCurrently = member.isFollowing || member.followPending;
      const res = await fetch(`/api/v1/community/users/${encodeURIComponent(member.id)}/follow`, {
        method: isCurrently ? "DELETE" : "POST",
        credentials: "include",
      });
      if (res.ok) {
        if (isOwnProfile && listType === "following" && isCurrently) {
          setItems((prev) => prev.filter((it) => it.id !== member.id));
        } else {
          await loadList();
        }
        onChanged?.();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleUnfriend = async (member: CommunityMemberSummary) => {
    setBusyId(member.id);
    try {
      const res = await fetch(`/api/v1/community/users/${encodeURIComponent(member.id)}/friend`, {
        method: "DELETE",
        credentials: "include",
      });
      if (res.ok) {
        setItems((prev) => prev.filter((it) => it.id !== member.id));
        onChanged?.();
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Dialog open={open && listType !== null} onClose={onClose} title={title}>
      <div className="max-h-[65dvh] space-y-2 overflow-y-auto pr-1">
        {loading ? (
          <p className="py-6 text-center text-sm text-ink-muted">{t("common.loading")}</p>
        ) : items.length === 0 ? (
          <p className="py-6 text-center text-sm text-ink-muted">—</p>
        ) : (
          items.map((member) => {
            const isMe = user?.id === member.id;
            return (
              <div
                key={member.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-ink/[0.08] bg-surface-elevated/50 px-3 py-2.5"
              >
                <Link
                  to={`/u/${encodeURIComponent(member.username)}`}
                  onClick={onClose}
                  className="flex min-w-0 flex-1 items-center gap-2.5 hover:text-accent"
                >
                  <Avatar
                    src={member.avatarUrl ?? undefined}
                    name={member.displayName ?? member.username}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-ink">
                      {member.displayName ?? member.username}
                    </p>
                    <p className="truncate text-xs text-ink-muted">@{member.username}</p>
                  </div>
                </Link>

                {!isMe && (
                  <div className="flex shrink-0 items-center gap-1.5">
                    {isOwnProfile && listType === "followers" ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={busyId === member.id}
                        onClick={() => void handleRemoveFollower(member)}
                      >
                        {t("common.remove")}
                      </Button>
                    ) : isOwnProfile && listType === "friends" ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={busyId === member.id}
                        onClick={() => void handleUnfriend(member)}
                      >
                        {t("common.remove")}
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        variant={
                          member.isFollowing || member.followPending ? "secondary" : "primary"
                        }
                        disabled={busyId === member.id}
                        onClick={() => void handleToggleFollow(member)}
                      >
                        {member.isFollowing
                          ? t("profile.following")
                          : member.followPending
                            ? t("profile.requestedBtn")
                            : t("profile.followBtn")}
                      </Button>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </Dialog>
  );
}
