import { OryvenApiError } from "@oryven/api-client";
import type { CommunityProfileResponse } from "@oryven/shared";
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  DropdownItem,
  DropdownMenu,
  DropdownSeparator,
  EmptyState,
  Skeleton,
  buttonVariants,
  useToast,
} from "@oryven/ui";
import {
  ArrowLeft,
  Ban,
  Eye,
  EyeOff,
  Flag,
  Lock,
  MoreHorizontal,
  Settings,
  UserCheck,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ReportDialog } from "../components/community/ReportDialog.tsx";
import { useAuth } from "../contexts/AuthContext.tsx";
import { useDocumentTitle } from "../hooks/useDocumentTitle.ts";
import { apiClient } from "../lib/api.ts";

export function PublicProfilePage() {
  const { username } = useParams<{ username: string }>();
  const { user, markSessionExpired } = useAuth();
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
      setError(err instanceof Error ? err.message : "Failed to load member profile.");
    } finally {
      setLoading(false);
    }
  }, [username, markSessionExpired]);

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
      notify(err instanceof Error ? err.message : "Action failed.", "error");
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
          title="Profile unavailable"
          description="This member profile does not exist, is set to private, or is restricted by privacy controls."
          action={
            <Link to="/community" className={buttonVariants({ variant: "secondary", size: "sm" })}>
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Community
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
          {error ?? "Unable to display this profile."}
        </div>
        <Link to="/community" className={buttonVariants({ variant: "secondary", size: "sm" })}>
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Community
        </Link>
      </div>
    );
  }

  const { member, stats, visibleSections } = profile;
  const isSelf = user?.id === member.id;
  const displayName = member.displayName ?? member.username;

  const sectionItems = [
    { key: "library", label: "Library", visible: visibleSections.library },
    { key: "activity", label: "Activity", visible: visibleSections.activity },
    { key: "reviews", label: "Reviews", visible: visibleSections.reviews },
    { key: "lists", label: "Collections & Lists", visible: visibleSections.lists },
  ];

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <Link
          to="/community"
          className="inline-flex min-h-9 items-center gap-1.5 text-xs font-medium text-ink-secondary transition-colors hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Community
        </Link>
      </div>

      {/* Member Hero */}
      <Card elevated>
        <CardContent className="flex flex-col justify-between gap-6 pt-6 sm:flex-row sm:items-center">
          <div className="flex items-start gap-4">
            <Avatar src={member.avatarUrl} name={displayName} size="xl" />
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-2xl font-semibold tracking-tight text-ink">
                  {displayName}
                </h1>
                {member.isFriend && <Badge variant="success">Friend</Badge>}
                {member.isMuted && <Badge variant="warning">Muted</Badge>}
              </div>
              <p className="text-sm text-ink-secondary">@{member.username}</p>
              {member.bio && (
                <p className="max-w-xl text-sm leading-relaxed text-ink-subtle">{member.bio}</p>
              )}

              <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-ink-secondary tabular-nums">
                <span>
                  <strong className="text-ink">{stats.followersCount}</strong> Followers
                </span>
                <span>
                  <strong className="text-ink">{stats.followingCount}</strong> Following
                </span>
                <span>
                  <strong className="text-ink">{stats.friendsCount}</strong> Friends
                </span>
                <span>
                  <strong className="text-ink">{stats.reviewsCount}</strong> Reviews
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isSelf ? (
              <>
                <Link
                  to="/profile"
                  className={buttonVariants({ variant: "secondary", size: "sm" })}
                >
                  My full profile
                </Link>
                <Link to="/settings" className={buttonVariants({ variant: "ghost", size: "sm" })}>
                  <Settings className="h-3.5 w-3.5" />
                  Settings
                </Link>
              </>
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
                      Following
                    </>
                  ) : (
                    <>
                      <UserPlus className="h-3.5 w-3.5" />
                      {member.followPending ? "Requested" : "Follow"}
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
                    {member.friendRequestPending ? "Request sent" : "Add friend"}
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
                      aria-label={`More actions for ${member.username}`}
                      onClick={toggle}
                    >
                      <MoreHorizontal className="h-4 w-4" />
                    </Button>
                  )}
                >
                  {(close) => (
                    <>
                      <div className="px-3 py-1.5 text-[11px] text-ink-secondary">
                        {member.isMuted
                          ? "Muted — their posts are hidden from your feed."
                          : "Mute hides posts from your feed without blocking."}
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
                              ? `Unmuted @${member.username}.`
                              : `Muted @${member.username}. Their posts are now hidden from your feed.`,
                          );
                        }}
                      >
                        {member.isMuted ? `Unmute @${member.username}` : `Mute @${member.username}`}
                      </DropdownItem>
                      <DropdownSeparator />
                      <DropdownItem
                        danger
                        icon={<Ban className="h-3.5 w-3.5" />}
                        onClick={() => {
                          close();
                          void runRelationAction(
                            () => apiClient.blockUser(member.id),
                            `Blocked @${member.username}. You can unblock them anytime in Community → Privacy.`,
                          );
                        }}
                      >
                        Block @{member.username}
                      </DropdownItem>
                      <DropdownItem
                        icon={<Flag className="h-3.5 w-3.5" />}
                        onClick={() => {
                          close();
                          setReportOpen(true);
                        }}
                      >
                        Report @{member.username}
                      </DropdownItem>
                    </>
                  )}
                </DropdownMenu>
              </>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Privacy-Honoring Section Visibility Overview */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Shared Profile Sections</CardTitle>
          <CardDescription>
            Visibility follows @{member.username}&apos;s per-section privacy preferences.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-2">
            {sectionItems.map((sec) => (
              <div
                key={sec.key}
                className="flex items-center justify-between rounded-xl border border-ink/[0.08] bg-canvas-subtle px-4 py-3"
              >
                <div className="flex items-center gap-2.5 text-sm text-ink">
                  {sec.visible ? (
                    <Eye className="h-4 w-4 text-state-emerald" />
                  ) : (
                    <EyeOff className="h-4 w-4 text-ink-muted" />
                  )}
                  <span>{sec.label}</span>
                </div>
                <Badge variant={sec.visible ? "success" : "neutral"}>
                  {sec.visible ? "Visible to you" : "Private"}
                </Badge>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
      <ReportDialog
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        targetType="user"
        targetId={member.id}
        targetLabel={`@${member.username}`}
      />
    </div>
  );
}
