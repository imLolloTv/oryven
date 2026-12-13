import { describe, expect, it } from "vitest";
import { formatDocumentTitle, resolveRouteDocumentTitle } from "../useDocumentTitle.ts";

const mockT = (key: string) => {
  const map: Record<string, string> = {
    "nav.home": "Home",
    "nav.discover": "Discover",
    "nav.library": "Library",
    "nav.history": "History",
    "nav.calendar": "Calendar",
    "nav.collections": "Collections",
    "nav.statistics": "Statistics",
    "nav.community": "Community",
    "nav.plugins": "Plugins",
    "nav.profile": "Profile",
    "nav.settings": "Settings",
    "nav.admin": "Admin",
    "pages.signIn": "Sign in",
    "pages.setup": "Setup",
    "pages.onboarding": "Welcome",
    "pages.error": "Error",
    "common.movie": "Movie",
    "common.tvShow": "TV Show",
    "pages.notFound": "Page not found",
  };
  return map[key] ?? key;
};

describe("document title helpers", () => {
  it("formats titles consistently with Oryven suffix", () => {
    expect(formatDocumentTitle("Discover")).toBe("Discover · Oryven");
    expect(formatDocumentTitle("  Inception  ")).toBe("Inception · Oryven");
    expect(formatDocumentTitle("")).toBe("Oryven");
    expect(formatDocumentTitle(null)).toBe("Oryven");
  });

  it("resolves primary, detail fallback, and unknown routes", () => {
    expect(resolveRouteDocumentTitle("/", mockT)).toBe("Home");
    expect(resolveRouteDocumentTitle("/discover", mockT)).toBe("Discover");
    expect(resolveRouteDocumentTitle("/movies/123", mockT)).toBe("Movie");
    expect(resolveRouteDocumentTitle("/tv/tmdb/456", mockT)).toBe("TV Show");
    expect(resolveRouteDocumentTitle("/collections/abc", mockT)).toBe("Collections");
    expect(resolveRouteDocumentTitle("/u/alice", mockT)).toBe("Profile");
    expect(resolveRouteDocumentTitle("/admin/users", mockT)).toBe("Admin");
    expect(resolveRouteDocumentTitle("/unknown-page", mockT)).toBe("Page not found");
  });
});
