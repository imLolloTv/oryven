import { OryvenApiError } from "@oryven/api-client";
import type { CommunityProfileResponse } from "@oryven/shared";
import {
  Avatar,
  Badge,
  Button,
  buttonVariants,
  Card,
  CardContent,
  DropdownItem,
  DropdownMenu,
  DropdownSeparator,
  EmptyState,
  Skeleton,
  Tabs,
  useToast,
} from "@oryven/ui";
import {
  ArrowLeft,
  Ban,
  Clock,
  Crown,
  EyeOff,
  Flag,
  FolderHeart,
  Library,
  Lock,
  MessageSquare,
  MoreHorizontal,
  Settings,
  ShieldCheck,
  Star,
  UserCheck,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  RelationListDialog,
  type RelationListType,
} from "../components/community/RelationListDialog.tsx";
import { ReportDialog } from "../components/community/ReportDialog.tsx";
import { useAuth } from "../contexts/AuthContext.tsx";
import { useDocumentTitle } from "../hooks/useDocumentTitle.ts";
import { useI18n } from "../i18n/I18nContext.tsx";
import { apiClient } from "../lib/api.ts";
import { formatDisplayDate, LIBRARY_STATUS_I18N_KEY, mediaDetailPath } from "../lib/media.ts";

type PublicProfileTab = "library" | "activity" | "reviews" | "collections";

export function PublicProfilePage() {
  const { username } = useParams<{ username: string }>();
  const { user, markSessionExpired } = useAuth();
  const { t } = useI18n();
  const { notify } = useToast();

  const [profile, setProfile] = useState<CommunityProfileResponse | null>(null);
  useDocumentTitle(
    profile?.member.displayName
      ? `${profile.member.displayName} (@${profile.member.username})`
      : username
        ? `@${username}`
        : undefined,
  );
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<PublicProfileTab>("library");
  const [revealedSpoilers, setRevealedSpoilers] = useState<Record<string, boolean>>({});
  const [relationListType, setRelationListType] = useState<RelationListType | null>(null);

  const loadProfile = useCallback(async () => {
    if (!username) return;
    setLoading(true);
    setNotFound(false);
    setError(null);
    try {
      const res = await apiClient.getCommunityProfile(username);
      setProfile(res);
    } catch (err) {
      if (err instanceof OryvenApiError) {
        if (err.status === 401) {
          markSessionExpired();
          return;
        }
        if (err.status === 404) {
          setNotFound(true);
          return;
        }
      }
      setError(err instanceof Error ? err.message : t("profile.loadFailed"));
    } finally {
      setLoading(false);
    }
  }, [username, markSessionExpired, t]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const runRelationAction = async (action: () => Promise<void>, message: string) => {
    setBusyAction(true);
    try {
      await action();
      notify(message, "success");
      await loadProfile();
    } catch (err) {
      notify(err instanceof Error ? err.message : t("profile.actionFailed"), "error");
    } finally {
      setBusyAction(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl space-y-5">
        <Skeleton className="h-40 w-full rounded-xl" />
        <Skeleton className="h-32 w-full rounded-xl" />
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="mx-auto max-w-3xl py-8">
        <EmptyState
          icon={<Lock className="h-5 w-5" />}
          title={t("profile.unavailableTitle")}
          description={t("profile.unavailableDesc")}
          action={
            <Link to="/community" className={buttonVariants({ variant: "secondary", size: "sm" })}>
              <ArrowLeft className="h-3.5 w-3.5" />
              {t("profile.backToCommunity")}
            </Link>
          }
        />
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <div
          role="alert"
          className="rounded-xl border border-state-crimson/35 bg-state-crimson/10 p-4 text-sm text-state-crimson-pale"
        >
          {error ?? t("profile.unableToDisplay")}
        </div>
        <Link to="/community" className={buttonVariants({ variant: "secondary", size: "sm" })}>
          <ArrowLeft className="h-3.5 w-3.5" />
          {t("profile.backToCommunity")}
        </Link>
      </div>
    );
  }

  const { member, stats, visibleSections } = profile;
  const isSelf = user?.id === member.id;
  const memberRole = member.role ?? (isSelf ? user?.role : undefined);
  const displayName = member.displayName ?? member.username;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {!isSelf && (
        <div>
          <Link
            to="/community"
            className="inline-flex min-h-9 items-center gap-1.5 text-xs font-medium text-ink-secondary transition-colors hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {t("profile.backToCommunity")}
          </Link>
        </div>
      )}

      {/* Member Hero */}
      <Card
        elevated
        className={
          memberRole === "OWNER"
            ? "relative overflow-hidden border-accent/25"
            : memberRole === "ADMIN"
              ? "relative overflow-hidden border-state-sky/25"
              : undefined
        }
      >
        {memberRole === "OWNER" && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-20 -left-16 h-56 w-56 rounded-full bg-accent/12 blur-3xl"
          />
        )}
        {memberRole === "ADMIN" && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-20 -left-16 h-56 w-56 rounded-full bg-state-sky/12 blur-3xl"
          />
        )}
        <CardContent className="relative flex flex-col justify-between gap-6 pt-6 sm:flex-row sm:items-center">
          <div className="flex items-start gap-4">
            <div className="relative shrink-0">
              <Avatar
                src={member.avatarUrl}
                name={displayName}
                size="xl"
                className={
                  memberRole === "OWNER"
                    ? "ring-2 ring-accent/65 ring-offset-2 ring-offset-surface shadow-[0_0_24px_-4px_rgba(229,160,13,0.5)]"
                    : memberRole === "ADMIN"
                      ? "ring-2 ring-state-sky/60 ring-offset-2 ring-offset-surface shadow-[0_0_22px_-4px_rgba(123,167,217,0.45)]"
                      : undefined
                }
              />
              {memberRole === "OWNER" && (
                <span
                  aria-hidden="true"
                  className="absolute -right-1 -bottom-1 flex h-6 w-6 items-center justify-center rounded-full border border-accent-hover/70 bg-gradient-to-br from-accent-hover via-accent to-accent-active text-accent-ink shadow-[0_2px_10px_rgba(229,160,13,0.55)]"
                >
                  <Crown className="h-3.5 w-3.5 stroke-[2.25]" />
                </span>
              )}
              {memberRole === "ADMIN" && (
                <span
                  aria-hidden="true"
                  className="absolute -right-1 -bottom-1 flex h-6 w-6 items-center justify-center rounded-full border border-state-sky-soft/70 bg-gradient-to-br from-state-sky-soft via-state-sky to-[#4d79ad] text-canvas shadow-[0_2px_10px_rgba(123,167,217,0.5)]"
                >
                  <ShieldCheck className="h-3.5 w-3.5 stroke-[2.25]" />
                </span>
              )}
            </div>
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="truncate text-2xl font-semibold tracking-tight text-ink">
                  {displayName}
                </h1>
                {memberRole === "OWNER" && (
                  <span className="role-pill role-pill-owner inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-state-amber-soft">
                    <Crown
                      className="h-3 w-3 shrink-0 text-accent-hover drop-shadow-[0_0_6px_rgba(242,182,50,0.65)]"
                      aria-hidden="true"
                    />
                    <span>{t("profile.ownerBadge")}</span>
                  </span>
                )}
                {memberRole === "ADMIN" && (
                  <span className="role-pill role-pill-admin inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-state-sky-soft">
                    <ShieldCheck
                      className="h-3 w-3 shrink-0 text-state-sky-soft drop-shadow-[0_0_6px_rgba(169,199,234,0.6)]"
                      aria-hidden="true"
                    />
                    <span>{t("profile.adminBadge")}</span>
                  </span>
                )}
                {member.isFriend && <Badge variant="success">{t("profile.friendBadge")}</Badge>}
                {member.isMuted && <Badge variant="warning">{t("profile.mutedBadge")}</Badge>}
              </div>
              <p className="text-sm text-ink-secondary">@{member.username}</p>
              {member.bio && (
                <p className="max-w-xl text-sm leading-relaxed text-ink-subtle">{member.bio}</p>
              )}

              <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-ink-secondary tabular-nums">
                <button
                  type="button"
                  onClick={() => setRelationListType("followers")}
                  className="cursor-pointer transition-colors hover:text-ink hover:underline"
                >
                  <strong className="text-ink">{stats.followersCount}</strong>{" "}
                  {t("profile.followersLabel")}
                </button>
                <button
                  type="button"
                  onClick={() => setRelationListType("following")}
                  className="cursor-pointer transition-colors hover:text-ink hover:underline"
                >
                  <strong className="text-ink">{stats.followingCount}</strong>{" "}
                  {t("profile.followingLabel")}
                </button>
                <button
                  type="button"
                  onClick={() => setRelationListType("friends")}
                  className="cursor-pointer transition-colors hover:text-ink hover:underline"
                >
                  <strong className="text-ink">{stats.friendsCount}</strong>{" "}
                  {t("profile.friendsLabel")}
                </button>
                {visibleSections.library && (
                  <span>
                    <strong className="text-ink">{stats.libraryCount}</strong>{" "}
                    {t("profile.inLibraryLabel")}
                  </span>
                )}
                {visibleSections.activity && (
                  <span>
                    <strong className="text-ink">{stats.watchesCount}</strong>{" "}
                    {t("profile.watchesLabel")}
                  </span>
                )}
                {visibleSections.reviews && (
                  <span>
                    <strong className="text-ink">{stats.reviewsCount}</strong>{" "}
                    {t("profile.reviewsLabel")}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isSelf ? (
              <Link to="/settings" className={buttonVariants({ variant: "secondary", size: "sm" })}>
                <Settings className="h-3.5 w-3.5" />
                {t("profile.editProfile")}
              </Link>
            ) : (
              <>
                <Button
                  size="sm"
                  variant={member.isFollowing ? "subtle" : "primary"}
                  disabled={busyAction}
                  onClick={() =>
                    void runRelationAction(
                      () =>
                        member.isFollowing
                          ? apiClient.unfollowUser(member.id)
                          : apiClient.followUser(member.id),
                      member.isFollowing
                        ? `Unfollowed @${member.username}.`
                        : `Followed @${member.username}.`,
                    )
                  }
                >
                  {member.isFollowing ? (
                    <>
                      <UserCheck className="h-3.5 w-3.5" />
                      {t("profile.followingBtn")}
                    </>
                  ) : (
                    <>
                      <UserPlus className="h-3.5 w-3.5" />
                      {member.followPending ? t("profile.requestedBtn") : t("profile.followBtn")}
                    </>
                  )}
                </Button>

                {!member.isFriend && (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busyAction || member.friendRequestPending}
                    onClick={() =>
                      void runRelationAction(
                        () => apiClient.requestFriend(member.id),
                        `Friend request sent to @${member.username}.`,
                      )
                    }
                  >
                    <Users className="h-3.5 w-3.5" />
                    {member.friendRequestPending
                      ? t("profile.requestSentBtn")
                      : t("profile.addFriendBtn")}
                  </Button>
                )}

                <DropdownMenu
                  align="right"
                  trigger={({ open, toggle }) => (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busyAction}
                      aria-haspopup="menu"
                      aria-expanded={open}
                      aria-label={t("community.moreActionsForAria", {
                        username: member.username,
                      })}
                      onClick={toggle}
                    >
                      <MoreHorizontal className="h-4 w-4" />
                    </Button>
                  )}
                >
                  {(close) => (
                    <>
                      <div className="px-3 py-1.5 text-[11px] text-ink-secondary">
                        {member.isMuted ? t("community.mutedHint") : t("community.muteHint")}
                      </div>
                      <DropdownItem
                        icon={
                          member.isMuted ? (
                            <Volume2 className="h-3.5 w-3.5" />
                          ) : (
                            <VolumeX className="h-3.5 w-3.5" />
                          )
                        }
                        onClick={() => {
                          close();
                          void runRelationAction(
                            () =>
                              member.isMuted
                                ? apiClient.unmuteUser(member.id)
                                : apiClient.muteUser(member.id),
                            member.isMuted
                              ? t("community.unmutedToast", { username: member.username })
                              : t("community.mutedToast", { username: member.username }),
                          );
                        }}
                      >
                        {member.isMuted
                          ? t("community.unmuteUserAction", { username: member.username })
                          : t("community.muteUserAction", { username: member.username })}
                      </DropdownItem>
                      <DropdownSeparator />
                      <DropdownItem
                        danger
                        icon={<Ban className="h-3.5 w-3.5" />}
                        onClick={() => {
                          close();
                          void runRelationAction(
                            () => apiClient.blockUser(member.id),
                            t("community.blockedToast", { username: member.username }),
                          );
                        }}
                      >
                        {t("community.blockUserAction", { username: member.username })}
                      </DropdownItem>
                      <DropdownItem
                        icon={<Flag className="h-3.5 w-3.5" />}
                        onClick={() => {
                          close();
                          setReportOpen(true);
                        }}
                      >
                        {t("profile.reportUserAction", { username: member.username })}
                      </DropdownItem>
                    </>
                  )}
                </DropdownMenu>
              </>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Profile Content Showcase (Privacy-Honoring) */}
      <div className="space-y-4">
        <Tabs
          ariaLabel={t("profile.publicProfileSectionsAria")}
          value={activeTab}
          onChange={setActiveTab}
          items={[
            {
              value: "library" as const,
              label: `${t("profile.tabLibraryHighlights")}${visibleSections.library ? ` (${profile.featuredLibrary.length})` : ""}`,
              icon: <Library className="h-3.5 w-3.5" />,
            },
            {
              value: "activity" as const,
              label: `${t("profile.tabRecentActivity")}${visibleSections.activity ? ` (${profile.recentActivity.length})` : ""}`,
              icon: <Clock className="h-3.5 w-3.5" />,
            },
            {
              value: "reviews" as const,
              label: `${t("profile.tabReviews")}${visibleSections.reviews ? ` (${profile.reviews.length})` : ""}`,
              icon: <MessageSquare className="h-3.5 w-3.5" />,
            },
            {
              value: "collections" as const,
              label: `${t("profile.tabCollections")}${visibleSections.lists ? ` (${profile.collections.length})` : ""}`,
              icon: <FolderHeart className="h-3.5 w-3.5" />,
            },
          ]}
        />

        {activeTab === "library" &&
          (!visibleSections.library ? (
            <EmptyState
              compact
              icon={<EyeOff className="h-5 w-5" />}
              title={t("profile.libraryPrivateTitle")}
              description={t("profile.libraryPrivateDesc", { username: member.username })}
            />
          ) : profile.featuredLibrary.length === 0 ? (
            <EmptyState
              compact
              icon={<Library className="h-5 w-5" />}
              title={t("profile.publicLibraryEmptyTitle")}
              description={t("profile.publicLibraryEmptyDesc", { username: member.username })}
            />
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
              {profile.featuredLibrary.map((entry) => (
                <Link
                  key={entry.id}
                  to={mediaDetailPath(entry.mediaItemId, entry.mediaType)}
                  className="group block overflow-hidden rounded-xl border border-ink/[0.08] bg-canvas-subtle transition-colors hover:border-ink/45"
                >
                  <div className="aspect-[2/3] w-full bg-surface-elevated">
                    {entry.posterUrl ? (
                      <img
                        src={entry.posterUrl}
                        alt={entry.title}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center text-xs text-ink-muted">
                        {t("profile.noPoster")}
                      </div>
                    )}
                  </div>
                  <div className="space-y-1 p-3">
                    <div className="truncate text-sm font-medium text-ink">{entry.title}</div>
                    <div className="flex items-center justify-between text-xs text-ink-secondary tabular-nums">
                      <span>
                        {entry.status in LIBRARY_STATUS_I18N_KEY
                          ? t(
                              LIBRARY_STATUS_I18N_KEY[
                                entry.status as keyof typeof LIBRARY_STATUS_I18N_KEY
                              ],
                            )
                          : entry.status.replace("_", " ")}
                      </span>
                      {entry.rating !== null && (
                        <span className="inline-flex items-center gap-1 text-ink">
                          <Star className="h-3 w-3 fill-current" />
                          {entry.rating}/10
                        </span>
                      )}
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          ))}

        {activeTab === "activity" &&
          (!visibleSections.activity ? (
            <EmptyState
              compact
              icon={<EyeOff className="h-5 w-5" />}
              title={t("profile.activityPrivateTitle")}
              description={t("profile.activityPrivateDesc", { username: member.username })}
            />
          ) : profile.recentActivity.length === 0 ? (
            <EmptyState
              compact
              icon={<Clock className="h-5 w-5" />}
              title={t("profile.publicActivityEmptyTitle")}
              description={t("profile.publicActivityEmptyDesc", { username: member.username })}
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {profile.recentActivity.map((act) => (
                <div
                  key={act.id}
                  className="flex items-start gap-3.5 rounded-xl border border-ink/[0.08] bg-canvas-subtle p-3.5 transition-colors hover:border-ink/[0.16]"
                >
                  <div className="h-18 w-12 shrink-0 overflow-hidden rounded-lg bg-surface-elevated">
                    {act.posterUrl ? (
                      <img
                        src={act.posterUrl}
                        alt={act.title}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center text-[10px] text-ink-muted">
                        —
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant={act.isRewatch ? "info" : "neutral"}>
                        {act.isRewatch ? t("profile.rewatchedLabel") : t("common.watched")}
                      </Badge>
                      <Badge variant="neutral">
                        {act.mediaType === "tv_show" ? t("common.tvShow") : t("common.movie")}
                      </Badge>
                      <span className="ml-auto text-[11px] text-ink-muted tabular-nums">
                        {act.watchedAt
                          ? formatDisplayDate(act.watchedAt)
                          : t("history.dateUnknown")}
                      </span>
                    </div>
                    <Link
                      to={mediaDetailPath(act.mediaItemId, act.mediaType)}
                      className="block truncate text-sm font-medium text-ink hover:text-accent-hover"
                    >
                      {act.title}
                    </Link>
                    {act.notes && (
                      <p className="line-clamp-2 text-xs text-ink-secondary">{act.notes}</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ))}

        {activeTab === "reviews" &&
          (!visibleSections.reviews ? (
            <EmptyState
              compact
              icon={<EyeOff className="h-5 w-5" />}
              title={t("profile.reviewsPrivateTitle")}
              description={t("profile.reviewsPrivateDesc", { username: member.username })}
            />
          ) : profile.reviews.length === 0 ? (
            <EmptyState
              compact
              icon={<MessageSquare className="h-5 w-5" />}
              title={t("profile.publicReviewsEmptyTitle")}
              description={t("profile.publicReviewsEmptyDesc", { username: member.username })}
            />
          ) : (
            <div className="space-y-3">
              {profile.reviews.map((rev) => {
                const spoilerHidden = rev.containsSpoilers && !revealedSpoilers[rev.id];
                return (
                  <Card key={rev.id}>
                    <CardContent className="flex items-start gap-4 pt-5">
                      <div className="h-20 w-14 shrink-0 overflow-hidden rounded-lg bg-surface-elevated">
                        {rev.posterUrl ? (
                          <img
                            src={rev.posterUrl}
                            alt={rev.title}
                            loading="lazy"
                            decoding="async"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full items-center justify-center text-[10px] text-ink-muted">
                            —
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Link
                            to={mediaDetailPath(rev.mediaItemId, rev.mediaType)}
                            className="truncate text-sm font-semibold text-ink hover:text-accent-hover"
                          >
                            {rev.title}
                          </Link>
                          <div className="flex items-center gap-2 text-xs text-ink-muted tabular-nums">
                            {rev.rating !== null && (
                              <Badge variant="neutral">★ {rev.rating}/10</Badge>
                            )}
                            <span>{formatDisplayDate(rev.createdAt)}</span>
                          </div>
                        </div>
                        {rev.body &&
                          (spoilerHidden ? (
                            <div className="flex items-center justify-between rounded-lg border border-state-amber/30 bg-state-amber/10 px-3 py-2 text-xs text-state-amber-soft">
                              <span>{t("profile.reviewContainsSpoilers")}</span>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() =>
                                  setRevealedSpoilers((prev) => ({ ...prev, [rev.id]: true }))
                                }
                              >
                                {t("profile.revealBtn")}
                              </Button>
                            </div>
                          ) : (
                            <p className="text-sm leading-relaxed text-ink-subtle">{rev.body}</p>
                          ))}
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          ))}

        {activeTab === "collections" &&
          (!visibleSections.lists ? (
            <EmptyState
              compact
              icon={<EyeOff className="h-5 w-5" />}
              title={t("profile.collectionsPrivateTitle")}
              description={t("profile.collectionsPrivateDesc", { username: member.username })}
            />
          ) : profile.collections.length === 0 ? (
            <EmptyState
              compact
              icon={<FolderHeart className="h-5 w-5" />}
              title={t("profile.publicCollectionsEmptyTitle")}
              description={t("profile.publicCollectionsEmptyDesc", { username: member.username })}
            />
          ) : (
            <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-3">
              {profile.collections.map((col) => (
                <Link
                  key={col.id}
                  to={`/collections/${col.id}`}
                  className="block rounded-xl border border-ink/[0.08] bg-canvas-subtle p-4 transition-colors hover:border-ink/40"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-ink">{col.name}</div>
                      {col.description && (
                        <p className="mt-1 line-clamp-2 text-xs text-ink-secondary">
                          {col.description}
                        </p>
                      )}
                    </div>
                    <Badge variant="neutral">
                      {t("collections.itemsCount", { count: col.itemCount })}
                    </Badge>
                  </div>
                </Link>
              ))}
            </div>
          ))}
      </div>
      <ReportDialog
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        targetType="user"
        targetId={member.id}
        targetLabel={`@${member.username}`}
      />
      <RelationListDialog
        open={relationListType !== null}
        onClose={() => setRelationListType(null)}
        username={member.username}
        listType={relationListType}
        isOwnProfile={user?.id === member.id}
        onChanged={() => void loadProfile()}
      />
    </div>
  );
}
