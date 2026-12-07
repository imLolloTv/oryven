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
import { Link, useParams } from "react-router-dom";
import { usePluginUiExtensions } from "../hooks/usePluginUiExtensions.ts";

function isSafeHttpsUrl(raw?: string): boolean {
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function PluginExtensionPage() {
  const { pluginId, extensionId } = useParams<{ pluginId: string; extensionId?: string }>();
  const { extensions, loading } = usePluginUiExtensions();

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl space-y-4">
        <Skeleton className="h-9 w-64 rounded-lg" />
        <Skeleton className="h-48 w-full rounded-xl" />
      </div>
    );
  }

  const matched = extensions.find(
    (ext) => ext.pluginId === pluginId && (!extensionId || ext.id === extensionId),
  );

  if (!matched) {
    return (
      <div className="mx-auto max-w-2xl py-8">
        <EmptyState
          icon={<Puzzle className="h-5 w-5" />}
          title="Plugin page not found"
          description="This plugin extension is not installed, is currently inactive, or does not have ui.register permission."
          action={
            <Link to="/plugins">
              <Button size="sm" variant="secondary">
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to Plugins
              </Button>
            </Link>
          }
        />
      </div>
    );
  }

  const hasSandboxedEntry = isSafeHttpsUrl(matched.entryUrl);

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
              Plugins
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
          <Badge variant="success">
            <ShieldCheck className="h-3 w-3" />
            Sandboxed
          </Badge>
          {hasSandboxedEntry && matched.entryUrl && (
            <a
              href={matched.entryUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs text-accent hover:underline"
            >
              Open standalone
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      </div>

      {hasSandboxedEntry && matched.entryUrl ? (
        <Card className="overflow-hidden">
          <iframe
            title={`${matched.pluginName} — ${matched.title}`}
            src={matched.entryUrl}
            sandbox="allow-scripts allow-forms"
            referrerPolicy="no-referrer"
            className="h-[72dvh] w-full border-0 bg-canvas"
          />
        </Card>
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
              bearer token. To embed an interactive standalone UI in this workspace, declare an
              HTTPS <code>entryUrl</code> on this UI extension in <code>oryven-plugin.json</code>.
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
