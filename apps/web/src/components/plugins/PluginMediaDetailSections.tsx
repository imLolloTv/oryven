import { useEffect, useState } from "react";
import { usePluginUiExtensions } from "../../hooks/usePluginUiExtensions.ts";
import { useI18n } from "../../i18n/I18nContext.tsx";
import { DeclarativePluginRenderer } from "./DeclarativePluginRenderer.tsx";

interface PluginMediaDetailSectionsProps {
  point?: "media.detail.actions" | "media.detail.section";
  mediaType: "movie" | "tv";
  tmdbId?: string | null;
  mediaId?: string | null;
  title?: string;
}

function isSafeRelativeEntryPath(raw?: string): boolean {
  if (!raw) return false;
  return /^[A-Za-z0-9._/-]+$/.test(raw) && !raw.includes("..") && !raw.startsWith("/");
}

/**
 * Renders active plugin UI extensions registered for `media.detail.section`
 * directly inside Movie and TV Show detail pages.
 */
export function PluginMediaDetailSections({
  point = "media.detail.section",
  mediaType,
  tmdbId,
  mediaId,
  title,
}: PluginMediaDetailSectionsProps) {
  const { locale } = useI18n();
  const { extensions } = usePluginUiExtensions(true);
  const [heights, setHeights] = useState<Record<string, number>>({});

  const detailExtensions = extensions.filter(
    (ext) =>
      ext.point === point && (Boolean(ext.declarativeUi) || isSafeRelativeEntryPath(ext.entryPath)),
  );

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as { type?: string; extensionId?: string; height?: number } | null;
      if (data?.type === "oryven:resize" && data.extensionId && typeof data.height === "number") {
        const clamped = Math.max(80, Math.min(600, Math.round(data.height)));
        setHeights((prev) => ({ ...prev, [data.extensionId as string]: clamped }));
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  if (detailExtensions.length === 0) return null;

  return (
    <div className={point === "media.detail.actions" ? "contents" : "space-y-4"}>
      {detailExtensions.map((ext) => {
        const params = new URLSearchParams({
          mediaType,
          locale,
          extensionId: ext.id,
        });
        if (tmdbId) params.set("tmdbId", tmdbId);
        if (mediaId) params.set("mediaId", mediaId);
        if (title) params.set("title", title);

        if (ext.declarativeUi) {
          return (
            <section
              key={`${ext.pluginId}:${ext.id}`}
              className={point === "media.detail.actions" ? "contents" : "w-full"}
            >
              <DeclarativePluginRenderer
                pluginId={ext.pluginId}
                document={ext.declarativeUi}
                context={{
                  mediaType,
                  locale,
                  extensionId: ext.id,
                  tmdbId: tmdbId ?? undefined,
                  mediaId: mediaId ?? undefined,
                  title,
                }}
              />
            </section>
          );
        }

        const src = `/api/v1/plugins/${encodeURIComponent(ext.pluginId)}/assets/${ext.entryPath}?${params.toString()}`;
        const frameHeight = heights[ext.id] ?? (point === "media.detail.actions" ? 48 : 180);

        return (
          <section
            key={`${ext.pluginId}:${ext.id}`}
            className={point === "media.detail.actions" ? "inline-flex" : "w-full"}
          >
            <iframe
              src={src}
              title={ext.title}
              sandbox="allow-scripts allow-same-origin allow-downloads allow-popups allow-popups-to-escape-sandbox"
              style={{
                height: `${frameHeight}px`,
                width: point === "media.detail.actions" ? "220px" : "100%",
              }}
              className="rounded-xl border-0 bg-transparent"
            />
          </section>
        );
      })}
    </div>
  );
}

/** Renders plugin actions alongside the built-in actions in the media detail hero. */
export function PluginMediaDetailActions(props: Omit<PluginMediaDetailSectionsProps, "point">) {
  return <PluginMediaDetailSections {...props} point="media.detail.actions" />;
}
