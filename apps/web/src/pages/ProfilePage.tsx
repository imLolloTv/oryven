import { OryvenApiError } from "@oryven/api-client";
import type {
  ActivityEntry,
  CollectionSummary,
  CommunityProfileResponse,
  LibraryEntry,
  ReviewItem,
  StatisticsOverviewResponse,
} from "@oryven/shared";
import {
  Avatar,
  Badge,
  buttonVariants,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Skeleton,
  Tabs,
} from "@oryven/ui";
import {
  Clock,
  ExternalLink,
  Film,
  Flame,
  FolderHeart,
  Library,
  MessageSquare,
  Settings,
  Star,
  Tv,
  Users,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext.tsx";
import { useI18n } from "../i18n/I18nContext.tsx";
import { apiClient } from "../lib/api.ts";
import { formatDisplayDate, mediaDetailPath } from "../lib/media.ts";

type ProfileSectionTab = "library" | "activity" | "collections" | "reviews";

function formatHours(minutes: number): string {
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round((minutes / 60) * 10) / 10;
  return `${hours}h`;
}

export function ProfilePage() {
  const { user, markSessionExpired } = useAuth();
  const { t } = useI18n();

  const [activeTab, setActiveTab] = useState<ProfileSectionTab>("library");
  const [loading, setLoading] = useState(true);
  const [communityProfile, setCommunityProfile] = useState<CommunityProfileResponse | null>(null);
  const [bio, setBio] = useState<string | null>(null);
  const [stats, setStats] = useState<StatisticsOverviewResponse | null>(null);
  const [featuredLibrary, setFeaturedLibrary] = useState<LibraryEntry[]>([]);
  const [recentActivity, setRecentActivity] = useState<ActivityEntry[]>([]);
  const [collections, setCollections] = useState<CollectionSummary[]>([]);
  const [myReviews, setMyReviews] = useState<ReviewItem[]>([]);

  const loadProfileData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const [
        privacyRes,
        commProfileRes,
        statsRes,
        libraryRes,
        activityRes,
        collectionsRes,
        reviewsRes,
      ] = await Promise.allSettled([
        apiClient.getPrivacySettings(),
        apiClient.getCommunityProfile(user.username),
        apiClient.getStatistics(),
        apiClient.listLibrary({ page: 1, pageSize: 8, sort: "rating_desc" }),
        apiClient.listActivities({ page: 1, pageSize: 8 }),
        apiClient.listCollections(),
        apiClient.listReviews(),
      ]);

      for (const res of [libraryRes, activityRes]) {
        if (
          res.status === "rejected" &&
          res.reason instanceof OryvenApiError &&
          res.reason.status === 401
        ) {
          markSessionExpired();
          return;
        }
      }

      if (privacyRes.status === "fulfilled") {
        setBio(privacyRes.value.bio);
      }
      if (commProfileRes.status === "fulfilled") {
        setCommunityProfile(commProfileRes.value);
        if (commProfileRes.value.member.bio) {
          setBio(commProfileRes.value.member.bio);
        }
      }
      if (statsRes.status === "fulfilled") {
        setStats(statsRes.value);
      }
      if (libraryRes.status === "fulfilled") {
        setFeaturedLibrary(libraryRes.value.items);
      }
      if (activityRes.status === "fulfilled") {
        setRecentActivity(activityRes.value.items);
      }
      if (collectionsRes.status === "fulfilled") {
        setCollections(collectionsRes.value.items);
      }
      if (reviewsRes.status === "fulfilled") {
        setMyReviews(reviewsRes.value.items.filter((item) => item.userId === user.id));
      }
    } finally {
      setLoading(false);
    }
  }, [user, markSessionExpired]);

  useEffect(() => {
    void loadProfileData();
  }, [loadProfileData]);

  if (!user) return null;

  const displayName = user.displayName ?? user.username;

  return (
    <div className="mx-auto max-w-5xl space-y-7">
      {/* Profile Hero */}
      <Card elevated>
        <CardContent className="flex flex-col justify-between gap-6 pt-6 sm:flex-row sm:items-center">
          <div className="flex items-start gap-4">
            <Avatar src={user.avatarUrl} name={displayName} size="xl" />
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-2xl font-semibold tracking-tight text-ink">
                  {displayName}
                </h1>
                <Badge
                  variant={
                    user.role === "OWNER" ? "warning" : user.role === "ADMIN" ? "accent" : "neutral"
                  }
                >
                  {user.role}
                </Badge>
              </div>
              <p className="text-sm text-ink-secondary">@{user.username}</p>
              {bio ? (
                <p className="max-w-xl text-sm leading-relaxed text-ink-subtle">{bio}</p>
              ) : (
                <p className="text-xs text-ink-muted">
                  No bio yet.{" "}
                  <Link to="/settings?tab=privacy" className="text-accent-hover hover:underline">
                    Add one in Settings → Privacy
                  </Link>
                  .
                </p>
              )}

              <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-ink-secondary tabular-nums">
                <span>
                  <strong className="text-ink">
                    {communityProfile?.stats.followersCount ?? 0}
                  </strong>{" "}
                  {t("profile.followers")}
                </span>
                <span>
                  <strong className="text-ink">
                    {communityProfile?.stats.followingCount ?? 0}
                  </strong>{" "}
                  {t("profile.following")}
                </span>
                <span>
                  <strong className="text-ink">{communityProfile?.stats.friendsCount ?? 0}</strong>{" "}
                  {t("profile.friends")}
                </span>
                <span>
                  <strong className="text-ink">{myReviews.length}</strong> {t("profile.reviews")}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              to={`/u/${encodeURIComponent(user.username)}`}
              className={buttonVariants({ variant: "secondary", size: "sm" })}
            >
              <ExternalLink className="h-3.5 w-3.5" />
              {t("profile.publicView")}
            </Link>
            <Link to="/settings" className={buttonVariants({ variant: "secondary", size: "sm" })}>
              <Settings className="h-3.5 w-3.5" />
              {t("profile.editIdentitySettings")}
            </Link>
          </div>
        </CardContent>
      </Card>

      {/* Personal Stats Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between text-xs text-ink-secondary">
              <span>{t("statistics.totalWatches")}</span>
              <Film className="h-4 w-4 text-ink" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold text-ink tabular-nums">
              {loading ? "—" : (stats?.counts.totalWatches ?? 0)}
            </div>
            <p className="mt-0.5 text-xs text-ink-muted tabular-nums">
              {stats?.counts.movieWatches ?? 0} {t("common.movies").toLowerCase()} ·{" "}
              {stats?.counts.episodeWatches ?? 0} {t("common.episodes").toLowerCase()}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between text-xs text-ink-secondary">
              <span>{t("profile.watchTime")}</span>
              <Clock className="h-4 w-4 text-state-emerald" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold text-ink tabular-nums">
              {loading ? "—" : formatHours(stats?.watchTime.totalMinutes ?? 0)}
            </div>
            <p className="mt-0.5 text-xs text-ink-muted">{t("profile.estimatedTracked")}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between text-xs text-ink-secondary">
              <span>{t("profile.librarySize")}</span>
              <Tv className="h-4 w-4 text-state-sky" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold text-ink tabular-nums">
              {loading
                ? "—"
                : (stats?.counts.libraryMovies ?? 0) + (stats?.counts.libraryTvShows ?? 0)}
            </div>
            <p className="mt-0.5 text-xs text-ink-muted tabular-nums">
              {stats?.counts.libraryMovies ?? 0} {t("common.movies").toLowerCase()} ·{" "}
              {stats?.counts.libraryTvShows ?? 0} {t("common.series").toLowerCase()}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between text-xs text-ink-secondary">
              <span>{t("profile.currentStreak")}</span>
              <Flame className="h-4 w-4 text-ink" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold text-ink tabular-nums">
              {loading ? "—" : `${stats?.streaks.currentStreakDays ?? 0}d`}
            </div>
            <p className="mt-0.5 text-xs text-ink-muted tabular-nums">
              {t("profile.longestStreakLabel", { days: stats?.streaks.longestStreakDays ?? 0 })}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Showcase Tabs */}
      <Tabs
        ariaLabel="Profile sections"
        value={activeTab}
        onChange={setActiveTab}
        items={[
          {
            value: "library",
            label: t("profile.libraryHighlights"),
            icon: <Library className="h-3.5 w-3.5" />,
          },
          {
            value: "activity",
            label: t("profile.recentActivity"),
            icon: <Clock className="h-3.5 w-3.5" />,
          },
          {
            value: "collections",
            label: t("profile.collections"),
            icon: <FolderHeart className="h-3.5 w-3.5" />,
          },
          {
            value: "reviews",
            label: t("profile.reviews"),
            icon: <MessageSquare className="h-3.5 w-3.5" />,
          },
        ]}
      />

      {loading ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Skeleton className="h-44 rounded-xl" />
          <Skeleton className="h-44 rounded-xl" />
          <Skeleton className="h-44 rounded-xl" />
          <Skeleton className="h-44 rounded-xl" />
        </div>
      ) : (
        <>
          {activeTab === "library" &&
            (featuredLibrary.length === 0 ? (
              <EmptyState
                compact
                icon={<Library className="h-5 w-5" />}
                title="No titles in your library yet"
                description="Add movies or TV shows to feature them on your profile."
                action={
                  <Link to="/discover" className={buttonVariants({ size: "sm" })}>
                    Explore Discover
                  </Link>
                }
              />
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {featuredLibrary
                  .filter((entry) => entry.mediaItem !== undefined)
                  .map((entry) => {
                    const media = entry.mediaItem;
                    if (!media) return null;
                    return (
                      <Link
                        key={entry.id}
                        to={mediaDetailPath(media.id, media.mediaType)}
                        className="group block overflow-hidden rounded-xl border border-ink/[0.08] bg-canvas-subtle transition-colors hover:border-ink/45"
                      >
                        <div className="aspect-[2/3] w-full bg-surface-elevated">
                          {media.posterUrl ? (
                            <img
                              src={media.posterUrl}
                              alt={media.title}
                              loading="lazy"
                              decoding="async"
                              className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                            />
                          ) : (
                            <div className="flex h-full items-center justify-center text-xs text-ink-muted">
                              No poster
                            </div>
                          )}
                        </div>
                        <div className="space-y-1 p-3">
                          <div className="truncate text-sm font-medium text-ink">{media.title}</div>
                          <div className="flex items-center justify-between text-xs text-ink-secondary tabular-nums">
                            <span className="capitalize">{entry.status.replace("_", " ")}</span>
                            {entry.rating !== null && (
                              <span className="inline-flex items-center gap-1 text-ink">
                                <Star className="h-3 w-3 fill-current" />
                                {entry.rating}/10
                              </span>
                            )}
                          </div>
                        </div>
                      </Link>
                    );
                  })}
              </div>
            ))}

          {activeTab === "activity" &&
            (recentActivity.length === 0 ? (
              <EmptyState
                compact
                icon={<Clock className="h-5 w-5" />}
                title="No recent watches"
                description="Log watches on movies or episodes to populate your activity timeline."
              />
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {recentActivity.map((act) => {
                  const media = act.mediaItem;
                  const href = media ? mediaDetailPath(media.id, media.mediaType) : null;
                  return (
                    <div
                      key={act.id}
                      className="flex items-start gap-3.5 rounded-xl border border-ink/[0.08] bg-canvas-subtle p-3.5 transition-colors hover:border-ink/[0.16]"
                    >
                      <div className="h-18 w-12 shrink-0 overflow-hidden rounded-lg bg-surface-elevated">
                        {media?.posterUrl ? (
                          <img
                            src={media.posterUrl}
                            alt={media.title}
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
                            {act.isRewatch ? "Rewatched" : "Watched"}
                          </Badge>
                          {media && (
                            <Badge variant="neutral">
                              {media.mediaType === "tv_show" ? "TV Show" : "Movie"}
                            </Badge>
                          )}
                          <span className="ml-auto text-[11px] text-ink-muted tabular-nums">
                            {act.watchedAt ? formatDisplayDate(act.watchedAt) : "Date unknown"}
                          </span>
                        </div>
                        {href && media ? (
                          <Link
                            to={href}
                            className="block truncate text-sm font-medium text-ink hover:text-accent-hover"
                          >
                            {media.title}
                          </Link>
                        ) : (
                          <div className="truncate text-sm font-medium text-ink">Watched title</div>
                        )}
                        {act.notes && (
                          <p className="line-clamp-2 text-xs text-ink-secondary">{act.notes}</p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}

          {activeTab === "collections" &&
            (collections.length === 0 ? (
              <EmptyState
                compact
                icon={<FolderHeart className="h-5 w-5" />}
                title="No collections yet"
                description="Organize your favorite films and shows into custom ordered lists."
                action={
                  <Link to="/collections" className={buttonVariants({ size: "sm" })}>
                    Manage collections
                  </Link>
                }
              />
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {collections.map((col) => (
                  <Link key={col.id} to={`/collections/${col.id}`}>
                    <Card className="h-full transition-colors hover:border-ink/40">
                      <CardHeader>
                        <div className="flex items-center justify-between gap-2">
                          <CardTitle className="text-base">{col.name}</CardTitle>
                          <Badge variant="neutral">{col.itemCount} items</Badge>
                        </div>
                        {col.description && <CardDescription>{col.description}</CardDescription>}
                      </CardHeader>
                    </Card>
                  </Link>
                ))}
              </div>
            ))}

          {activeTab === "reviews" &&
            (myReviews.length === 0 ? (
              <EmptyState
                compact
                icon={<Users className="h-5 w-5" />}
                title="No reviews written yet"
                description="Share your thoughts on movies and shows to display them here."
              />
            ) : (
              <div className="space-y-3">
                {myReviews.map((review) => (
                  <Card key={review.id}>
                    <CardHeader className="pb-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Link
                          to={mediaDetailPath(review.mediaItem.id, review.mediaItem.mediaType)}
                          className="text-sm font-semibold text-ink hover:text-accent-hover"
                        >
                          {review.mediaItem.title}
                        </Link>
                        <div className="flex items-center gap-2">
                          {review.rating !== null && (
                            <Badge variant="accent">★ {review.rating}/10</Badge>
                          )}
                          {review.containsSpoilers && <Badge variant="warning">Spoilers</Badge>}
                        </div>
                      </div>
                    </CardHeader>
                    {review.body && (
                      <CardContent>
                        <p className="text-sm leading-relaxed text-ink-subtle">{review.body}</p>
                      </CardContent>
                    )}
                  </Card>
                ))}
              </div>
            ))}
        </>
      )}
    </div>
  );
}
