import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Dialog,
  Input,
  Select,
  Skeleton,
  Textarea,
  useToast,
} from "@oryven/ui";
import { CheckCircle2, Eye, Flag, RefreshCw, Search, ShieldAlert } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useI18n } from "../../i18n/I18nContext.tsx";

interface ModerationReportItem {
  id: string;
  reporterId: string | null;
  reporterUsername: string | null;
  reporterDisplayName: string | null;
  targetType: string;
  targetId: string;
  category: string;
  reason: string;
  status: string;
  resolvedByUsername: string | null;
  resolutionNote: string | null;
  createdAt: string;
}

interface ModerationActionItem {
  id: string;
  moderatorId: string | null;
  reportId: string | null;
  targetType: string;
  targetId: string;
  action: string;
  reason: string | null;
  createdAt: string;
}

interface ModerationAppealItem {
  id: string;
  userId: string;
  actionId: string;
  reason: string;
  status: string;
  decisionNote: string | null;
  createdAt: string;
}

export function AdminModerationSection() {
  const { t } = useI18n();
  const { notify } = useToast();

  const [reports, setReports] = useState<ModerationReportItem[]>([]);
  const [actions, setActions] = useState<ModerationActionItem[]>([]);
  const [appeals, setAppeals] = useState<ModerationAppealItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [statusFilter, setStatusFilter] = useState("open");
  const [typeFilter, setTypeFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");

  const [selectedReport, setSelectedReport] = useState<ModerationReportItem | null>(null);
  const [resolveAction, setResolveAction] = useState("dismiss");
  const [resolveNote, setResolveNote] = useState("");
  const [resolving, setResolving] = useState(false);

  const [appealNoteById, setAppealNoteById] = useState<Record<string, string>>({});
  const [resolvingAppealId, setResolvingAppealId] = useState<string | null>(null);

  const loadModeration = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (statusFilter !== "all") qs.set("status", statusFilter);
      if (typeFilter !== "all") qs.set("targetType", typeFilter);

      const [reportsRes, actionsRes, appealsRes] = await Promise.all([
        fetch(`/api/v1/moderation/reports?${qs.toString()}`, { credentials: "include" }).then(
          (r) => (r.ok ? r.json() : { items: [] }),
        ),
        fetch("/api/v1/moderation/actions", { credentials: "include" }).then((r) =>
          r.ok ? r.json() : { items: [] },
        ),
        fetch("/api/v1/moderation/appeals", { credentials: "include" }).then((r) =>
          r.ok ? r.json() : { items: [] },
        ),
      ]);

      setReports((reportsRes as { items?: ModerationReportItem[] }).items ?? []);
      setActions((actionsRes as { items?: ModerationActionItem[] }).items ?? []);
      setAppeals((appealsRes as { items?: ModerationAppealItem[] }).items ?? []);
    } catch {
      notify("Failed to load moderation queue.", "error");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, typeFilter, notify]);

  useEffect(() => {
    void loadModeration();
  }, [loadModeration]);

  const filteredReports = reports.filter((r) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      r.category.toLowerCase().includes(q) ||
      r.reason.toLowerCase().includes(q) ||
      (r.reporterUsername ?? "").toLowerCase().includes(q) ||
      r.targetId.toLowerCase().includes(q) ||
      r.targetType.toLowerCase().includes(q)
    );
  });

  const handleResolveReport = async () => {
    if (!selectedReport) return;
    setResolving(true);
    try {
      const res = await fetch(
        `/api/v1/moderation/reports/${encodeURIComponent(selectedReport.id)}/resolve`,
        {
          method: "POST",
          credentials: "include",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            action: resolveAction,
            reason: resolveNote.trim() || "Reviewed by moderator",
          }),
        },
      );
      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
        throw new Error(errBody.error?.message ?? "Failed to resolve report");
      }
      notify("Moderation decision recorded.", "success");
      setSelectedReport(null);
      setResolveNote("");
      await loadModeration();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to resolve report.", "error");
    } finally {
      setResolving(false);
    }
  };

  const handleResolveAppeal = async (appealId: string, status: "upheld" | "overturned") => {
    setResolvingAppealId(appealId);
    try {
      const res = await fetch(
        `/api/v1/moderation/appeals/${encodeURIComponent(appealId)}/resolve`,
        {
          method: "POST",
          credentials: "include",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            status,
            decisionNote: appealNoteById[appealId]?.trim() || undefined,
          }),
        },
      );
      if (!res.ok) throw new Error("Failed to resolve appeal");
      notify(`Appeal marked as ${status}.`, "success");
      await loadModeration();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to resolve appeal.", "error");
    } finally {
      setResolvingAppealId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Moderation Queue Table (#80) */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Flag className="h-4 w-4 text-accent" />
                {t("admin.moderationTitle")} ({filteredReports.length})
              </CardTitle>
              <CardDescription>{t("admin.moderationDesc")}</CardDescription>
            </div>
            <Button
              size="sm"
              variant="secondary"
              disabled={loading}
              onClick={() => void loadModeration()}
            >
              <RefreshCw className={loading ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} />
              {t("admin.refresh")}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-2.5 sm:grid-cols-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
              <Input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t("admin.moderationSearchPlaceholder")}
                aria-label="Search moderation reports"
                className="pl-9"
              />
            </div>
            <Select
              aria-label={t("admin.modFilterStatusAria")}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="open">{t("admin.modStatusOpen")}</option>
              <option value="resolved">{t("admin.modStatusResolved")}</option>
              <option value="dismissed">{t("admin.modStatusDismissed")}</option>
              <option value="all">{t("admin.usersAllStatuses")}</option>
            </Select>
            <Select
              aria-label={t("admin.modFilterTypeAria")}
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
            >
              <option value="all">{t("admin.modAllTypes")}</option>
              <option value="user">{t("admin.usersTab")}</option>
              <option value="review">{t("profile.reviews")}</option>
              <option value="comment">{t("admin.modTypeComments")}</option>
              <option value="collection">{t("profile.collections")}</option>
            </Select>
          </div>

          {loading ? (
            <div className="space-y-2">
              <Skeleton className="h-12 w-full rounded-xl" />
              <Skeleton className="h-12 w-full rounded-xl" />
            </div>
          ) : filteredReports.length === 0 ? (
            <p className="py-6 text-center text-sm text-ink-secondary">
              {t("admin.moderationNoReports")}
            </p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-ink/[0.08]">
              <table className="w-full min-w-[680px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-ink/[0.08] bg-canvas-subtle text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    <th className="px-4 py-3">Target</th>
                    <th className="px-4 py-3">Reporter</th>
                    <th className="px-4 py-3">Category &amp; Reason</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink/[0.06]">
                  {filteredReports.map((rep) => (
                    <tr key={rep.id} className="transition-colors hover:bg-ink/[0.03]">
                      <td className="px-4 py-3">
                        <Badge variant="neutral">{rep.targetType}</Badge>
                        <div className="mt-1 font-mono text-[11px] text-ink-muted">
                          {rep.targetId.slice(0, 8)}…
                        </div>
                      </td>
                      <td className="px-4 py-3 text-ink-secondary">
                        {rep.reporterUsername ? `@${rep.reporterUsername}` : "Unknown"}
                      </td>
                      <td className="max-w-xs px-4 py-3">
                        <div className="font-medium capitalize text-ink">
                          {rep.category.replace("_", " ")}
                        </div>
                        <div className="line-clamp-2 text-[11px] text-ink-secondary">
                          {rep.reason}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={
                            rep.status === "open"
                              ? "warning"
                              : rep.status === "resolved"
                                ? "success"
                                : "neutral"
                          }
                        >
                          {rep.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-ink-secondary tabular-nums">
                        {new Date(rep.createdAt).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          size="sm"
                          variant={rep.status === "open" ? "primary" : "secondary"}
                          onClick={() => {
                            setSelectedReport(rep);
                            setResolveAction(
                              rep.targetType === "user" ? "warn_user" : "hide_content",
                            );
                            setResolveNote(rep.resolutionNote ?? "");
                          }}
                        >
                          <Eye className="h-3.5 w-3.5" />
                          {rep.status === "open" ? "Review" : "Details"}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Appeals Table (#80) */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldAlert className="h-4 w-4 text-ink-secondary" />
            Moderation Appeals ({appeals.length})
          </CardTitle>
          <CardDescription>
            Review user appeals linked to previous moderation actions. Overturning a suspension
            automatically restores the account.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {appeals.length === 0 ? (
            <p className="text-xs text-ink-muted">No moderation appeals submitted.</p>
          ) : (
            <div className="space-y-3">
              {appeals.map((appeal) => (
                <div
                  key={appeal.id}
                  className="space-y-2.5 rounded-xl border border-ink/[0.08] bg-canvas-subtle p-4 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-mono text-[11px] text-ink-secondary">
                      Action ID: {appeal.actionId}
                    </div>
                    <Badge
                      variant={
                        appeal.status === "open"
                          ? "warning"
                          : appeal.status === "overturned"
                            ? "success"
                            : "neutral"
                      }
                    >
                      {appeal.status}
                    </Badge>
                  </div>
                  <p className="text-ink-subtle">{appeal.reason}</p>
                  {appeal.decisionNote && (
                    <p className="text-[11px] text-ink-muted">
                      Decision note: {appeal.decisionNote}
                    </p>
                  )}
                  {appeal.status === "open" && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <Input
                        value={appealNoteById[appeal.id] ?? ""}
                        onChange={(e) =>
                          setAppealNoteById((prev) => ({ ...prev, [appeal.id]: e.target.value }))
                        }
                        placeholder={t("admin.appealDecisionNotePlaceholder")}
                        aria-label={t("admin.appealDecisionNotePlaceholder")}
                        className="max-w-xs"
                      />
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={resolvingAppealId === appeal.id}
                        onClick={() => void handleResolveAppeal(appeal.id, "upheld")}
                      >
                        Uphold decision
                      </Button>
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={resolvingAppealId === appeal.id}
                        onClick={() => void handleResolveAppeal(appeal.id, "overturned")}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Overturn
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Audit Log Table */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Audit Log ({actions.length})</CardTitle>
          <CardDescription>Immutable history of moderation decisions.</CardDescription>
        </CardHeader>
        <CardContent>
          {actions.length === 0 ? (
            <p className="text-xs text-ink-muted">No moderation actions recorded yet.</p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-ink/[0.08]">
              <table className="w-full min-w-[540px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-ink/[0.08] bg-canvas-subtle text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    <th className="px-4 py-2.5">Action</th>
                    <th className="px-4 py-2.5">Target</th>
                    <th className="px-4 py-2.5">Reason</th>
                    <th className="px-4 py-2.5">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink/[0.06]">
                  {actions.slice(0, 25).map((act) => (
                    <tr key={act.id}>
                      <td className="px-4 py-2.5">
                        <Badge variant="neutral">{act.action.replace("_", " ")}</Badge>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-ink-secondary">
                        {act.targetType}:{act.targetId.slice(0, 8)}
                      </td>
                      <td className="px-4 py-2.5 text-ink-subtle">{act.reason ?? "—"}</td>
                      <td className="px-4 py-2.5 text-ink-muted tabular-nums">
                        {new Date(act.createdAt).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Report Detail & Resolution Dialog (#80) */}
      <Dialog
        open={Boolean(selectedReport)}
        onClose={() => setSelectedReport(null)}
        title={`Report details — ${selectedReport?.targetType ?? ""}`}
        description={
          selectedReport
            ? `Reported by ${selectedReport.reporterUsername ? `@${selectedReport.reporterUsername}` : "Unknown"} on ${new Date(selectedReport.createdAt).toLocaleString()}`
            : undefined
        }
      >
        {selectedReport && (
          <div className="space-y-4 text-xs">
            <div className="space-y-1.5 rounded-xl border border-ink/[0.08] bg-canvas-subtle p-3.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold capitalize text-ink">
                  {selectedReport.category.replace("_", " ")}
                </span>
                <Badge variant={selectedReport.status === "open" ? "warning" : "success"}>
                  {selectedReport.status}
                </Badge>
              </div>
              <p className="text-ink-subtle">{selectedReport.reason}</p>
              <div className="font-mono text-[11px] text-ink-muted">
                Target ID: {selectedReport.targetId}
              </div>
            </div>

            {selectedReport.status === "open" ? (
              <div className="space-y-3">
                <div className="space-y-1">
                  <label htmlFor="mod-action" className="block font-medium text-ink-subtle">
                    Moderation action
                  </label>
                  <Select
                    id="mod-action"
                    value={resolveAction}
                    onChange={(e) => setResolveAction(e.target.value)}
                  >
                    <option value="dismiss">{t("admin.modActionDismiss")}</option>
                    {selectedReport.targetType !== "user" && (
                      <>
                        <option value="hide_content">{t("admin.modActionHide")}</option>
                        <option value="restore_content">{t("admin.modActionRestore")}</option>
                      </>
                    )}
                    {selectedReport.targetType === "user" && (
                      <>
                        <option value="warn_user">{t("admin.modActionWarn")}</option>
                        <option value="suspend_user">{t("admin.modActionSuspend")}</option>
                        <option value="unsuspend_user">{t("admin.modActionUnsuspend")}</option>
                      </>
                    )}
                  </Select>
                </div>

                <div className="space-y-1">
                  <label htmlFor="mod-note" className="block font-medium text-ink-subtle">
                    {t("admin.modInternalNoteLabel")}
                  </label>
                  <Textarea
                    id="mod-note"
                    rows={3}
                    value={resolveNote}
                    onChange={(e) => setResolveNote(e.target.value)}
                    placeholder={t("admin.modInternalNotePlaceholder")}
                  />
                </div>

                <div className="flex justify-end gap-2 pt-1">
                  <Button variant="ghost" onClick={() => setSelectedReport(null)}>
                    {t("common.cancel")}
                  </Button>
                  <Button
                    variant={resolveAction === "suspend_user" ? "danger" : "primary"}
                    disabled={resolving}
                    onClick={() => void handleResolveReport()}
                  >
                    {resolving ? "Applying…" : "Apply decision"}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-1 rounded-xl border border-ink/[0.08] bg-canvas-subtle p-3">
                <div className="font-medium text-ink">
                  Resolved by{" "}
                  {selectedReport.resolvedByUsername
                    ? `@${selectedReport.resolvedByUsername}`
                    : "Admin"}
                </div>
                {selectedReport.resolutionNote && (
                  <p className="text-ink-secondary">{selectedReport.resolutionNote}</p>
                )}
              </div>
            )}
          </div>
        )}
      </Dialog>
    </div>
  );
}
