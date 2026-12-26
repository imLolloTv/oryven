import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  DatePicker,
  Input,
  Pagination,
  Select,
  Skeleton,
  useToast,
} from "@oryven/ui";
import {
  ChevronDown,
  ChevronRight,
  RefreshCw,
  ScrollText,
  Search,
  ShieldAlert,
  Terminal,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useI18n } from "../../i18n/I18nContext.tsx";

interface AuditLogItem {
  id: string;
  logType: "audit" | "system";
  category: string;
  action: string;
  severity: "info" | "warn" | "error" | "critical";
  actorUserId: string | null;
  actorUsername: string | null;
  targetType: string | null;
  targetId: string | null;
  message: string;
  metadata: Record<string, unknown>;
  ipAddress: string | null;
  requestId: string | null;
  createdAt: string;
}

interface AuditLogListResponse {
  items: AuditLogItem[];
  pagination: {
    page: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
  };
}

export function AdminLogsSection() {
  const { t, locale, formatApiError } = useI18n();
  const { notify } = useToast();

  const [items, setItems] = useState<AuditLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalItems, setTotalItems] = useState(0);

  const [logType, setLogType] = useState<string>("");
  const [category, setCategory] = useState<string>("");
  const [severity, setSeverity] = useState<string>("");
  const [actor, setActor] = useState<string>("");
  const [query, setQuery] = useState<string>("");
  const [fromDate, setFromDate] = useState<string>("");
  const [toDate, setToDate] = useState<string>("");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: "25",
      });
      if (logType) params.set("logType", logType);
      if (category) params.set("category", category);
      if (severity) params.set("severity", severity);
      if (actor.trim()) params.set("actor", actor.trim());
      if (query.trim()) params.set("q", query.trim());
      if (fromDate) params.set("from", fromDate);
      if (toDate) params.set("to", toDate);

      const res = await fetch(`/api/v1/admin/logs?${params.toString()}`, {
        credentials: "include",
      });
      if (!res.ok) {
        throw new Error(t("admin.logsLoadFailed"));
      }
      const data = (await res.json()) as AuditLogListResponse;
      setItems(data.items);
      setTotalItems(data.pagination.totalItems);
      setTotalPages(Math.max(1, data.pagination.totalPages));
    } catch (err) {
      notify(formatApiError(err, t("admin.logsLoadFailed")), "error");
    } finally {
      setLoading(false);
    }
  }, [
    page,
    logType,
    category,
    severity,
    actor,
    query,
    fromDate,
    toDate,
    notify,
    t,
    formatApiError,
  ]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  const severityBadgeVariant = (sev: AuditLogItem["severity"]) => {
    if (sev === "critical" || sev === "error") return "danger" as const;
    if (sev === "warn") return "warning" as const;
    return "neutral" as const;
  };

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2">
                <ScrollText className="h-4 w-4 text-accent" />
                {t("admin.logsTitle")} ({totalItems})
              </CardTitle>
              <CardDescription>{t("admin.logsDesc")}</CardDescription>
            </div>
            <Button
              variant="secondary"
              size="sm"
              disabled={loading}
              onClick={() => void loadLogs()}
            >
              <RefreshCw className={loading ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} />
              {t("admin.logsRefresh")}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Filters */}
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            <div className="relative sm:col-span-2">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
              <Input
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                placeholder={t("admin.logsSearchPlaceholder")}
                aria-label={t("admin.logsSearchPlaceholder")}
                className="pl-9"
              />
            </div>

            <Select
              value={logType}
              onChange={(e) => {
                setLogType(e.target.value);
                setPage(1);
              }}
              aria-label={t("admin.logsTypeFilter")}
            >
              <option value="">{t("admin.logsTypeAll")}</option>
              <option value="audit">{t("admin.logsTypeAudit")}</option>
              <option value="system">{t("admin.logsTypeSystem")}</option>
            </Select>

            <Select
              value={severity}
              onChange={(e) => {
                setSeverity(e.target.value);
                setPage(1);
              }}
              aria-label={t("admin.logsSeverityFilter")}
            >
              <option value="">{t("admin.logsSeverityAll")}</option>
              <option value="info">{t("admin.logsSeverityInfo")}</option>
              <option value="warn">{t("admin.logsSeverityWarn")}</option>
              <option value="error">{t("admin.logsSeverityError")}</option>
              <option value="critical">{t("admin.logsSeverityCritical")}</option>
            </Select>

            <Select
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                setPage(1);
              }}
              aria-label={t("admin.logsCategoryFilter")}
            >
              <option value="">{t("admin.logsCategoryAll")}</option>
              <option value="auth">{t("admin.logsCategoryAuth")}</option>
              <option value="users">{t("admin.logsCategoryUsers")}</option>
              <option value="invites">{t("admin.logsCategoryInvites")}</option>
              <option value="instance">{t("admin.logsCategoryInstance")}</option>
              <option value="email">{t("admin.logsCategoryEmail")}</option>
              <option value="plugins">{t("admin.logsCategoryPlugins")}</option>
              <option value="moderation">{t("admin.logsCategoryModeration")}</option>
              <option value="community">{t("admin.logsCategoryCommunity")}</option>
              <option value="library">{t("admin.logsCategoryLibrary")}</option>
              <option value="activity">{t("admin.logsCategoryActivity")}</option>
              <option value="collections">{t("admin.logsCategoryCollections")}</option>
              <option value="calendar">{t("admin.logsCategoryCalendar")}</option>
              <option value="import">{t("admin.logsCategoryImport")}</option>
              <option value="system">{t("admin.logsCategorySystem")}</option>
            </Select>

            <Input
              value={actor}
              onChange={(e) => {
                setActor(e.target.value);
                setPage(1);
              }}
              placeholder={t("admin.logsActorPlaceholder")}
              aria-label={t("admin.logsActorPlaceholder")}
            />

            <DatePicker
              value={fromDate}
              onChange={(val) => {
                setFromDate(val);
                setPage(1);
              }}
              locale={locale}
              clearable
              max={toDate || undefined}
              aria-label={t("admin.logsFromDate")}
            />

            <DatePicker
              value={toDate}
              onChange={(val) => {
                setToDate(val);
                setPage(1);
              }}
              locale={locale}
              clearable
              min={fromDate || undefined}
              aria-label={t("admin.logsToDate")}
            />
          </div>

          {/* Log entries */}
          {loading ? (
            <div className="space-y-2">
              {["s1", "s2", "s3", "s4", "s5", "s6"].map((key) => (
                <Skeleton key={key} className="h-14 w-full rounded-xl" />
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="rounded-xl border border-ink/[0.08] bg-canvas-subtle px-4 py-10 text-center text-xs text-ink-secondary">
              {t("admin.logsEmpty")}
            </div>
          ) : (
            <div className="space-y-2">
              {items.map((entry) => {
                const isExpanded = expandedId === entry.id;
                const hasMetadata = Object.keys(entry.metadata ?? {}).length > 0;
                return (
                  <div
                    key={entry.id}
                    className="rounded-xl border border-ink/[0.08] bg-canvas-subtle px-3.5 py-2.5 text-xs transition-colors hover:border-ink/[0.14]"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant={severityBadgeVariant(entry.severity)}>
                            {entry.severity === "info"
                              ? t("admin.logsSeverityInfo")
                              : entry.severity === "warn"
                                ? t("admin.logsSeverityWarn")
                                : entry.severity === "error"
                                  ? t("admin.logsSeverityError")
                                  : t("admin.logsSeverityCritical")}
                          </Badge>
                          <Badge variant={entry.logType === "system" ? "accent" : "neutral"}>
                            {entry.logType === "system" ? (
                              <Terminal className="h-3 w-3" />
                            ) : (
                              <ShieldAlert className="h-3 w-3" />
                            )}
                            {entry.logType === "system"
                              ? t("admin.logsTypeSystem")
                              : entry.logType === "audit"
                                ? t("admin.logsTypeAudit")
                                : entry.logType}
                          </Badge>
                          <code className="rounded bg-surface px-1.5 py-0.5 text-[11px] font-medium text-ink">
                            {entry.action}
                          </code>
                          {entry.actorUsername && (
                            <span className="text-[11px] text-ink-secondary">
                              {t("admin.logsByActor")}{" "}
                              <span className="font-medium text-ink">@{entry.actorUsername}</span>
                            </span>
                          )}
                        </div>
                        <p className="text-[12.5px] text-ink">{entry.message}</p>
                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-ink-muted tabular-nums">
                          <span>{new Date(entry.createdAt).toLocaleString(locale)}</span>
                          {entry.ipAddress && (
                            <span>
                              {t("admin.logsIpLabel")} {entry.ipAddress}
                            </span>
                          )}
                          {entry.requestId && (
                            <span>
                              {t("admin.logsReqLabel")} {entry.requestId.slice(0, 8)}
                            </span>
                          )}
                        </div>
                      </div>

                      {hasMetadata && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setExpandedId(isExpanded ? null : entry.id)}
                          aria-expanded={isExpanded}
                        >
                          {isExpanded ? (
                            <ChevronDown className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5" />
                          )}
                          {t("admin.logsDetails")}
                        </Button>
                      )}
                    </div>

                    {isExpanded && hasMetadata && (
                      <pre className="mt-2.5 overflow-x-auto rounded-lg border border-ink/[0.08] bg-canvas p-2.5 font-mono text-[11px] text-ink-secondary">
                        {JSON.stringify(entry.metadata, null, 2)}
                      </pre>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {totalPages > 1 && (
            <Pagination
              page={page}
              totalPages={totalPages}
              previousLabel={t("common.previous")}
              nextLabel={t("common.next")}
              ariaLabel={t("common.paginationAria")}
              onPageChange={setPage}
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
