import { describe, expect, it } from "vitest";
import { formatIcsEventSummary, isPlaceholderEpisodeTitle } from "../routes.ts";

describe("ICS calendar event formatting (#134)", () => {
  it("formats TV episodes cleanly and omits placeholder episode names", () => {
    expect(
      formatIcsEventSummary({
        title: "Tulsa King",
        mediaType: "tv_show",
        episodeLabel: "S04E10",
        episodeTitle: "Exit Interview",
      }),
    ).toBe("Tulsa King S04E10 – Exit Interview");

    expect(
      formatIcsEventSummary({
        title: "INVINCIBLE",
        mediaType: "tv_show",
        episodeLabel: "S05E01",
        episodeTitle: "Episodio 1",
      }),
    ).toBe("INVINCIBLE S05E01");

    expect(
      formatIcsEventSummary({
        title: "Severance",
        mediaType: "tv_show",
        episodeLabel: "S03E02",
        episodeTitle: "Episode 2",
      }),
    ).toBe("Severance S03E02");

    expect(
      formatIcsEventSummary({
        title: "Dune: Part Two",
        mediaType: "movie",
      }),
    ).toBe("Dune: Part Two");
  });

  it("detects localized placeholder episode titles", () => {
    expect(isPlaceholderEpisodeTitle("Episodio 1")).toBe(true);
    expect(isPlaceholderEpisodeTitle("Episode 12")).toBe(true);
    expect(isPlaceholderEpisodeTitle("TBA")).toBe(true);
    expect(isPlaceholderEpisodeTitle("")).toBe(true);
    expect(isPlaceholderEpisodeTitle("Exit Interview")).toBe(false);
  });
});
