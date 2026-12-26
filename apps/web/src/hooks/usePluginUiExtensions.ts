import type { DeclarativePluginUiDocument } from "@oryven/plugin-sdk";
import { useCallback, useEffect, useState } from "react";
import { useRealtimeRefresh } from "../realtime/RealtimeContext.tsx";

export interface PluginUiExtensionItem {
  pluginId: string;
  pluginName: string;
  pluginVersion?: string;
  pluginDescription?: string;
  id: string;
  point:
    | "settings.page"
    | "media.detail.actions"
    | "media.detail.section"
    | "dashboard.widget"
    | "media.context.action"
    | "navigation.item";
  title: string;
  description?: string;
  route?: string;
  entryUrl?: string;
  entryPath?: string;
  declarativeUi?: DeclarativePluginUiDocument;
  uiSchemaPath?: string;
  adminOnly?: boolean;
}

export function usePluginUiExtensions(enabled = true) {
  const [extensions, setExtensions] = useState<PluginUiExtensionItem[]>([]);
  const [loading, setLoading] = useState(enabled);

  const refresh = useCallback(async () => {
    if (!enabled) {
      setExtensions([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/v1/plugins/ui-extensions", { credentials: "include" });
      if (res.ok) {
        const data = (await res.json()) as { items?: PluginUiExtensionItem[] };
        setExtensions(Array.isArray(data.items) ? data.items : []);
      } else {
        setExtensions([]);
      }
    } catch {
      setExtensions([]);
    } finally {
      setLoading(false);
    }
  }, [enabled]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useRealtimeRefresh(["plugins"], refresh, enabled);

  return { extensions, loading, refresh };
}
