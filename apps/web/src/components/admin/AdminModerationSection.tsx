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
  const { t, locale } = useI18n();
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
      notify(t("admin.modLoadFailed"), "error");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, typeFilter, notify, t]);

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
        throw new Error(errBody.error?.message ?? t("admin.modResolveFailed"));
      }
      notify(t("admin.moderationDecisionRecorded"), "success");
      setSelectedReport(null);
      setResolveNote("");
      await loadModeration();
    } catch (err) {
      notify(err instanceof Error ? err.message : t("admin.modResolveFailed"), "error");
    } finally {
      setResolving(false);
    }
  };

  const formatTargetType = (value: string) => {
    switch (value) {
      case "user":
        return t("admin.modTargetUser");
      case "review":
        return t("admin.modTargetReview");
      case "comment":
        return t("admin.modTargetComment");
      case "collection":
        return t("admin.modTargetCollection");
      default:
        return value;
    }
  };

  const formatCategory = (value: string) => {
    switch (value) {
      case "spam":
        return t("admin.modCategorySpam");
      case "harassment":
        return t("admin.modCategoryHarassment");
      case "spoilers":
        return t("admin.modCategorySpoilers");
      case "inappropriate":
        return t("admin.modCategoryInappropriate");
      case "other":
        return t("admin.modCategoryOther");
      default:
        return value.replace("_", " ");
    }
  };

  const formatReportStatus = (value: string) => {
    switch (value) {
      case "open":
        return t("admin.modStatusOpen");
      case "resolved":
        return t("admin.modStatusResolved");
      case "dismissed":
        return t("admin.modStatusDismissed");
      default:
        return value;
    }
  };

  const formatAppealStatus = (value: string) => {
    switch (value) {
      case "open":
        return t("admin.modAppealStatusOpen");
      case "upheld":
        return t("admin.modAppealStatusUpheld");
      case "overturned":
        return t("admin.modAppealStatusOverturned");
      default:
        return value;
    }
  };

  const formatModAction = (value: string) => {
    switch (value) {
      case "dismiss":
        return t("admin.modActionDismiss");
      case "hide_content":
        return t("admin.modActionHide");
      case "restore_content":
        return t("admin.modActionRestore");
      case "warn_user":
        return t("admin.modActionWarn");
      case "suspend_user":
        return t("admin.modActionSuspend");
      case "unsuspend_user":
        return t("admin.modActionUnsuspend");
      default:
        return value.replace("_", " ");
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
      if (!res.ok) throw new Error(t("admin.modAppealResolveFailed"));
      notify(t("admin.modAppealResolvedToast", { status: formatAppealStatus(status) }), "success");
      await loadModeration();
    } catch (err) {
      notify(err instanceof Error ? err.message : t("admin.modAppealResolveFailed"), "error");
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
                aria-label={t("admin.modSearchAria")}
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
                    <th className="px-4 py-3">{t("admin.modColTarget")}</th>
                    <th className="px-4 py-3">{t("admin.modColReporter")}</th>
                    <th className="px-4 py-3">{t("admin.modColCategoryReason")}</th>
                    <th className="px-4 py-3">{t("admin.modColStatus")}</th>
                    <th className="px-4 py-3">{t("admin.modColDate")}</th>
                    <th className="px-4 py-3 text-right">{t("admin.modColActions")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink/[0.06]">
                  {filteredReports.map((rep) => (
                    <tr key={rep.id} className="transition-colors hover:bg-ink/[0.03]">
                      <td className="px-4 py-3">
                        <Badge variant="neutral">{formatTargetType(rep.targetType)}</Badge>
                        <div className="mt-1 font-mono text-[11px] text-ink-muted">
                          {rep.targetId.slice(0, 8)}…
                        </div>
                      </td>
                      <td className="px-4 py-3 text-ink-secondary">
                        {rep.reporterUsername ? `@${rep.reporterUsername}` : t("common.unknown")}
                      </td>
                      <td className="max-w-xs px-4 py-3">
                        <div className="font-medium text-ink">{formatCategory(rep.category)}</div>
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
                          {formatReportStatus(rep.status)}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-ink-secondary tabular-nums">
                        {new Date(rep.createdAt).toLocaleDateString(locale)}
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
                          {rep.status === "open"
                            ? t("admin.moderationReview")
                            : t("admin.modDetailsBtn")}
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
            {t("admin.modAppealsTitle", { count: appeals.length })}
          </CardTitle>
          <CardDescription>{t("admin.modAppealsDesc")}</CardDescription>
        </CardHeader>
        <CardContent>
          {appeals.length === 0 ? (
            <p className="text-xs text-ink-muted">{t("admin.modAppealsEmpty")}</p>
          ) : (
            <div className="space-y-3">
              {appeals.map((appeal) => (
                <div
                  key={appeal.id}
                  className="space-y-2.5 rounded-xl border border-ink/[0.08] bg-canvas-subtle p-4 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-mono text-[11px] text-ink-secondary">
                      {t("admin.modActionIdLabel")} {appeal.actionId}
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
                      {formatAppealStatus(appeal.status)}
                    </Badge>
                  </div>
                  <p className="text-ink-subtle">{appeal.reason}</p>
                  {appeal.decisionNote && (
                    <p className="text-[11px] text-ink-muted">
                      {t("admin.modDecisionNoteLabel")} {appeal.decisionNote}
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
                        {t("admin.modUpholdBtn")}
                      </Button>
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={resolvingAppealId === appeal.id}
                        onClick={() => void handleResolveAppeal(appeal.id, "overturned")}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {t("admin.modOverturnBtn")}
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
          <CardTitle className="text-base">
            {t("admin.modAuditLogTitle", { count: actions.length })}
          </CardTitle>
          <CardDescription>{t("admin.modAuditLogDesc")}</CardDescription>
        </CardHeader>
        <CardContent>
          {actions.length === 0 ? (
            <p className="text-xs text-ink-muted">{t("admin.modAuditLogEmpty")}</p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-ink/[0.08]">
              <table className="w-full min-w-[540px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-ink/[0.08] bg-canvas-subtle text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    <th className="px-4 py-2.5">{t("admin.modColAction")}</th>
                    <th className="px-4 py-2.5">{t("admin.modColTarget")}</th>
                    <th className="px-4 py-2.5">{t("admin.modColReason")}</th>
                    <th className="px-4 py-2.5">{t("admin.modColDate")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink/[0.06]">
                  {actions.slice(0, 25).map((act) => (
                    <tr key={act.id}>
                      <td className="px-4 py-2.5">
                        <Badge variant="neutral">{formatModAction(act.action)}</Badge>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-ink-secondary">
                        {formatTargetType(act.targetType)}:{act.targetId.slice(0, 8)}
                      </td>
                      <td className="px-4 py-2.5 text-ink-subtle">{act.reason ?? "—"}</td>
                      <td className="px-4 py-2.5 text-ink-muted tabular-nums">
                        {new Date(act.createdAt).toLocaleString(locale)}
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
        title={t("admin.modReportDetailsTitle", {
          targetType: selectedReport ? formatTargetType(selectedReport.targetType) : "",
        })}
        description={
          selectedReport
            ? t("admin.modReportedByOn", {
                reporter: selectedReport.reporterUsername
                  ? `@${selectedReport.reporterUsername}`
                  : t("common.unknown"),
                date: new Date(selectedReport.createdAt).toLocaleString(locale),
              })
            : undefined
        }
      >
        {selectedReport && (
          <div className="space-y-4 text-xs">
            <div className="space-y-1.5 rounded-xl border border-ink/[0.08] bg-canvas-subtle p-3.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-ink">
                  {formatCategory(selectedReport.category)}
                </span>
                <Badge variant={selectedReport.status === "open" ? "warning" : "success"}>
                  {formatReportStatus(selectedReport.status)}
                </Badge>
              </div>
              <p className="text-ink-subtle">{selectedReport.reason}</p>
              <div className="font-mono text-[11px] text-ink-muted">
                {t("admin.modTargetIdLabel")} {selectedReport.targetId}
              </div>
            </div>

            {selectedReport.status === "open" ? (
              <div className="space-y-3">
                <div className="space-y-1">
                  <label htmlFor="mod-action" className="block font-medium text-ink-subtle">
                    {t("admin.modActionLabel")}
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
                    {resolving ? t("admin.modApplying") : t("admin.moderationApplyDecision")}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-1 rounded-xl border border-ink/[0.08] bg-canvas-subtle p-3">
                <div className="font-medium text-ink">
                  {t("admin.modResolvedBy")}{" "}
                  {selectedReport.resolvedByUsername
                    ? `@${selectedReport.resolvedByUsername}`
                    : t("admin.modAdminFallback")}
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
