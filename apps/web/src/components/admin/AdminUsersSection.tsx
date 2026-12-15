import { OryvenApiError } from "@oryven/api-client";
import type { RegistrationMode, UserProfile } from "@oryven/shared";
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
  Input,
  Pagination,
  Select,
  Skeleton,
  useToast,
} from "@oryven/ui";
import {
  Ban,
  CheckCircle2,
  Copy,
  KeyRound,
  Link2,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  UserCheck,
  Users,
  UserX,
} from "lucide-react";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { useAuth } from "../../contexts/AuthContext.tsx";
import { useI18n } from "../../i18n/I18nContext.tsx";
import { apiClient } from "../../lib/api.ts";

export function AdminUsersSection() {
  const { user, markSessionExpired } = useAuth();
  const { t, locale } = useI18n();
  const { notify } = useToast();

  // Users table state
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalItems, setTotalItems] = useState(0);
  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [sortBy, setSortBy] = useState<string>("newest");
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<UserProfile | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [latestResetUrl, setLatestResetUrl] = useState<{ username: string; url: string } | null>(
    null,
  );

  // Registration & Invites state (consolidated from System tab per #79)
  const [regMode, setRegMode] = useState<RegistrationMode>("open");
  const [savingRegMode, setSavingRegMode] = useState(false);
  const [invites, setInvites] = useState<
    Awaited<ReturnType<typeof apiClient.listRegistrationInvites>>["items"]
  >([]);
  const [inviteLabel, setInviteLabel] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteMaxUses, setInviteMaxUses] = useState("1");
  const [creatingInvite, setCreatingInvite] = useState(false);
  const [latestInviteUrl, setLatestInviteUrl] = useState<string | null>(null);
  const [deleteInviteTarget, setDeleteInviteTarget] = useState<
    Awaited<ReturnType<typeof apiClient.listRegistrationInvites>>["items"][number] | null
  >(null);
  const [deletingInvite, setDeletingInvite] = useState(false);

  const loadUsers = useCallback(async () => {
    setLoadingUsers(true);
    try {
      const res = await apiClient.listAdminUsers(page, 20, {
        q: searchQuery.trim() || undefined,
        role: roleFilter || undefined,
        status: statusFilter,
        sort: sortBy,
      });
      setUsers(res.items);
      setTotalPages(Math.max(1, res.pagination.totalPages));
      setTotalItems(res.pagination.totalItems);
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      notify(err instanceof Error ? err.message : "Failed to load users.", "error");
    } finally {
      setLoadingUsers(false);
    }
  }, [page, searchQuery, roleFilter, statusFilter, sortBy, markSessionExpired, notify]);

  const loadRegistration = useCallback(async () => {
    try {
      const [regRes, invitesRes] = await Promise.all([
        apiClient.getAdminRegistrationSettings(),
        apiClient.listRegistrationInvites(),
      ]);
      setRegMode(regRes.registrationMode);
      setInvites(invitesRes.items);
    } catch {
      // Best-effort load
    }
  }, []);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  useEffect(() => {
    void loadRegistration();
  }, [loadRegistration]);

  const handleUpdateUser = async (
    target: UserProfile,
    patch: {
      role?: "USER" | "ADMIN";
      isActive?: boolean;
      approvalStatus?: "approved" | "rejected";
    },
    successMsg: string,
  ) => {
    setUpdatingUserId(target.id);
    try {
      await apiClient.updateAdminUser(target.id, patch);
      notify(successMsg, "success");
      await loadUsers();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to update user.", "error");
    } finally {
      setUpdatingUserId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiClient.deleteAdminUser(deleteTarget.id);
      notify(`Deleted account @${deleteTarget.username}.`, "info");
      setDeleteTarget(null);
      await loadUsers();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to delete user.", "error");
    } finally {
      setDeleting(false);
    }
  };

  const handleSaveRegMode = async (mode: RegistrationMode) => {
    setSavingRegMode(true);
    try {
      const updated = await apiClient.updateAdminRegistrationSettings({ registrationMode: mode });
      setRegMode(updated.registrationMode);
      notify(`Registration policy updated to ${updated.registrationMode}.`, "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to update policy.", "error");
    } finally {
      setSavingRegMode(false);
    }
  };

  const handleAdminPasswordReset = async (target: UserProfile) => {
    setUpdatingUserId(target.id);
    setLatestResetUrl(null);
    try {
      const res = await fetch(
        `/api/v1/admin/users/${encodeURIComponent(target.id)}/password-reset`,
        {
          method: "POST",
          credentials: "include",
        },
      );
      const data = (await res.json().catch(() => ({}))) as {
        delivered?: boolean;
        resetUrl?: string;
        error?: string | { message?: string };
      };
      if (!res.ok) {
        const msg =
          typeof data.error === "object" && data.error?.message
            ? data.error.message
            : t("admin.resetPasswordFailed");
        throw new Error(msg);
      }
      if (data.delivered) {
        notify(t("admin.resetPasswordSentToast", { username: target.username }), "success");
      } else if (data.resetUrl) {
        setLatestResetUrl({ username: target.username, url: data.resetUrl });
        notify(t("admin.resetPasswordLinkCreatedToast", { username: target.username }), "info");
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : t("admin.resetPasswordFailed"), "error");
    } finally {
      setUpdatingUserId(null);
    }
  };

  const handleCreateInvite = async (e: FormEvent) => {
    e.preventDefault();
    setCreatingInvite(true);
    try {
      const created = await apiClient.createRegistrationInvite({
        label: inviteLabel.trim() || undefined,
        maxUses: Math.max(1, Number(inviteMaxUses) || 1),
      });
      const url = `${window.location.origin}/login?invite=${encodeURIComponent(created.token)}`;
      setLatestInviteUrl(url);

      const recipient = inviteEmail.trim();
      if (recipient) {
        const mailRes = await fetch("/api/v1/admin/email/send-invite", {
          method: "POST",
          credentials: "include",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            to: recipient,
            inviteUrl: url,
            label: inviteLabel.trim() || null,
            locale,
          }),
        });
        const mailData = (await mailRes.json().catch(() => ({}))) as { delivered?: boolean };
        if (mailRes.ok && mailData.delivered) {
          notify(t("admin.inviteCreatedAndEmailedToast", { email: recipient }), "success");
        } else {
          notify(t("admin.inviteCreatedEmailFallbackToast"), "info");
        }
      } else {
        notify(t("admin.inviteCreatedToast"), "success");
      }

      setInviteLabel("");
      setInviteEmail("");
      await loadRegistration();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to create invite.", "error");
    } finally {
      setCreatingInvite(false);
    }
  };

  const handleRevokeInvite = async (inviteId: string) => {
    try {
      await apiClient.revokeRegistrationInvite(inviteId);
      notify(t("admin.inviteRevokedToast"), "info");
      await loadRegistration();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to revoke invite.", "error");
    }
  };

  const handleConfirmDeleteInvite = async () => {
    if (!deleteInviteTarget) return;
    setDeletingInvite(true);
    try {
      await apiClient.deleteRegistrationInvite(deleteInviteTarget.id);
      notify(t("admin.inviteDeletedToast"), "info");
      setDeleteInviteTarget(null);
      await loadRegistration();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to delete invite.", "error");
    } finally {
      setDeletingInvite(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Users Management Table (#54, #79) */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Users className="h-4 w-4 text-accent" />
                Users &amp; Approvals ({totalItems})
              </CardTitle>
              <CardDescription>
                Manage accounts, approvals, roles, and suspensions. Role changes are restricted to
                approved, active accounts.
              </CardDescription>
            </div>
            <Button
              size="sm"
              variant="secondary"
              disabled={loadingUsers}
              onClick={() => void loadUsers()}
            >
              <RefreshCw className={loadingUsers ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} />
              Refresh
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Filters Toolbar */}
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
              <Input
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                placeholder={t("admin.usersSearchPlaceholder")}
                aria-label={t("admin.usersSearchPlaceholder")}
                className="pl-9"
              />
            </div>
            <Select
              aria-label={t("admin.usersColStatus")}
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="all">{t("admin.usersAllStatuses")}</option>
              <option value="pending">{t("admin.usersFilterPending")}</option>
              <option value="approved">{t("admin.usersStatusActive")}</option>
              <option value="inactive">{t("admin.usersStatusSuspended")}</option>
              <option value="rejected">{t("admin.usersFilterRejected")}</option>
            </Select>
            <Select
              aria-label={t("admin.usersColRole")}
              value={roleFilter}
              onChange={(e) => {
                setRoleFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">{t("admin.usersAllRoles")}</option>
              <option value="OWNER">OWNER</option>
              <option value="ADMIN">ADMIN</option>
              <option value="USER">USER</option>
            </Select>
            <Select
              aria-label={t("library.sortByLabel")}
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value);
                setPage(1);
              }}
            >
              <option value="newest">{t("admin.usersSortNewest")}</option>
              <option value="oldest">{t("admin.usersSortOldest")}</option>
              <option value="username_asc">Username (A–Z)</option>
            </Select>
          </div>

          {loadingUsers ? (
            <div className="space-y-2">
              <Skeleton className="h-12 w-full rounded-xl" />
              <Skeleton className="h-12 w-full rounded-xl" />
              <Skeleton className="h-12 w-full rounded-xl" />
            </div>
          ) : users.length === 0 ? (
            <p className="py-6 text-center text-sm text-ink-secondary">
              {t("admin.usersNoMatches")}
            </p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-ink/[0.08]">
              <table className="w-full min-w-[680px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-ink/[0.08] bg-canvas-subtle text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    <th className="px-4 py-3">{t("admin.usersColUser")}</th>
                    <th className="px-4 py-3">{t("admin.usersColRole")}</th>
                    <th className="px-4 py-3">{t("admin.usersColStatus")}</th>
                    <th className="px-4 py-3">Joined</th>
                    <th className="px-4 py-3 text-right">{t("admin.usersColActions")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink/[0.06]">
                  {users.map((member) => {
                    const isSelf = member.id === user?.id;
                    const isOwner = member.role === "OWNER";
                    const isBusy = updatingUserId === member.id;
                    const isPending = member.approvalStatus === "pending";
                    const isRejected = member.approvalStatus === "rejected";
                    const isApprovedActive =
                      member.approvalStatus === "approved" && member.isActive;
                    const isSuspended = member.approvalStatus === "approved" && !member.isActive;

                    return (
                      <tr key={member.id} className="transition-colors hover:bg-ink/[0.03]">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2.5">
                            <Avatar
                              src={member.avatarUrl}
                              name={member.displayName ?? member.username}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <div className="truncate font-medium text-ink">
                                {member.displayName ?? member.username}{" "}
                                {isSelf && (
                                  <span className="text-[11px] text-ink-muted">(you)</span>
                                )}
                              </div>
                              <div className="truncate text-[11px] text-ink-secondary">
                                @{member.username}
                                {member.email ? ` · ${member.email}` : ""}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <Badge
                            variant={
                              isOwner ? "warning" : member.role === "ADMIN" ? "accent" : "neutral"
                            }
                          >
                            {member.role}
                          </Badge>
                        </td>
                        <td className="px-4 py-3">
                          {isPending ? (
                            <Badge variant="warning">Pending</Badge>
                          ) : isRejected ? (
                            <Badge variant="danger">Rejected</Badge>
                          ) : isApprovedActive ? (
                            <Badge variant="success">Active</Badge>
                          ) : (
                            <Badge variant="danger">Suspended</Badge>
                          )}
                        </td>
                        <td className="px-4 py-3 text-ink-secondary tabular-nums">
                          {new Date(member.createdAt).toLocaleDateString()}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {isOwner ? (
                            <span className="text-[11px] text-ink-muted">Protected Owner</span>
                          ) : isSelf ? (
                            <span className="text-[11px] text-ink-muted">Current session</span>
                          ) : (
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              {/* Pending: Approve or Reject */}
                              {isPending && (
                                <>
                                  <Button
                                    size="sm"
                                    variant="primary"
                                    disabled={isBusy}
                                    onClick={() =>
                                      void handleUpdateUser(
                                        member,
                                        { approvalStatus: "approved", isActive: true },
                                        `Approved @${member.username}.`,
                                      )
                                    }
                                  >
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                    Approve
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="danger"
                                    disabled={isBusy}
                                    onClick={() =>
                                      void handleUpdateUser(
                                        member,
                                        { approvalStatus: "rejected", isActive: false },
                                        `Rejected @${member.username}.`,
                                      )
                                    }
                                  >
                                    <UserX className="h-3.5 w-3.5" />
                                    Reject
                                  </Button>
                                </>
                              )}

                              {/* Rejected: Approve (restore) or Delete — NEVER Promote (#54) */}
                              {isRejected && (
                                <>
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    disabled={isBusy}
                                    onClick={() =>
                                      void handleUpdateUser(
                                        member,
                                        { approvalStatus: "approved", isActive: true },
                                        `Restored and approved @${member.username}.`,
                                      )
                                    }
                                  >
                                    <UserCheck className="h-3.5 w-3.5" />
                                    Approve
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="danger"
                                    disabled={isBusy}
                                    onClick={() => setDeleteTarget(member)}
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                    Delete
                                  </Button>
                                </>
                              )}

                              {/* Approved & Active: Reset Password, Promote/Demote & Suspend */}
                              {isApprovedActive && (
                                <>
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    disabled={isBusy}
                                    title={t("admin.resetPasswordBtn")}
                                    onClick={() => void handleAdminPasswordReset(member)}
                                  >
                                    <KeyRound className="h-3.5 w-3.5" />
                                    {t("admin.resetPasswordBtn")}
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    disabled={isBusy}
                                    onClick={() =>
                                      void handleUpdateUser(
                                        member,
                                        { role: member.role === "ADMIN" ? "USER" : "ADMIN" },
                                        member.role === "ADMIN"
                                          ? `Demoted @${member.username} to USER.`
                                          : `Promoted @${member.username} to ADMIN.`,
                                      )
                                    }
                                  >
                                    <Shield className="h-3.5 w-3.5" />
                                    {member.role === "ADMIN" ? "Demote" : "Promote"}
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="danger"
                                    disabled={isBusy}
                                    onClick={() =>
                                      void handleUpdateUser(
                                        member,
                                        { isActive: false },
                                        `Suspended @${member.username}.`,
                                      )
                                    }
                                  >
                                    Suspend
                                  </Button>
                                </>
                              )}

                              {/* Suspended: Reactivate or Delete — NEVER Promote (#54) */}
                              {isSuspended && (
                                <>
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    disabled={isBusy}
                                    onClick={() =>
                                      void handleUpdateUser(
                                        member,
                                        { isActive: true },
                                        `Reactivated @${member.username}.`,
                                      )
                                    }
                                  >
                                    <UserCheck className="h-3.5 w-3.5" />
                                    Reactivate
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="danger"
                                    disabled={isBusy}
                                    onClick={() => setDeleteTarget(member)}
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                    Delete
                                  </Button>
                                </>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {latestResetUrl && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-state-amber/30 bg-state-amber/10 px-3.5 py-2.5 text-xs">
              <div className="min-w-0 space-y-0.5">
                <div className="font-medium text-ink">
                  {t("admin.resetLinkFallbackTitle", { username: latestResetUrl.username })}
                </div>
                <code className="block truncate text-ink-secondary">{latestResetUrl.url}</code>
              </div>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  void navigator.clipboard.writeText(latestResetUrl.url);
                  notify(t("admin.resetLinkCopiedToast"), "success");
                }}
              >
                <Copy className="h-3.5 w-3.5" />
                {t("admin.copyLink")}
              </Button>
            </div>
          )}

          {totalPages > 1 && (
            <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
          )}
        </CardContent>
      </Card>

      {/* Consolidated Registration Policy & Invites (#79) */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Link2 className="h-4 w-4 text-accent" />
            Registration Policy &amp; Invites
          </CardTitle>
          <CardDescription>
            Control how new members join this instance and manage invitation links.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-0.5">
              <div className="text-xs font-semibold text-ink">{t("admin.regModeTitle")}</div>
              <p className="text-xs text-ink-secondary">{t("admin.regModeDesc")}</p>
            </div>
            <div className="flex items-center gap-2">
              <Select
                aria-label={t("admin.regModeTitle")}
                value={regMode}
                disabled={savingRegMode}
                onChange={(e) => void handleSaveRegMode(e.target.value as RegistrationMode)}
                className="w-52"
              >
                <option value="open">{t("admin.regModeOpen")}</option>
                <option value="invite_only">{t("admin.regModeInviteOnly")}</option>
                <option value="approval_required">{t("admin.regModeApprovalRequired")}</option>
              </Select>
            </div>
          </div>

          <form
            onSubmit={(e) => void handleCreateInvite(e)}
            className="grid gap-2 border-t border-ink/[0.08] pt-4 sm:grid-cols-6"
          >
            <Input
              value={inviteLabel}
              onChange={(e) => setInviteLabel(e.target.value)}
              placeholder={t("admin.inviteLabelPlaceholder")}
              aria-label={t("admin.inviteLabelPlaceholder")}
              className="sm:col-span-2"
            />
            <Input
              type="email"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder={t("admin.inviteEmailPlaceholder")}
              aria-label={t("admin.inviteEmailPlaceholder")}
              className="sm:col-span-2"
            />
            <Input
              type="number"
              min={1}
              max={100}
              value={inviteMaxUses}
              onChange={(e) => setInviteMaxUses(e.target.value)}
              placeholder={t("admin.inviteMaxUsesPlaceholder")}
              aria-label={t("admin.inviteMaxUsesPlaceholder")}
            />
            <Button type="submit" size="sm" disabled={creatingInvite}>
              <Plus className="h-3.5 w-3.5" />
              {creatingInvite ? t("admin.creatingInvite") : t("admin.createInvite")}
            </Button>
          </form>

          {latestInviteUrl && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-state-emerald/30 bg-state-emerald/10 px-3.5 py-2.5 text-xs">
              <code className="truncate text-state-emerald-pale">{latestInviteUrl}</code>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  void navigator.clipboard.writeText(latestInviteUrl);
                  notify("Invite link copied.", "success");
                }}
              >
                <Copy className="h-3.5 w-3.5" />
                Copy link
              </Button>
            </div>
          )}

          {invites.length > 0 && (
            <div className="space-y-2">
              {invites.map((inv) => {
                const isUsed = inv.useCount >= inv.maxUses;
                const isRevoked = Boolean(inv.revokedAt);
                const isExpired = Boolean(
                  inv.expiresAt && new Date(inv.expiresAt).getTime() <= Date.now(),
                );
                const canRevoke = !isUsed && !isRevoked && !isExpired;

                const badgeVariant = isUsed
                  ? "neutral"
                  : isRevoked
                    ? "danger"
                    : isExpired
                      ? "warning"
                      : "success";
                const statusLabel = isUsed
                  ? t("admin.inviteStatusUsed")
                  : isRevoked
                    ? t("admin.inviteStatusRevoked")
                    : isExpired
                      ? t("admin.inviteStatusExpired")
                      : t("admin.inviteStatusActive");

                return (
                  <div
                    key={inv.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ink/[0.08] bg-canvas-subtle px-3.5 py-2.5 text-xs"
                  >
                    <div className="space-y-0.5">
                      <div className="font-medium text-ink">{inv.label || "Untitled invite"}</div>
                      <div className="text-[11px] text-ink-secondary tabular-nums">
                        Uses: {inv.useCount} / {inv.maxUses} · Created{" "}
                        {new Date(inv.createdAt).toLocaleDateString()}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Badge variant={badgeVariant}>{statusLabel}</Badge>
                      {canRevoke && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void handleRevokeInvite(inv.id)}
                        >
                          <Ban className="h-3.5 w-3.5 text-state-amber-soft" />
                          {t("admin.inviteRevokeBtn")}
                        </Button>
                      )}
                      <Button size="sm" variant="ghost" onClick={() => setDeleteInviteTarget(inv)}>
                        <Trash2 className="h-3.5 w-3.5 text-state-crimson-soft" />
                        {t("admin.inviteDeleteBtn")}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Delete Confirmation Dialog */}
      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title={`Delete @${deleteTarget?.username ?? ""}?`}
        description="This permanently removes the user account and all associated personal data. This action cannot be undone."
      >
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={() => setDeleteTarget(null)}>
            Cancel
          </Button>
          <Button variant="danger" disabled={deleting} onClick={() => void handleConfirmDelete()}>
            {deleting ? "Deleting…" : "Confirm delete"}
          </Button>
        </div>
      </Dialog>
      {/* Delete Invite Confirmation Dialog */}
      <Dialog
        open={Boolean(deleteInviteTarget)}
        onClose={() => setDeleteInviteTarget(null)}
        title={t("admin.inviteDeleteTitle")}
        description={t("admin.inviteDeleteDesc")}
      >
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={() => setDeleteInviteTarget(null)}>
            {t("common.cancel")}
          </Button>
          <Button
            variant="danger"
            disabled={deletingInvite}
            onClick={() => void handleConfirmDeleteInvite()}
          >
            {deletingInvite ? "Deleting…" : t("admin.inviteDeleteBtn")}
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
