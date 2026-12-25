import { updateProfileSchema } from "@oryven/shared";
import { describe, expect, it } from "vitest";

describe("profile locale validation", () => {
  it("accepts valid BCP-47 locale codes", () => {
    expect(updateProfileSchema.safeParse({ locale: "en" }).success).toBe(true);
    expect(updateProfileSchema.safeParse({ locale: "it" }).success).toBe(true);
    expect(updateProfileSchema.safeParse({ locale: "pt-BR" }).success).toBe(true);
  });

  it("rejects malformed locale strings", () => {
    expect(updateProfileSchema.safeParse({ locale: "!!bad!!" }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ locale: "en_US" }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ locale: "123" }).success).toBe(false);
  });
});
