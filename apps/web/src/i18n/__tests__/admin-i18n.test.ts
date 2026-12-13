import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { en } from "../en.ts";
import { it as itDict } from "../it.ts";

describe("Admin area i18n coverage (#12)", () => {
  it("provides complete non-empty English and Italian translations for all admin keys", () => {
    const enKeys = Object.keys(en.admin) as (keyof typeof en.admin)[];
    const itKeys = Object.keys(itDict.admin) as (keyof typeof itDict.admin)[];

    expect(enKeys.length).toBeGreaterThanOrEqual(40);
    expect(itKeys).toEqual(enKeys);

    for (const key of enKeys) {
      expect(en.admin[key].trim().length).toBeGreaterThan(0);
      expect(itDict.admin[key].trim().length).toBeGreaterThan(0);
    }

    expect(en.admin.title).toBe("Administration");
    expect(itDict.admin.title).toBe("Amministrazione");
    expect(en.admin.emailServiceTitle).not.toBe(itDict.admin.emailServiceTitle);
    expect(en.admin.moderationTitle).not.toBe(itDict.admin.moderationTitle);
  });

  it("wires useI18n across all admin page and section components", () => {
    const adminFiles = [
      resolve(__dirname, "../../pages/AdminPage.tsx"),
      resolve(__dirname, "../../components/admin/AdminEmailAndNotificationsCard.tsx"),
      resolve(__dirname, "../../components/admin/AdminUsersSection.tsx"),
      resolve(__dirname, "../../components/admin/AdminModerationSection.tsx"),
    ];

    for (const filePath of adminFiles) {
      const content = readFileSync(filePath, "utf8");
      expect(content).toContain("useI18n");
      expect(content).toMatch(/t\("admin\./);
    }
  });
});
