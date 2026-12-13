import { OryvenApiError } from "@oryven/api-client";
import type {
  CommunityFeedItem,
  CommunityMemberSummary,
  CommunitySafetyResponse,
  ModerationTargetType,
  PollDetail,
  PollResultsVisibility,
  PrivacySettings,
  SectionVisibility,
  SocialComment,
} from "@oryven/shared";
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Dialog,
  DropdownItem,
  DropdownMenu,
  DropdownSeparator,
  EmptyState,
  Input,
  ProgressBar,
  Select,
  Skeleton,
  Tabs,
  Textarea,
  useToast,
} from "@oryven/ui";
import {
  AlertCircle,
  Ban,
  BarChart2,
  Check,
  Flag,
  Heart,
  Lock,
  MessageSquare,
  MoreHorizontal,
  Plus,
  Search,
  Send,
  Shield,
  Sparkles,
  Star,
  UserCheck,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
} from "lucide-react";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ReportDialog } from "../components/community/ReportDialog.tsx";
import { useAuth } from "../contexts/AuthContext.tsx";
import { useI18n } from "../i18n/I18nContext.tsx";
import { apiClient } from "../lib/api.ts";
import { formatDisplayDate, mediaDetailPath } from "../lib/media.ts";

type CommunityTab = "feed" | "polls" | "members" | "privacy";

const VISIBILITY_OPTIONS: readonly { value: SectionVisibility; label: string }[] = [
  { value: "private", label: "Private (only me)" },
  { value: "friends", label: "Friends only" },
  { value: "followers", label: "Followers & Friends" },
  { value: "community", label: "Instance community" },
];

export function CommunityPage() {
  const { markSessionExpired } = useAuth();
  const { t } = useI18n();
  const { notify } = useToast();

  const [activeTab, setActiveTab] = useState<CommunityTab>("feed");
  const [feedMode, setFeedMode] = useState<"chronological" | "ranked">("chronological");
  const [feedScope, setFeedScope] = useState<"following" | "discover">("discover");
  const [feedItems, setFeedItems] = useState<CommunityFeedItem[]>([]);
  const [polls, setPolls] = useState<PollDetail[]>([]);
  const [members, setMembers] = useState<CommunityMemberSummary[]>([]);
  const [memberQuery, setMemberQuery] = useState("");
  const [privacy, setPrivacy] = useState<PrivacySettings | null>(null);
  const [safety, setSafety] = useState<CommunitySafetyResponse | null>(null);
  const [requests, setRequests] = useState<{
    followRequests: Array<{
      id: string;
      userId: string;
      username: string;
      displayName: string | null;
      avatarUrl: string | null;
    }>;
    friendRequests: Array<{
      id: string;
      userId: string;
      username: string;
      displayName: string | null;
      avatarUrl: string | null;
    }>;
  }>({ followRequests: [], friendRequests: [] });
  const [openCommentsFor, setOpenCommentsFor] = useState<string | null>(null);
  const [commentsByTarget, setCommentsByTarget] = useState<Record<string, SocialComment[]>>({});
  const [commentDraft, setCommentDraft] = useState("");
  const [reportTarget, setReportTarget] = useState<{
    targetType: ModerationTargetType;
    targetId: string;
    label: string;
  } | null>(null);
  const [appealActionId, setAppealActionId] = useState("");
  const [appealReason, setAppealReason] = useState("");
  const [submittingAppeal, setSubmittingAppeal] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Create poll modal
  const [pollOpen, setPollOpen] = useState(false);
  const [pollQuestion, setPollQuestion] = useState("");
  const [pollDesc, setPollDesc] = useState("");
  const [pollOptionsText, setPollOptionsText] = useState("Sci-Fi Marathon\nClassic Noir");
  const [pollAnonymous, setPollAnonymous] = useState(false);
  const [pollMultiple, setPollMultiple] = useState(false);
  const [pollResultsVis, setPollResultsVis] = useState<PollResultsVisibility>("always");
  const [creatingPoll, setCreatingPoll] = useState(false);
  const [savingPrivacy, setSavingPrivacy] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (activeTab === "feed") {
        const res = await apiClient.getCommunityFeed({ mode: feedMode, scope: feedScope });
        setFeedItems(res.items);
      } else if (activeTab === "polls") {
        const res = await apiClient.listPolls();
        setPolls(res.items);
      } else if (activeTab === "members") {
        const [membersRes, reqRes] = await Promise.all([
          apiClient.listCommunityMembers(memberQuery.trim() || undefined),
          fetch("/api/v1/community/requests", { credentials: "include" })
            .then((r) => (r.ok ? r.json() : { followRequests: [], friendRequests: [] }))
            .catch(() => ({ followRequests: [], friendRequests: [] })),
        ]);
        setMembers(membersRes.items);
        setRequests(
          reqRes as {
            followRequests: Array<{
              id: string;
              userId: string;
              username: string;
              displayName: string | null;
              avatarUrl: string | null;
            }>;
            friendRequests: Array<{
              id: string;
              userId: string;
              username: string;
              displayName: string | null;
              avatarUrl: string | null;
            }>;
          },
        );
      } else if (activeTab === "privacy") {
        const [privRes, safetyRes] = await Promise.all([
          apiClient.getPrivacySettings(),
          apiClient.getCommunitySafety().catch(() => ({ mutedUsers: [], blockedUsers: [] })),
        ]);
        setPrivacy(privRes);
        setSafety(safetyRes);
      }
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to load community data.");
    } finally {
      setLoading(false);
    }
  }, [activeTab, feedMode, feedScope, memberQuery, markSessionExpired]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleToggleComments = async (item: CommunityFeedItem) => {
    const key = item.targetId;
    if (openCommentsFor === key) {
      setOpenCommentsFor(null);
      return;
    }
    setOpenCommentsFor(key);
    const targetType = item.kind === "poll" ? "poll" : "review";
    try {
      const res = await apiClient.listComments(targetType, item.targetId);
      setCommentsByTarget((prev) => ({ ...prev, [key]: res.items }));
    } catch {
      setCommentsByTarget((prev) => ({ ...prev, [key]: [] }));
    }
  };

  const handleSubmitComment = async (event: FormEvent, item: CommunityFeedItem) => {
    event.preventDefault();
    if (!commentDraft.trim()) return;
    const targetType = item.kind === "poll" ? "poll" : "review";
    try {
      await apiClient.createComment({
        targetType,
        targetId: item.targetId,
        body: commentDraft.trim(),
      });
      setCommentDraft("");
      const res = await apiClient.listComments(targetType, item.targetId);
      setCommentsByTarget((prev) => ({ ...prev, [item.targetId]: res.items }));
      notify("Comment posted.", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to post comment.", "error");
    }
  };

  const handleSubmitAppeal = async (event: FormEvent) => {
    event.preventDefault();
    if (!appealActionId.trim() || appealReason.trim().length < 5) return;
    setSubmittingAppeal(true);
    try {
      const res = await fetch("/api/v1/moderation/appeals", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ actionId: appealActionId.trim(), reason: appealReason.trim() }),
      });
      if (!res.ok) {
        notify("Could not submit appeal. Check the Moderation Action UUID.", "error");
        return;
      }
      setAppealActionId("");
      setAppealReason("");
      notify("Moderation appeal submitted.", "success");
    } finally {
      setSubmittingAppeal(false);
    }
  };

  const handleCreatePoll = async (event: FormEvent) => {
    event.preventDefault();
    const options = pollOptionsText
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
    if (!pollQuestion.trim() || options.length < 2) {
      notify("Enter a question and at least 2 options (one per line).", "error");
      return;
    }

    setCreatingPoll(true);
    try {
      await apiClient.createPoll({
        question: pollQuestion.trim(),
        description: pollDesc.trim() ? pollDesc.trim() : null,
        options,
        isAnonymous: pollAnonymous,
        allowMultiple: pollMultiple,
        allowVoteChange: true,
        resultsVisibility: pollResultsVis,
      });
      setPollQuestion("");
      setPollDesc("");
      setPollOpen(false);
      notify("Poll published to community.", "success");
      await loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to create poll.", "error");
    } finally {
      setCreatingPoll(false);
    }
  };

  const handleVote = async (poll: PollDetail, optionId: string) => {
    const nextIds = poll.allowMultiple
      ? poll.myOptionIds.includes(optionId)
        ? poll.myOptionIds.filter((id) => id !== optionId)
        : [...poll.myOptionIds, optionId]
      : [optionId];
    if (nextIds.length === 0) return;

    try {
      const updated = await apiClient.votePoll(poll.id, { optionIds: nextIds });
      setPolls((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      notify("Vote recorded.", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to cast vote.", "error");
    }
  };

  const handleSavePrivacy = async (event: FormEvent) => {
    event.preventDefault();
    if (!privacy) return;
    setSavingPrivacy(true);
    try {
      const updated = await apiClient.updatePrivacySettings(privacy);
      setPrivacy(updated);
      notify("Privacy preferences saved.", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to save privacy settings.", "error");
    } finally {
      setSavingPrivacy(false);
    }
  };

  return (
    <div className="space-y-7">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            {t("community.title")}
          </h1>
          <p className="text-sm text-ink-secondary">{t("community.subtitle")}</p>
        </div>

        <Button onClick={() => setPollOpen(true)}>
          <Plus className="h-4 w-4" />
          New poll
        </Button>
      </header>

      <Tabs
        ariaLabel="Community sections"
        value={activeTab}
        onChange={setActiveTab}
        items={[
          { value: "feed", label: "Feed", icon: <Sparkles className="h-3.5 w-3.5" /> },
          { value: "polls", label: "Polls", icon: <BarChart2 className="h-3.5 w-3.5" /> },
          { value: "members", label: "Members", icon: <Users className="h-3.5 w-3.5" /> },
          { value: "privacy", label: "Privacy", icon: <Shield className="h-3.5 w-3.5" /> },
        ]}
      />

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-2xl border border-state-crimson/30 bg-state-crimson/10 p-4 text-sm text-state-crimson-pale"
        >
          <AlertCircle className="h-4 w-4 text-state-crimson-soft" />
          <span>{error}</span>
        </div>
      )}

      {/* Feed Tab */}
      {activeTab === "feed" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <Select
              aria-label="Feed ordering"
              value={feedMode}
              onChange={(e) => setFeedMode(e.target.value as "chronological" | "ranked")}
              className="w-48"
            >
              <option value="chronological">Chronological</option>
              <option value="ranked">Explainable Ranked</option>
            </Select>
            <Select
              aria-label="Feed scope"
              value={feedScope}
              onChange={(e) => setFeedScope(e.target.value as "following" | "discover")}
              className="w-48"
            >
              <option value="discover">All Instance</option>
              <option value="following">Friends &amp; Following</option>
            </Select>
          </div>

          {loading ? (
            <div className="space-y-3">
              <Skeleton className="h-28 w-full rounded-2xl" />
              <Skeleton className="h-28 w-full rounded-2xl" />
            </div>
          ) : feedItems.length === 0 ? (
            <EmptyState
              icon={<MessageSquare className="h-5 w-5" />}
              title="No community updates yet"
              description="Publish a review, create a poll, or follow members on your instance to see updates here."
            />
          ) : (
            <div className="space-y-3">
              {feedItems.map((item) => (
                <Card key={item.id}>
                  <CardContent className="space-y-2.5 pt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Link
                        to={`/u/${encodeURIComponent(item.author.username)}`}
                        className="group flex items-center gap-2.5"
                      >
                        <Avatar
                          src={item.author.avatarUrl}
                          name={item.author.displayName ?? item.author.username}
                          size="sm"
                        />
                        <div>
                          <div className="text-sm font-semibold text-ink group-hover:text-ink">
                            {item.author.displayName ?? item.author.username}{" "}
                            <span className="font-normal text-ink-secondary">
                              @{item.author.username}
                            </span>
                          </div>
                          <div className="text-[11px] text-ink-muted">
                            {formatDisplayDate(item.createdAt)}
                          </div>
                        </div>
                      </Link>
                      <div className="flex items-center gap-1.5">
                        {item.rankReason && <Badge variant="accent">{item.rankReason}</Badge>}
                        {item.rating !== null && (
                          <Badge variant="warning">
                            <Star className="h-3 w-3 fill-ink text-ink" />
                            {item.rating.toFixed(1)}
                          </Badge>
                        )}
                      </div>
                    </div>

                    <div className="text-sm font-medium text-ink">
                      {item.mediaItem ? (
                        <Link
                          to={mediaDetailPath(item.mediaItem.id, item.mediaItem.mediaType)}
                          className="hover:text-ink"
                        >
                          {item.title}
                        </Link>
                      ) : (
                        item.title
                      )}
                    </div>
                    {item.summary && (
                      <p className="text-xs leading-relaxed text-ink-subtle">{item.summary}</p>
                    )}

                    {/* Feed Interactions: Reactions, Comments, Report (#8, #9) */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-ink/[0.08] pt-2.5">
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            void apiClient
                              .toggleReaction({
                                targetType: item.kind === "poll" ? "poll" : "review",
                                targetId: item.targetId,
                                reaction: "like",
                              })
                              .then(() => loadData())
                          }
                        >
                          <Heart className="h-3.5 w-3.5" />
                          <span>{item.reactionCount}</span>
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void handleToggleComments(item)}
                        >
                          <MessageSquare className="h-3.5 w-3.5" />
                          <span>{item.commentCount}</span>
                        </Button>
                      </div>
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label="Report item"
                        onClick={() =>
                          setReportTarget({
                            targetType: item.kind === "poll" ? "poll" : "review",
                            targetId: item.targetId,
                            label: item.title,
                          })
                        }
                      >
                        <Flag className="h-3.5 w-3.5 text-ink-secondary" />
                      </Button>
                    </div>

                    {openCommentsFor === item.targetId && (
                      <div className="space-y-2.5 border-t border-ink/[0.08] pt-3">
                        {(commentsByTarget[item.targetId] ?? []).map((c) => (
                          <div
                            key={c.id}
                            className="rounded-xl border border-ink/[0.08] bg-canvas-subtle px-3 py-2 text-xs"
                          >
                            <span className="font-semibold text-ink">@{c.author.username}</span>{" "}
                            <span className="text-ink-subtle">{c.body}</span>
                          </div>
                        ))}
                        <form
                          onSubmit={(e) => void handleSubmitComment(e, item)}
                          className="flex gap-2"
                        >
                          <Input
                            value={commentDraft}
                            onChange={(e) => setCommentDraft(e.target.value)}
                            placeholder="Write a comment…"
                            aria-label="Write a comment"
                            className="h-9 text-xs"
                          />
                          <Button type="submit" size="sm" disabled={!commentDraft.trim()}>
                            <Send className="h-3.5 w-3.5" />
                          </Button>
                        </form>
                      </div>
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Polls Tab */}
      {activeTab === "polls" && (
        <div className="space-y-4">
          {loading ? (
            <Skeleton className="h-44 w-full rounded-2xl" />
          ) : polls.length === 0 ? (
            <EmptyState
              icon={<BarChart2 className="h-5 w-5" />}
              title="No community polls yet"
              description="Start a poll to pick the next group watch night or vote on favorites."
              action={
                <Button size="sm" onClick={() => setPollOpen(true)}>
                  <Plus className="h-4 w-4" />
                  Create poll
                </Button>
              }
            />
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {polls.map((poll) => (
                <Card key={poll.id}>
                  <CardHeader>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <CardTitle>{poll.question}</CardTitle>
                        <CardDescription>
                          By @{poll.creator.username} · {poll.totalVotes}{" "}
                          {poll.totalVotes === 1 ? "vote" : "votes"}
                        </CardDescription>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {poll.isAnonymous && <Badge variant="neutral">Anonymous</Badge>}
                        {poll.allowMultiple && <Badge variant="info">Multi-choice</Badge>}
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-2.5">
                    {poll.options.map((opt) => {
                      const selected = poll.myOptionIds.includes(opt.id);
                      const pct =
                        poll.resultsVisible && poll.totalVotes > 0 && opt.voteCount !== null
                          ? Math.round((opt.voteCount / poll.totalVotes) * 100)
                          : 0;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={poll.isClosed}
                          onClick={() => void handleVote(poll, opt.id)}
                          className="w-full cursor-pointer space-y-1.5 rounded-xl border border-ink/[0.1] bg-canvas-subtle p-3 text-left transition-colors hover:border-ink/50"
                        >
                          <div className="flex items-center justify-between text-xs">
                            <span className="flex items-center gap-1.5 font-medium text-ink">
                              {selected && <Check className="h-3.5 w-3.5 text-state-emerald" />}
                              {opt.label}
                            </span>
                            {poll.resultsVisible && opt.voteCount !== null && (
                              <span className="text-ink-secondary">
                                {opt.voteCount} ({pct}%)
                              </span>
                            )}
                          </div>
                          {poll.resultsVisible && (
                            <ProgressBar value={pct} label={`${opt.label} votes`} />
                          )}
                        </button>
                      );
                    })}
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Members Tab */}
      {activeTab === "members" && (
        <div className="space-y-4">
          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
            <Input
              type="search"
              value={memberQuery}
              onChange={(e) => setMemberQuery(e.target.value)}
              placeholder="Find members on this instance…"
              className="pl-10"
            />
          </div>

          {/* Incoming Follow & Friend Requests Inbox (#9) */}
          {(requests.followRequests.length > 0 || requests.friendRequests.length > 0) && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Pending Requests</CardTitle>
                <CardDescription>
                  Approve incoming follower requests or accept friend invitations.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {requests.followRequests.map((req) => (
                  <div
                    key={req.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-ink/[0.08] bg-canvas-subtle px-3.5 py-2.5 text-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <Avatar
                        src={req.avatarUrl}
                        name={req.displayName ?? req.username}
                        size="sm"
                      />
                      <div>
                        <span className="font-medium text-ink">@{req.username}</span>{" "}
                        <span className="text-ink-secondary">wants to follow you</span>
                      </div>
                    </div>
                    <Button
                      size="sm"
                      onClick={() =>
                        void fetch(
                          `/api/v1/community/follows/${encodeURIComponent(req.id)}/accept`,
                          {
                            method: "POST",
                            credentials: "include",
                          },
                        ).then(() => {
                          notify(`Approved follower @${req.username}.`, "success");
                          return loadData();
                        })
                      }
                    >
                      Approve
                    </Button>
                  </div>
                ))}
                {requests.friendRequests.map((req) => (
                  <div
                    key={req.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-ink/[0.08] bg-canvas-subtle px-3.5 py-2.5 text-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <Avatar
                        src={req.avatarUrl}
                        name={req.displayName ?? req.username}
                        size="sm"
                      />
                      <div>
                        <span className="font-medium text-ink">@{req.username}</span>{" "}
                        <span className="text-ink-secondary">sent a friend request</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        onClick={() =>
                          void fetch(
                            `/api/v1/community/friendships/${encodeURIComponent(req.id)}/accept`,
                            { method: "POST", credentials: "include" },
                          ).then(() => {
                            notify(`You are now friends with @${req.username}.`, "success");
                            return loadData();
                          })
                        }
                      >
                        Accept
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          void fetch(
                            `/api/v1/community/users/${encodeURIComponent(req.userId)}/friend`,
                            {
                              method: "DELETE",
                              credentials: "include",
                            },
                          ).then(() => loadData())
                        }
                      >
                        Decline
                      </Button>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          {loading ? (
            <Skeleton className="h-32 w-full rounded-2xl" />
          ) : members.length === 0 ? (
            <EmptyState
              compact
              icon={<Users className="h-5 w-5" />}
              title="No matching members"
              description="Only non-blocked members with visible profiles appear here."
            />
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {members.map((member) => (
                <Card key={member.id}>
                  <CardContent className="flex items-center justify-between gap-3 pt-4">
                    <Link
                      to={`/u/${encodeURIComponent(member.username)}`}
                      className="group flex min-w-0 items-center gap-3"
                    >
                      <Avatar
                        src={member.avatarUrl}
                        name={member.displayName ?? member.username}
                        size="md"
                      />
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-ink group-hover:text-ink">
                          {member.displayName ?? member.username}
                        </div>
                        <div className="truncate text-xs text-ink-secondary">
                          @{member.username}
                        </div>
                      </div>
                    </Link>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <Button
                        size="sm"
                        variant={member.isFollowing ? "subtle" : "secondary"}
                        onClick={() =>
                          void (
                            member.isFollowing
                              ? apiClient.unfollowUser(member.id)
                              : apiClient.followUser(member.id)
                          ).then(() => loadData())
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
                      <DropdownMenu
                        align="right"
                        trigger={({ open, toggle }) => (
                          <Button
                            size="sm"
                            variant="ghost"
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
                                ? "Muted — posts hidden from your feed."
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
                                void (
                                  member.isMuted
                                    ? apiClient.unmuteUser(member.id)
                                    : apiClient.muteUser(member.id)
                                ).then(() => {
                                  notify(
                                    member.isMuted
                                      ? `Unmuted @${member.username}.`
                                      : `Muted @${member.username}. Their posts are hidden from your feed.`,
                                    "info",
                                  );
                                  return loadData();
                                });
                              }}
                            >
                              {member.isMuted
                                ? `Unmute @${member.username}`
                                : `Mute @${member.username}`}
                            </DropdownItem>
                            <DropdownSeparator />
                            <DropdownItem
                              danger
                              icon={<Ban className="h-3.5 w-3.5" />}
                              onClick={() => {
                                close();
                                void apiClient.blockUser(member.id).then(() => {
                                  notify(
                                    `Blocked @${member.username}. You can unblock them in Community → Privacy.`,
                                    "info",
                                  );
                                  return loadData();
                                });
                              }}
                            >
                              Block @{member.username}
                            </DropdownItem>
                          </>
                        )}
                      </DropdownMenu>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Privacy Tab */}
      {activeTab === "privacy" && privacy && (
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Lock className="h-4 w-4 text-ink" />
                Per-Section Privacy (PD-026 / PD-027)
              </CardTitle>
              <CardDescription>
                Control who on this instance can see each section of your profile. Auto-publishing
                activity only works when your Activity section is not set to Private.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={(e) => void handleSavePrivacy(e)} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  {(
                    [
                      ["profileVisibility", "Profile visibility"],
                      ["libraryVisibility", "Library visibility"],
                      ["activityVisibility", "Activity visibility"],
                      ["reviewsVisibility", "Reviews visibility"],
                      ["listsVisibility", "Lists visibility"],
                    ] as const
                  ).map(([field, label]) => (
                    <div key={field} className="space-y-1.5">
                      <label htmlFor={field} className="block text-xs font-medium text-ink-subtle">
                        {label}
                      </label>
                      <Select
                        id={field}
                        value={privacy[field]}
                        onChange={(e) =>
                          setPrivacy({ ...privacy, [field]: e.target.value as SectionVisibility })
                        }
                      >
                        {VISIBILITY_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </Select>
                    </div>
                  ))}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="privacy-bio"
                    className="block text-xs font-medium text-ink-subtle"
                  >
                    Community Bio
                  </label>
                  <Textarea
                    id="privacy-bio"
                    rows={2}
                    maxLength={500}
                    value={privacy.bio ?? ""}
                    onChange={(e) => setPrivacy({ ...privacy, bio: e.target.value || null })}
                    placeholder="Favorite genres, directors, or current marathon…"
                  />
                </div>

                <div className="space-y-2">
                  <label className="flex cursor-pointer items-center gap-2.5 text-sm text-ink-subtle">
                    <input
                      type="checkbox"
                      checked={privacy.requireFollowApproval}
                      onChange={(e) =>
                        setPrivacy({ ...privacy, requireFollowApproval: e.target.checked })
                      }
                      className="h-4 w-4 rounded accent-ink"
                    />
                    Require manual approval for new followers (PD-030)
                  </label>

                  <label className="flex cursor-pointer items-center gap-2.5 text-sm text-ink-subtle">
                    <input
                      type="checkbox"
                      checked={privacy.autoPublishActivity}
                      onChange={(e) =>
                        setPrivacy({ ...privacy, autoPublishActivity: e.target.checked })
                      }
                      className="h-4 w-4 rounded accent-ink"
                    />
                    Automatically publish watch activity to community feed (PD-036, only when
                    Activity is shared)
                  </label>
                </div>

                <Button type="submit" disabled={savingPrivacy}>
                  {savingPrivacy ? "Saving…" : "Save privacy settings"}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Shield className="h-4 w-4 text-ink-secondary" />
                Muted &amp; Blocked Accounts
              </CardTitle>
              <CardDescription>
                Muted users stay hidden from your feed without notifying them. Blocked users are
                mutually hidden across the instance until you unblock them.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-ink-secondary">
                  Muted ({safety?.mutedUsers.length ?? 0})
                </div>
                {!safety || safety.mutedUsers.length === 0 ? (
                  <p className="text-xs text-ink-muted">You have not muted anyone.</p>
                ) : (
                  <ul className="space-y-2">
                    {safety.mutedUsers.map((u) => (
                      <li
                        key={u.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-ink/[0.08] bg-canvas-subtle px-3.5 py-2.5"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <Avatar src={u.avatarUrl} name={u.displayName ?? u.username} size="sm" />
                          <div className="min-w-0">
                            <div className="truncate text-xs font-medium text-ink">
                              {u.displayName ?? u.username}
                            </div>
                            <div className="truncate text-[11px] text-ink-secondary">
                              @{u.username}
                            </div>
                          </div>
                        </div>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            void apiClient.unmuteUser(u.id).then(() => {
                              notify(`Unmuted @${u.username}.`, "info");
                              return loadData();
                            })
                          }
                        >
                          <Volume2 className="h-3.5 w-3.5" />
                          Unmute
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="space-y-2 border-t border-ink/[0.08] pt-4">
                <div className="text-xs font-semibold uppercase tracking-wider text-ink-secondary">
                  Blocked ({safety?.blockedUsers.length ?? 0})
                </div>
                {!safety || safety.blockedUsers.length === 0 ? (
                  <p className="text-xs text-ink-muted">You have not blocked anyone.</p>
                ) : (
                  <ul className="space-y-2">
                    {safety.blockedUsers.map((u) => (
                      <li
                        key={u.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-ink/[0.08] bg-canvas-subtle px-3.5 py-2.5"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <Avatar src={u.avatarUrl} name={u.displayName ?? u.username} size="sm" />
                          <div className="min-w-0">
                            <div className="truncate text-xs font-medium text-ink">
                              {u.displayName ?? u.username}
                            </div>
                            <div className="truncate text-[11px] text-ink-secondary">
                              @{u.username}
                            </div>
                          </div>
                        </div>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            void apiClient.unblockUser(u.id).then(() => {
                              notify(`Unblocked @${u.username}.`, "info");
                              return loadData();
                            })
                          }
                        >
                          Unblock
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Flag className="h-4 w-4 text-ink" />
                Submit Moderation Appeal
              </CardTitle>
              <CardDescription>
                Appeal a moderation decision by providing the moderation action ID and your
                explanation (PD-038).
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={(e) => void handleSubmitAppeal(e)} className="space-y-3">
                <Input
                  value={appealActionId}
                  onChange={(e) => setAppealActionId(e.target.value)}
                  placeholder="Moderation action UUID"
                  aria-label="Moderation action UUID"
                />
                <Textarea
                  rows={2}
                  value={appealReason}
                  onChange={(e) => setAppealReason(e.target.value)}
                  placeholder="Explain why the action should be reconsidered (min 5 characters)…"
                />
                <Button
                  type="submit"
                  size="sm"
                  variant="secondary"
                  disabled={
                    submittingAppeal || !appealActionId.trim() || appealReason.trim().length < 5
                  }
                >
                  {submittingAppeal ? "Submitting…" : "Submit appeal"}
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {reportTarget && (
        <ReportDialog
          open={Boolean(reportTarget)}
          onClose={() => setReportTarget(null)}
          targetType={reportTarget.targetType}
          targetId={reportTarget.targetId}
          targetLabel={reportTarget.label}
        />
      )}

      {/* Create Poll Dialog */}
      <Dialog
        open={pollOpen}
        onClose={() => setPollOpen(false)}
        title="Create community poll"
        description="Visible only to authenticated members on this Oryven instance."
      >
        <form onSubmit={(e) => void handleCreatePoll(e)} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="poll-q" className="block text-xs font-medium text-ink-subtle">
              Question
            </label>
            <Input
              id="poll-q"
              required
              maxLength={280}
              value={pollQuestion}
              onChange={(e) => setPollQuestion(e.target.value)}
              placeholder="What should we watch this weekend?"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="poll-opts" className="block text-xs font-medium text-ink-subtle">
              Options (one per line)
            </label>
            <Textarea
              id="poll-opts"
              rows={4}
              value={pollOptionsText}
              onChange={(e) => setPollOptionsText(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="poll-vis" className="block text-xs font-medium text-ink-subtle">
              Results visibility
            </label>
            <Select
              id="poll-vis"
              value={pollResultsVis}
              onChange={(e) => setPollResultsVis(e.target.value as PollResultsVisibility)}
            >
              <option value="always">Always visible</option>
              <option value="after_vote">Visible after voting</option>
              <option value="after_close">Visible after poll closes</option>
            </Select>
          </div>

          <div className="space-y-2">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-ink-subtle">
              <input
                type="checkbox"
                checked={pollAnonymous}
                onChange={(e) => setPollAnonymous(e.target.checked)}
                className="h-4 w-4 rounded accent-ink"
              />
              Anonymous voting
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-xs text-ink-subtle">
              <input
                type="checkbox"
                checked={pollMultiple}
                onChange={(e) => setPollMultiple(e.target.checked)}
                className="h-4 w-4 rounded accent-ink"
              />
              Allow multiple choices
            </label>
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setPollOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={creatingPoll}>
              {creatingPoll ? "Publishing…" : "Publish poll"}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
