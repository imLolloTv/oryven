const STORAGE_VERSION_KEY = "oryven_pwa_boot_version";
const SESSION_RELOADED_KEY = "oryven_pwa_reloaded_version";
const CACHE_BUST_PARAM = "_v";
const MIN_CHECK_INTERVAL_MS = 10_000;

export interface ContainerVersionPayload {
  version: string;
  startedAt?: string;
}

export type VersionCheckResult =
  | { status: "initialized"; version: string }
  | { status: "up-to-date"; version: string }
  | { status: "reloading"; previousVersion: string; version: string }
  | { status: "loop-guarded"; version: string }
  | { status: "unavailable" };

export interface PwaVersionDeps {
  fetchImpl?: typeof fetch;
  localStorage?: Pick<Storage, "getItem" | "setItem">;
  sessionStorage?: Pick<Storage, "getItem" | "setItem">;
  caches?: Pick<CacheStorage, "keys" | "delete">;
  serviceWorker?: {
    getRegistrations: () => Promise<readonly { unregister: () => Promise<boolean> }[]>;
  };
  getCurrentHref?: () => string;
  navigateReplace?: (url: string) => void;
  now?: () => number;
}

/**
 * Removes the temporary `_v` cache-busting query param after a forced reload
 * so the address bar and browser history remain clean.
 */
export function stripVersionQueryParam(
  href: string = window.location.href,
  replaceState: (url: string) => void = (url) => window.history.replaceState(null, "", url),
): boolean {
  try {
    const url = new URL(href);
    if (!url.searchParams.has(CACHE_BUST_PARAM)) {
      return false;
    }
    url.searchParams.delete(CACHE_BUST_PARAM);
    const clean = `${url.pathname}${url.search}${url.hash}`;
    replaceState(clean);
    return true;
  } catch {
    return false;
  }
}

/**
 * Builds a cache-busting URL for the current page by setting `_v=<containerVersion>`.
 * Navigating with `location.replace` to a fresh query URL forces mobile/desktop PWAs
 * (including iOS Safari standalone mode) to bypass HTTP disk cache for `index.html`.
 */
export function buildCacheBustUrl(currentHref: string, version: string): string {
  const url = new URL(currentHref);
  url.searchParams.set(CACHE_BUST_PARAM, version);
  return url.toString();
}

/**
 * Fetches `/version.json` (generated on every web container startup) with `cache: "no-store"`.
 * If the stored PWA version differs from the running container's version, clears Cache Storage,
 * unregisters stale Service Workers, and forces a cache-bypassing reload (with loop protection).
 */
export async function checkPwaContainerVersion(
  deps: PwaVersionDeps = {},
): Promise<VersionCheckResult> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const local =
    deps.localStorage ?? (typeof window !== "undefined" ? window.localStorage : undefined);
  const session =
    deps.sessionStorage ?? (typeof window !== "undefined" ? window.sessionStorage : undefined);
  const cacheStorage = deps.caches ?? (typeof window !== "undefined" ? window.caches : undefined);
  const sw =
    deps.serviceWorker ??
    (typeof navigator !== "undefined" && "serviceWorker" in navigator
      ? navigator.serviceWorker
      : undefined);
  const getHref = deps.getCurrentHref ?? (() => window.location.href);
  const navigateReplace = deps.navigateReplace ?? ((url: string) => window.location.replace(url));
  const now = deps.now ?? Date.now;

  if (!local || !session) {
    return { status: "unavailable" };
  }

  let remoteVersion: string;
  try {
    const res = await fetchImpl(`/version.json?t=${now()}`, {
      cache: "no-store",
      headers: {
        "Cache-Control": "no-cache",
        Pragma: "no-cache",
      },
    });
    if (!res.ok) {
      return { status: "unavailable" };
    }
    const data = (await res.json()) as Partial<ContainerVersionPayload> | null;
    if (!data || typeof data.version !== "string" || data.version.trim().length === 0) {
      return { status: "unavailable" };
    }
    remoteVersion = data.version.trim();
  } catch {
    return { status: "unavailable" };
  }

  let storedVersion: string | null = null;
  try {
    storedVersion = local.getItem(STORAGE_VERSION_KEY);
  } catch {
    return { status: "unavailable" };
  }

  if (!storedVersion) {
    try {
      local.setItem(STORAGE_VERSION_KEY, remoteVersion);
    } catch {
      // Ignore private-mode storage quota errors
    }
    return { status: "initialized", version: remoteVersion };
  }

  if (storedVersion === remoteVersion) {
    return { status: "up-to-date", version: remoteVersion };
  }

  // Anti-loop guard: never reload twice for the same target container version in one session
  let alreadyReloadedFor: string | null = null;
  try {
    alreadyReloadedFor = session.getItem(SESSION_RELOADED_KEY);
  } catch {
    // Ignore
  }

  if (alreadyReloadedFor === remoteVersion) {
    try {
      local.setItem(STORAGE_VERSION_KEY, remoteVersion);
    } catch {
      // Ignore
    }
    return { status: "loop-guarded", version: remoteVersion };
  }

  try {
    local.setItem(STORAGE_VERSION_KEY, remoteVersion);
    session.setItem(SESSION_RELOADED_KEY, remoteVersion);
  } catch {
    // Ignore storage write errors
  }

  // Wipe Cache Storage so stale PWA assets cannot be served after reload
  if (cacheStorage) {
    try {
      const keys = await cacheStorage.keys();
      await Promise.all(keys.map((key) => cacheStorage.delete(key)));
    } catch {
      // Best effort
    }
  }

  // Unregister any stale service workers so the fresh boot takes over immediately
  if (sw) {
    try {
      const registrations = await sw.getRegistrations();
      await Promise.all(registrations.map((reg) => reg.unregister()));
    } catch {
      // Best effort
    }
  }

  navigateReplace(buildCacheBustUrl(getHref(), remoteVersion));
  return {
    status: "reloading",
    previousVersion: storedVersion,
    version: remoteVersion,
  };
}

/**
 * Starts the PWA version watcher on boot and whenever the installed PWA returns
 * to the foreground (`visibilitychange`, BFCache `pageshow`, or `focus`).
 */
export function initPwaVersionWatcher(): () => void {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return () => {};
  }

  stripVersionQueryParam();

  let lastCheckAt = 0;
  let inFlight = false;

  const triggerCheck = (force = false) => {
    const now = Date.now();
    if (inFlight) return;
    if (!force && now - lastCheckAt < MIN_CHECK_INTERVAL_MS) return;
    lastCheckAt = now;
    inFlight = true;
    void checkPwaContainerVersion().finally(() => {
      inFlight = false;
    });
  };

  // Immediate check on app open; register lightweight PWA service worker once version is up-to-date
  triggerCheck(true);
  if ("serviceWorker" in navigator && window.isSecureContext) {
    void navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
      // Ignore SW registration failures in unsupported/private contexts
    });
  }

  const onVisibilityChange = () => {
    if (document.visibilityState === "visible") {
      triggerCheck(false);
    }
  };

  const onPageShow = (event: PageTransitionEvent) => {
    if (event.persisted) {
      triggerCheck(true);
    }
  };

  const onFocus = () => {
    triggerCheck(false);
  };

  document.addEventListener("visibilitychange", onVisibilityChange);
  window.addEventListener("pageshow", onPageShow);
  window.addEventListener("focus", onFocus);

  return () => {
    document.removeEventListener("visibilitychange", onVisibilityChange);
    window.removeEventListener("pageshow", onPageShow);
    window.removeEventListener("focus", onFocus);
  };
}
