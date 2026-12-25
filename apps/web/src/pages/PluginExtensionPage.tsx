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
import { useCallback, useEffect, useRef, useState } from "react";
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
    (ext) =>
      ext.pluginId === pluginId &&
      (ext.point === "settings.page" || ext.point === "navigation.item") &&
      (!extensionId || ext.id === extensionId),
  );
  useDocumentTitle(matched?.title);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [iframeHeight, setIframeHeight] = useState<number>(640);
  const cleanupObserverRef = useRef<(() => void) | null>(null);

  const measureBundledIframe = useCallback(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    try {
      const doc = iframe.contentDocument;
      if (!doc) return;
      const bodyHeight = doc.body?.scrollHeight ?? 0;
      const docHeight = doc.documentElement?.scrollHeight ?? 0;
      const measured = Math.max(bodyHeight, docHeight);
      if (measured > 0) {
        setIframeHeight(Math.max(420, measured + 24));
      }
    } catch {
      // Cross-origin iframe cannot be measured directly.
    }
  }, []);

  const handleIframeLoad = useCallback(() => {
    cleanupObserverRef.current?.();
    cleanupObserverRef.current = null;
    measureBundledIframe();

    const iframe = iframeRef.current;
    if (!iframe) return;
    try {
      const doc = iframe.contentDocument;
      if (!doc?.body) return;

      const ro = new ResizeObserver(() => measureBundledIframe());
      ro.observe(doc.body);
      ro.observe(doc.documentElement);

      const mo = new MutationObserver(() => measureBundledIframe());
      mo.observe(doc.body, { childList: true, subtree: true, attributes: true });

      const onWinResize = () => measureBundledIframe();
      window.addEventListener("resize", onWinResize);

      cleanupObserverRef.current = () => {
        ro.disconnect();
        mo.disconnect();
        window.removeEventListener("resize", onWinResize);
      };
    } catch {
      // Cross-origin iframe: rely on fallback height.
    }
  }, [measureBundledIframe]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as { type?: string; extensionId?: string; height?: number } | null;
      if (
        data?.type === "oryven:resize" &&
        typeof data.height === "number" &&
        data.height > 0 &&
        (!data.extensionId || data.extensionId === matched?.id)
      ) {
        setIframeHeight(Math.max(420, Math.ceil(data.height) + 24));
      }
    };
    window.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener("message", onMessage);
      cleanupObserverRef.current?.();
      cleanupObserverRef.current = null;
    };
  }, [matched?.id]);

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
  bundledParams.set("extensionId", matched.id);
  const bundledSrc =
    hasBundledEntry && matched.entryPath
      ? `/api/v1/plugins/${encodeURIComponent(matched.pluginId)}/assets/${matched.entryPath}?${bundledParams.toString()}`
      : null;
  const hasSandboxedEntry = isSafeHttpsUrl(matched.entryUrl);
  const iframeSrc = bundledSrc ?? (hasSandboxedEntry ? (matched.entryUrl ?? null) : null);

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-24 lg:pb-8">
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
            {matched.declarativeUi ? t("plugins.nativeUiBadge") : t("plugins.sandboxedBadge")}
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
        <div className="rounded-2xl">
          <iframe
            ref={iframeRef}
            title={`${matched.pluginName} — ${matched.title}`}
            src={iframeSrc}
            onLoad={bundledSrc ? handleIframeLoad : undefined}
            sandbox={
              bundledSrc
                ? "allow-scripts allow-forms allow-same-origin allow-downloads allow-top-navigation-by-user-activation"
                : "allow-scripts allow-forms"
            }
            referrerPolicy="no-referrer"
            scrolling={bundledSrc ? "no" : "auto"}
            style={bundledSrc ? { height: `${iframeHeight}px` } : undefined}
            className={
              bundledSrc
                ? "block w-full border-0 bg-transparent"
                : "block h-[78dvh] w-full border-0 bg-transparent"
            }
          />
        </div>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{matched.title}</CardTitle>
            <CardDescription>{matched.pluginName}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-ink-secondary">
            <p>{matched.description ?? matched.pluginDescription ?? t("plugins.notFoundDesc")}</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
