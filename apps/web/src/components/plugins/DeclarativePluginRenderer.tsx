import type { DeclarativePluginUiDocument, PluginUiAction, PluginUiNode } from "@oryven/plugin-sdk";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Checkbox,
  EmptyState,
  Input,
  Select,
  Skeleton,
  useToast,
} from "@oryven/ui";
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Info,
  Loader2,
  Puzzle,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useI18n } from "../../i18n/I18nContext.tsx";

export interface DeclarativePluginRendererProps {
  pluginId: string;
  document: DeclarativePluginUiDocument;
  /** Optional contextual params (e.g. mediaType, tmdbId, mediaId, title, locale) */
  context?: Record<string, string | undefined>;
}

function getByPath(obj: unknown, dotPath: string): unknown {
  if (!obj || typeof obj !== "object") return undefined;
  const parts = dotPath.split(".");
  let current: unknown = obj;
  for (const part of parts) {
    if (current === null || current === undefined || typeof current !== "object") {
      return undefined;
    }
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

function interpolateTemplate(
  template: string,
  scope: {
    data: Record<string, unknown>;
    config: Record<string, unknown>;
    state: Record<string, unknown>;
    context: Record<string, string | undefined>;
  },
): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (_m, expr: string) => {
    const val = getByPath(scope, expr);
    if (val === undefined || val === null) return "";
    if (typeof val === "object") return JSON.stringify(val);
    return String(val);
  });
}

function hasMissingConfigBinding(template: string, config: Record<string, unknown>): boolean {
  const bindings = template.matchAll(/\{\{\s*(config\.[A-Za-z0-9_.-]+)\s*\}\}/g);
  for (const match of bindings) {
    const binding = match[1];
    if (!binding) continue;
    const value = getByPath({ config }, binding);
    if (value === undefined || value === null || (typeof value === "string" && !value.trim())) {
      return true;
    }
  }
  return false;
}

function resolveRoutePath(
  pluginId: string,
  rawPath: string,
  context?: Record<string, string | undefined>,
): string {
  const cleanPath = rawPath.startsWith("/") ? rawPath : `/${rawPath}`;
  const url = new URL(
    `/api/v1/p/${encodeURIComponent(pluginId)}${cleanPath}`,
    window.location.origin,
  );
  if (context) {
    for (const [k, v] of Object.entries(context)) {
      if (v !== undefined && v !== "") {
        url.searchParams.set(k, v);
      }
    }
  }
  return `${url.pathname}${url.search}`;
}

export function DeclarativePluginRenderer({
  pluginId,
  document,
  context = {},
}: DeclarativePluginRendererProps) {
  const { notify } = useToast();
  const { t } = useI18n();
  const [configState, setConfigState] = useState<Record<string, unknown>>({});
  const [localState, setLocalState] = useState<Record<string, unknown>>({});
  const [dataState, setDataState] = useState<Record<string, unknown>>({});
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [cfgRes, dataRes] = await Promise.all([
        fetch(`/api/v1/plugins/${encodeURIComponent(pluginId)}/config`, {
          credentials: "include",
        }).catch(() => null),
        document.dataSource?.path
          ? fetch(resolveRoutePath(pluginId, document.dataSource.path, context), {
              credentials: "include",
            }).catch(() => null)
          : Promise.resolve(null),
      ]);

      if (cfgRes?.ok) {
        const cfgJson = (await cfgRes.json().catch(() => ({}))) as {
          config?: Record<string, unknown>;
        };
        if (cfgJson.config && typeof cfgJson.config === "object") {
          setConfigState(cfgJson.config);
        }
      }

      if (dataRes?.ok) {
        const dataJson = (await dataRes.json().catch(() => ({}))) as Record<string, unknown>;
        if (dataJson && typeof dataJson === "object") {
          setDataState(dataJson);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [pluginId, document.dataSource?.path, context]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const scope = {
    data: dataState,
    config: configState,
    state: localState,
    context,
  };

  const readBinding = (bind: string): unknown => {
    if (bind.startsWith("config.")) return getByPath(configState, bind.slice(7));
    if (bind.startsWith("state.")) return getByPath(localState, bind.slice(6));
    return undefined;
  };

  const writeBinding = (bind: string, value: unknown) => {
    if (bind.startsWith("config.")) {
      const key = bind.slice(7);
      setConfigState((prev) => ({ ...prev, [key]: value }));
    } else if (bind.startsWith("state.")) {
      const key = bind.slice(6);
      setLocalState((prev) => ({ ...prev, [key]: value }));
    }
  };

  const executeAction = async (action: PluginUiAction, actionKey: string) => {
    if (action.type === "copy") {
      const resolved = interpolateTemplate(action.value, scope);
      await navigator.clipboard.writeText(resolved).catch(() => {});
      setCopiedKey(actionKey);
      setTimeout(() => setCopiedKey(null), 1800);
      if (action.successMessage) notify(action.successMessage, "success");
      return;
    }

    if (action.type === "link") {
      if (loading) {
        notify(t("plugins.linkConfigurationLoading"), "info");
        return;
      }
      if (hasMissingConfigBinding(action.href, configState)) {
        notify(t("plugins.linkConfigurationMissing"), "error");
        return;
      }
      const href = interpolateTemplate(action.href, scope);
      if (href.startsWith("https://")) {
        window.open(href, "_blank", "noopener,noreferrer");
      }
      return;
    }

    if (action.type === "saveConfig") {
      setBusyAction(actionKey);
      try {
        const res = await fetch(`/api/v1/admin/plugins/${encodeURIComponent(pluginId)}/config`, {
          method: "PUT",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ config: configState }),
        });
        const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
        if (!res.ok) {
          throw new Error(body.error?.message ?? t("plugins.configSaveFailed"));
        }
        notify(action.successMessage ?? t("plugins.configSavedToast"), "success");
      } catch (err) {
        notify(err instanceof Error ? err.message : t("plugins.configSaveFailed"), "error");
      } finally {
        setBusyAction(null);
      }
      return;
    }

    if (action.type === "route") {
      if (action.confirm && !window.confirm(interpolateTemplate(action.confirm, scope))) {
        return;
      }
      setBusyAction(actionKey);
      try {
        const payload: Record<string, unknown> = {};
        if (action.bodyKeys && action.bodyKeys.length > 0) {
          for (const key of action.bodyKeys) {
            payload[key] = localState[key] !== undefined ? localState[key] : configState[key];
          }
        }
        const url = resolveRoutePath(pluginId, action.path, context);
        const res = await fetch(url, {
          method: action.method,
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          ...(action.method !== "GET" ? { body: JSON.stringify(payload) } : {}),
        });
        const body = (await res.json().catch(() => ({}))) as {
          message?: string;
          error?: { message?: string };
        };
        if (!res.ok) {
          throw new Error(body.error?.message ?? `Plugin action failed (HTTP ${res.status})`);
        }
        notify(action.successMessage ?? body.message ?? t("plugins.actionDone"), "success");
        if (action.refreshData) {
          await loadData();
        }
      } catch (err) {
        notify(err instanceof Error ? err.message : t("plugins.actionFailed"), "error");
      } finally {
        setBusyAction(null);
      }
    }
  };

  const renderNode = (node: PluginUiNode, keyPath: string): React.ReactNode => {
    switch (node.type) {
      case "page":
        return (
          <div key={keyPath} className="space-y-5">
            {(node.title || node.description) && (
              <div className="space-y-1">
                {node.title && (
                  <h2 className="text-lg font-semibold text-ink">
                    {interpolateTemplate(node.title, scope)}
                  </h2>
                )}
                {node.description && (
                  <p className="text-sm text-ink-secondary">
                    {interpolateTemplate(node.description, scope)}
                  </p>
                )}
              </div>
            )}
            {node.children.map((child, idx) => renderNode(child, `${keyPath}.${idx}`))}
          </div>
        );

      case "card":
        return (
          <Card key={keyPath}>
            {(node.title || node.description) && (
              <CardHeader>
                {node.title && (
                  <CardTitle className="text-base">
                    {interpolateTemplate(node.title, scope)}
                  </CardTitle>
                )}
                {node.description && (
                  <CardDescription>{interpolateTemplate(node.description, scope)}</CardDescription>
                )}
              </CardHeader>
            )}
            <CardContent className="space-y-4">
              {node.children.map((child, idx) => renderNode(child, `${keyPath}.${idx}`))}
            </CardContent>
          </Card>
        );

      case "section":
        return (
          <section key={keyPath} className="space-y-3">
            {(node.title || node.description) && (
              <div className="space-y-0.5">
                {node.title && (
                  <h3 className="text-sm font-semibold text-ink">
                    {interpolateTemplate(node.title, scope)}
                  </h3>
                )}
                {node.description && (
                  <p className="text-xs text-ink-secondary">
                    {interpolateTemplate(node.description, scope)}
                  </p>
                )}
              </div>
            )}
            {node.children.map((child, idx) => renderNode(child, `${keyPath}.${idx}`))}
          </section>
        );

      case "stack": {
        const gapMap = { xs: "gap-1.5", sm: "gap-2", md: "gap-3", lg: "gap-5" };
        const dirClass = node.direction === "row" ? "flex-row items-center" : "flex-col";
        return (
          <div
            key={keyPath}
            className={`flex ${dirClass} ${node.wrap !== false ? "flex-wrap" : ""} ${gapMap[node.gap ?? "md"]}`}
          >
            {node.children.map((child, idx) => renderNode(child, `${keyPath}.${idx}`))}
          </div>
        );
      }

      case "grid": {
        const colsMap: Record<number, string> = {
          1: "grid-cols-1",
          2: "grid-cols-1 sm:grid-cols-2",
          3: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3",
          4: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4",
        };
        return (
          <div key={keyPath} className={`grid gap-4 ${colsMap[node.columns ?? 2] ?? colsMap[2]}`}>
            {node.children.map((child, idx) => renderNode(child, `${keyPath}.${idx}`))}
          </div>
        );
      }

      case "heading": {
        const text = interpolateTemplate(node.text, scope);
        if (node.level === 2) {
          return (
            <h2 key={keyPath} className="text-lg font-semibold text-ink">
              {text}
            </h2>
          );
        }
        if (node.level === 4) {
          return (
            <h4
              key={keyPath}
              className="text-xs font-semibold uppercase tracking-wider text-ink-muted"
            >
              {text}
            </h4>
          );
        }
        return (
          <h3 key={keyPath} className="text-sm font-semibold text-ink">
            {text}
          </h3>
        );
      }

      case "text":
        return (
          <p
            key={keyPath}
            className={node.muted ? "text-xs text-ink-muted" : "text-sm text-ink-secondary"}
          >
            {interpolateTemplate(node.content, scope)}
          </p>
        );

      case "badge":
        return (
          <Badge key={keyPath} variant={node.variant ?? "neutral"}>
            {interpolateTemplate(node.label, scope)}
          </Badge>
        );

      case "alert": {
        const styles = {
          info: "border-accent/30 bg-accent/10 text-ink",
          success: "border-state-emerald/30 bg-state-emerald/10 text-ink",
          warning: "border-state-amber/30 bg-state-amber/10 text-ink",
          error: "border-state-crimson/30 bg-state-crimson/10 text-state-crimson-pale",
        };
        const Icon =
          node.variant === "success"
            ? CheckCircle2
            : node.variant === "warning"
              ? AlertTriangle
              : node.variant === "error"
                ? AlertCircle
                : Info;
        return (
          <div
            key={keyPath}
            role={node.variant === "error" ? "alert" : "status"}
            className={`flex items-start gap-2.5 rounded-xl border p-3 text-xs ${styles[node.variant ?? "info"]}`}
          >
            <Icon aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="space-y-0.5">
              {node.title && (
                <div className="font-semibold">{interpolateTemplate(node.title, scope)}</div>
              )}
              <div>{interpolateTemplate(node.message, scope)}</div>
            </div>
          </div>
        );
      }

      case "code": {
        const resolvedValue = interpolateTemplate(node.value, scope);
        const isCopied = copiedKey === keyPath;
        return (
          <div key={keyPath} className="space-y-1">
            {node.label && (
              <span className="block text-[11px] font-medium text-ink-secondary">
                {interpolateTemplate(node.label, scope)}
              </span>
            )}
            <div className="flex items-center gap-2">
              <code className="flex-1 truncate rounded-lg border border-ink/[0.1] bg-surface px-2.5 py-1.5 text-xs text-ink-subtle">
                {resolvedValue}
              </code>
              {node.copyable !== false && (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    void navigator.clipboard.writeText(resolvedValue).catch(() => {});
                    setCopiedKey(keyPath);
                    setTimeout(() => setCopiedKey(null), 1800);
                  }}
                >
                  {isCopied ? (
                    <Check aria-hidden="true" className="h-3.5 w-3.5" />
                  ) : (
                    <Copy aria-hidden="true" className="h-3.5 w-3.5" />
                  )}
                  {isCopied ? t("common.copied") : t("common.copy")}
                </Button>
              )}
            </div>
          </div>
        );
      }

      case "divider":
        return <hr key={keyPath} className="border-ink/[0.09]" />;

      case "empty":
        return (
          <EmptyState
            key={keyPath}
            compact
            icon={<Puzzle className="h-5 w-5" />}
            title={interpolateTemplate(node.title, scope)}
            description={node.description ? interpolateTemplate(node.description, scope) : ""}
          />
        );

      case "button": {
        const label = interpolateTemplate(node.label, scope);
        const isBusy = busyAction === keyPath;
        const icon = node.iconPath ? (
          <img
            src={`/api/v1/plugins/${encodeURIComponent(pluginId)}/assets/${node.iconPath}`}
            alt=""
            aria-hidden="true"
            className="h-4 w-4 shrink-0 object-contain"
          />
        ) : null;
        if (
          node.action.type === "link" &&
          !node.action.external &&
          node.action.href.startsWith("/")
        ) {
          return (
            <Link key={keyPath} to={interpolateTemplate(node.action.href, scope)}>
              <Button type="button" size="sm" variant={node.variant ?? "primary"}>
                {icon}
                {label}
              </Button>
            </Link>
          );
        }
        return (
          <Button
            key={keyPath}
            type="button"
            size="sm"
            variant={node.variant ?? "primary"}
            disabled={isBusy}
            onClick={() => void executeAction(node.action, keyPath)}
          >
            {isBusy && <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin" />}
            {icon}
            {node.action.type === "link" && (
              <ExternalLink aria-hidden="true" className="h-3.5 w-3.5" />
            )}
            {label}
          </Button>
        );
      }

      case "input": {
        const rawVal = readBinding(node.bind);
        const strVal = rawVal === undefined || rawVal === null ? "" : String(rawVal);
        const inputId = `plg-ui-${pluginId}-${keyPath}`;
        return (
          <div key={keyPath} className="space-y-1">
            <label htmlFor={inputId} className="block text-xs font-medium text-ink-secondary">
              {interpolateTemplate(node.label, scope)}
            </label>
            <Input
              id={inputId}
              type={node.inputType ?? "text"}
              value={strVal}
              placeholder={
                node.placeholder ? interpolateTemplate(node.placeholder, scope) : undefined
              }
              onChange={(e) => {
                const next =
                  node.inputType === "number"
                    ? e.target.value === ""
                      ? ""
                      : Number(e.target.value)
                    : e.target.value;
                writeBinding(node.bind, next);
              }}
            />
            {node.description && (
              <p className="text-[11px] text-ink-muted">
                {interpolateTemplate(node.description, scope)}
              </p>
            )}
          </div>
        );
      }

      case "toggle": {
        const checked = Boolean(readBinding(node.bind));
        const toggleId = `plg-ui-${pluginId}-${keyPath}`;
        return (
          <label
            key={keyPath}
            htmlFor={toggleId}
            className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-ink/[0.09] bg-canvas-subtle px-3.5 py-2.5"
          >
            <div className="space-y-0.5">
              <div className="text-xs font-medium text-ink">
                {interpolateTemplate(node.label, scope)}
              </div>
              {node.description && (
                <div className="text-[11px] text-ink-muted">
                  {interpolateTemplate(node.description, scope)}
                </div>
              )}
            </div>
            <Checkbox
              id={toggleId}
              checked={checked}
              onChange={(e) => writeBinding(node.bind, e.target.checked)}
            />
          </label>
        );
      }

      case "select": {
        const rawVal = readBinding(node.bind);
        const strVal = rawVal === undefined || rawVal === null ? "" : String(rawVal);
        const selectId = `plg-ui-${pluginId}-${keyPath}`;
        return (
          <div key={keyPath} className="space-y-1">
            <label htmlFor={selectId} className="block text-xs font-medium text-ink-secondary">
              {interpolateTemplate(node.label, scope)}
            </label>
            <Select
              id={selectId}
              value={strVal}
              onChange={(e) => writeBinding(node.bind, e.target.value)}
            >
              {node.options.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </Select>
            {node.description && (
              <p className="text-[11px] text-ink-muted">
                {interpolateTemplate(node.description, scope)}
              </p>
            )}
          </div>
        );
      }

      case "keyValue":
        return (
          <dl
            key={keyPath}
            className="divide-y divide-ink/[0.08] rounded-xl border border-ink/[0.09] bg-canvas-subtle"
          >
            {node.items.map((item) => (
              <div
                key={`${keyPath}.kv.${item.label}.${item.value}`}
                className="flex items-center justify-between gap-4 px-3.5 py-2.5 text-xs"
              >
                <dt className="text-ink-muted">{interpolateTemplate(item.label, scope)}</dt>
                <dd className="font-medium text-ink">{interpolateTemplate(item.value, scope)}</dd>
              </div>
            ))}
          </dl>
        );

      case "list": {
        const rawItems = getByPath(scope, node.itemsBind);
        const items = Array.isArray(rawItems) ? rawItems : [];
        if (items.length === 0) {
          return (
            <p key={keyPath} className="text-xs text-ink-muted">
              {node.emptyText ?? t("plugins.emptyItemsFallback")}
            </p>
          );
        }
        return (
          <ul
            key={keyPath}
            className="divide-y divide-ink/[0.08] rounded-xl border border-ink/[0.09] bg-canvas-subtle"
          >
            {items.map((item, pos) => {
              const rec = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
              const title = String(rec[node.titleKey ?? "title"] ?? "");
              const subtitle = node.subtitleKey ? rec[node.subtitleKey] : undefined;
              const badge = node.badgeKey ? rec[node.badgeKey] : undefined;
              const rowKey = String(rec.id ?? `${title}-${pos}`);
              return (
                <li
                  key={`${keyPath}.li.${rowKey}`}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-medium text-ink">{title}</div>
                    {subtitle !== undefined && subtitle !== null && (
                      <div className="truncate text-[11px] text-ink-muted">{String(subtitle)}</div>
                    )}
                  </div>
                  {badge !== undefined && badge !== null && (
                    <Badge variant="neutral">{String(badge)}</Badge>
                  )}
                </li>
              );
            })}
          </ul>
        );
      }

      case "table": {
        const rawItems = getByPath(scope, node.itemsBind);
        const items = Array.isArray(rawItems) ? rawItems : [];
        if (items.length === 0) {
          return (
            <p key={keyPath} className="text-xs text-ink-muted">
              {node.emptyText ?? t("plugins.emptyRowsFallback")}
            </p>
          );
        }
        return (
          <div
            key={keyPath}
            className="overflow-x-auto rounded-xl border border-ink/[0.09] bg-canvas-subtle"
          >
            <table className="w-full text-left text-xs">
              <thead className="border-b border-ink/[0.09] text-[11px] text-ink-muted">
                <tr>
                  {node.columns.map((col) => (
                    <th key={col.key} className="px-3 py-2 font-medium">
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-ink/[0.07]">
                {items.map((item, pos) => {
                  const rec = (item && typeof item === "object" ? item : {}) as Record<
                    string,
                    unknown
                  >;
                  const rowKey = String(rec.id ?? `${JSON.stringify(rec).slice(0, 40)}-${pos}`);
                  return (
                    <tr key={`${keyPath}.tr.${rowKey}`}>
                      {node.columns.map((col) => (
                        <td key={col.key} className="px-3 py-2 text-ink">
                          {rec[col.key] !== undefined && rec[col.key] !== null
                            ? String(rec[col.key])
                            : "—"}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        );
      }
    }
  };

  if (loading && document.dataSource?.path) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-24 w-full rounded-xl" />
        <Skeleton className="h-32 w-full rounded-xl" />
      </div>
    );
  }

  return <div className="space-y-4">{renderNode(document.root, "root")}</div>;
}
