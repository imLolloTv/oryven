import { describe, expect, it } from "vitest";
import { type FetchLike, OryvenApiClient, type OryvenApiError } from "../client.ts";

describe("OryvenApiClient", () => {
  it("fetches and validates health response", async () => {
    const mockFetch: FetchLike = async (input) => {
      expect(String(input)).toBe("http://localhost:3001/api/v1/health");
      return new Response(
        JSON.stringify({
          status: "ok",
          service: "oryven-api",
          version: "0.1.0-m0",
          timestamp: new Date().toISOString(),
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    };

    const client = new OryvenApiClient({
      baseUrl: "http://localhost:3001/",
      fetch: mockFetch,
    });
    const result = await client.getHealth();
    expect(result.status).toBe("ok");
    expect(result.service).toBe("oryven-api");
  });

  it("throws typed OryvenApiError on structured API errors", async () => {
    const mockFetch: FetchLike = async () =>
      new Response(
        JSON.stringify({
          error: {
            code: "NOT_FOUND",
            message: "Route not found",
            requestId: "req-123",
          },
        }),
        { status: 404, headers: { "Content-Type": "application/json" } },
      );

    const client = new OryvenApiClient({ baseUrl: "http://localhost:3001", fetch: mockFetch });
    await expect(client.getSystemInfo()).rejects.toMatchObject({
      name: "OryvenApiError",
      status: 404,
      code: "NOT_FOUND",
      requestId: "req-123",
    } satisfies Partial<OryvenApiError>);
  });
});
