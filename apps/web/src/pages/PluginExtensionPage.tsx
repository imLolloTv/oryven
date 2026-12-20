import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Skeleton,
} from "@oryven/ui";
import { ArrowLeft, ExternalLink, Puzzle, ShieldCheck } from "lucide-react";
import { Link, useLocation, useParams } from "react-router-dom";
import { DeclarativePluginRenderer } from "../components/plugins/DeclarativePluginRenderer.tsx";
import { useDocumentTitle } from "../hooks/useDocumentTitle.ts";
import { usePluginUiExtensions } from "../hooks/usePluginUiExtensions.ts";
import { useI18n } from "../i18n/I18nContext.tsx";

function isSafeHttpsUrl(raw?: string): boolean {
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function isSafeRelativeEntryPath(raw?: string): boolean {
  if (!raw) return false;
  return /^[A-Za-z0-9._/-]+$/.test(raw) && !raw.includes("..") && !raw.startsWith("/");
}

export function PluginExtensionPage() {
  const { t, locale } = useI18n();
  const location = useLocation();
  const { pluginId, extensionId } = useParams<{ pluginId: string; extensionId?: string }>();
  const { extensions, loading } = usePluginUiExtensions();
  const matched = extensions.find(
    (ext) => ext.pluginId === pluginId && (!extensionId || ext.id === extensionId),
  );
  useDocumentTitle(matched?.title);

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl space-y-4">
        <Skeleton className="h-9 w-64 rounded-lg" />
        <Skeleton className="h-48 w-full rounded-xl" />
      </div>
    );
  }

  if (!matched) {
    return (
      <div className="mx-auto max-w-2xl py-8">
        <EmptyState
          icon={<Puzzle className="h-5 w-5" />}
          title={t("plugins.notFoundTitle")}
          description={t("plugins.notFoundDesc")}
          action={
            <Link to="/plugins">
              <Button size="sm" variant="secondary">
                <ArrowLeft className="h-3.5 w-3.5" />
                {t("plugins.backToPlugins")}
              </Button>
            </Link>
          }
        />
      </div>
    );
  }

  const hasBundledEntry = isSafeRelativeEntryPath(matched.entryPath);
  const bundledParams = new URLSearchParams(location.search);
  bundledParams.set("locale", locale);
  const bundledSrc =
    hasBundledEntry && matched.entryPath
      ? `/api/v1/plugins/${encodeURIComponent(matched.pluginId)}/assets/${matched.entryPath}?${bundledParams.toString()}`
      : null;
  const hasSandboxedEntry = isSafeHttpsUrl(matched.entryUrl);
  const iframeSrc = bundledSrc ?? (hasSandboxedEntry ? (matched.entryUrl ?? null) : null);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink/[0.09] pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/plugins"
              className="inline-flex items-center gap-1 text-xs text-ink-muted hover:text-ink"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {t("nav.plugins")}
            </Link>
            <span className="text-xs text-ink-muted">/</span>
            <Badge variant="neutral">{matched.pluginName}</Badge>
            {matched.pluginVersion && (
              <span className="text-xs text-ink-muted">v{matched.pluginVersion}</span>
            )}
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">{matched.title}</h1>
          {(matched.description || matched.pluginDescription) && (
            <p className="text-sm text-ink-secondary">
              {matched.description ?? matched.pluginDescription}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2">
          <Badge variant={matched.declarativeUi ? "accent" : "success"}>
            <ShieldCheck className="h-3 w-3" />
            {matched.declarativeUi ? "Native UI" : "Sandboxed"}
          </Badge>
          {hasSandboxedEntry && matched.entryUrl && !matched.declarativeUi && (
            <a
              href={matched.entryUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs text-accent hover:underline"
            >
              {t("plugins.openStandalone")}
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      </div>

      {matched.declarativeUi ? (
        <DeclarativePluginRenderer
          pluginId={matched.pluginId}
          document={matched.declarativeUi}
          context={{ locale }}
        />
      ) : iframeSrc ? (
        <div className="overflow-hidden rounded-2xl">
          <iframe
            title={`${matched.pluginName} — ${matched.title}`}
            src={iframeSrc}
            sandbox={
              bundledSrc
                ? "allow-scripts allow-forms allow-same-origin allow-top-navigation-by-user-activation"
                : "allow-scripts allow-forms"
            }
            referrerPolicy="no-referrer"
            className="h-[78dvh] w-full border-0 bg-transparent"
          />
        </div>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Out-of-process Plugin Extension</CardTitle>
            <CardDescription>
              Registered at slot <code>{matched.point}</code> by plugin{" "}
              <code>{matched.pluginId}</code>.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-ink-secondary">
            <p>
              This plugin operates out-of-process against <code>/api/v1</code> using its scoped
              bearer token. To render an interactive UI inside Oryven, bundle a UI page (e.g.{" "}
              <code>ui/index.html</code>) and declare <code>entryPath</code> (or an HTTPS{" "}
              <code>entryUrl</code>) on this extension in <code>oryven-plugin.json</code>.
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
