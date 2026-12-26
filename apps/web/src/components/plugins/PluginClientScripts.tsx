import { useEffect } from "react";
import { useAuth } from "../../contexts/AuthContext.tsx";

interface ClientScriptItem {
  pluginId: string;
  pluginName: string;
  pluginVersion: string;
  id: string;
  scriptUrl: string;
  config: Record<string, unknown>;
}

declare global {
  interface Window {
    __ORYVEN_PLUGIN_CONFIGS__?: Record<string, Record<string, unknown>>;
  }
}

/**
 * Loads permission-approved (`ui.script`) client scripts declared by active Oryven plugins.
 * Runs at the top level of the SPA so global session/security guards (e.g. Pangolin Guard)
 * can protect all routes including standalone PWA sessions.
 */
export function PluginClientScripts() {
  const { user } = useAuth();

  useEffect(() => {
    if (!user) return;
    let cancelled = false;

    async function loadScripts() {
      try {
        const res = await fetch("/api/v1/plugins/client-scripts", {
          credentials: "same-origin",
          cache: "no-store",
        });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { items?: ClientScriptItem[] };
        const items = Array.isArray(data.items) ? data.items : [];
        if (cancelled) return;

        window.__ORYVEN_PLUGIN_CONFIGS__ = window.__ORYVEN_PLUGIN_CONFIGS__ ?? {};

        for (const item of items) {
          window.__ORYVEN_PLUGIN_CONFIGS__[item.pluginId] = item.config ?? {};
          window.dispatchEvent(
            new CustomEvent("oryven:plugin-config-updated", {
              detail: { pluginId: item.pluginId, config: item.config ?? {} },
            }),
          );

          const selector = `script[data-oryven-plugin="${CSS.escape(item.pluginId)}"][data-oryven-script-id="${CSS.escape(item.id)}"]`;
          if (document.querySelector(selector)) continue;

          const scriptEl = document.createElement("script");
          scriptEl.src = item.scriptUrl;
          scriptEl.defer = true;
          scriptEl.dataset.oryvenPlugin = item.pluginId;
          scriptEl.dataset.oryvenScriptId = item.id;
          scriptEl.dataset.oryvenPluginVersion = item.pluginVersion;
          document.head.appendChild(scriptEl);
        }
      } catch {
        // Non-fatal: never block the Oryven shell if plugin scripts endpoint is unreachable
      }
    }

    void loadScripts();

    function onMessage(event: MessageEvent) {
      if (event.origin !== window.location.origin) return;
      const payload = event.data as { type?: string; pluginId?: string } | null;
      if (payload?.type === "oryven:plugin-config-saved") {
        void loadScripts();
      }
    }

    window.addEventListener("message", onMessage);
    return () => {
      cancelled = true;
      window.removeEventListener("message", onMessage);
    };
  }, [user]);

  return null;
}
