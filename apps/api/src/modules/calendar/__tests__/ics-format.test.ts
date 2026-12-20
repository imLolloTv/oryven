import { describe, expect, it } from "vitest";
import { foldIcsLine, formatIcsEventSummary, isPlaceholderEpisodeTitle } from "../routes.ts";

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

  it("folds ICS lines at 75 UTF-8 octets without splitting multibyte characters (#174)", () => {
    const short = "SUMMARY:Dune: Part Two";
    expect(foldIcsLine(short)).toBe(short);

    const longAscii = `SUMMARY:${"A".repeat(120)}`;
    const foldedAscii = foldIcsLine(longAscii);
    const asciiLines = foldedAscii.split("\r\n");
    expect(asciiLines.length).toBeGreaterThan(1);
    for (const part of asciiLines) {
      expect(Buffer.byteLength(part, "utf8")).toBeLessThanOrEqual(75);
    }
    expect(asciiLines[1]?.startsWith(" ")).toBe(true);
    // Unfolding (removing CRLF + single space) restores original line exactly
    expect(foldedAscii.replace(/\r\n /g, "")).toBe(longAscii);

    const longUtf8 = `SUMMARY:L'attacco dei giganti S04E28 – È arrivato il giorno dell'alba 🎬 日本語テスト`;
    const foldedUtf8 = foldIcsLine(longUtf8);
    for (const part of foldedUtf8.split("\r\n")) {
      expect(Buffer.byteLength(part, "utf8")).toBeLessThanOrEqual(75);
    }
    expect(foldedUtf8.replace(/\r\n /g, "")).toBe(longUtf8);
  });
});
