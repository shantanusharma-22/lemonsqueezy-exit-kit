import { describe, expect, it } from "vitest";
import { buildMigrationPlan } from "../src/lib/plan";
import { SAMPLE_SNAPSHOT } from "../src/lib/sample-snapshot";
import {
  formatValidationErrors,
  parseSnapshotJson,
  validateExitSnapshot,
} from "../src/lib/validation";

describe("schema validation and migration plan", () => {
  it("validates the anonymized sample snapshot fixture", () => {
    const result = validateExitSnapshot(SAMPLE_SNAPSHOT);
    expect(result.ok).toBe(true);
  });

  it("reports field-level errors on partial or invalid snapshot JSON", () => {
    const invalid = {
      schemaVersion: "2.0",
      exportedAt: "not-a-date",
      storeId: "",
      products: [{ sourceId: "p1", priceCents: -10 }],
    };

    const result = validateExitSnapshot(invalid);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      const text = formatValidationErrors(result.errors);
      expect(text).toContain("$.schemaVersion");
      expect(text).toContain("$.exportedAt");
      expect(text).toContain("$.storeId");
      expect(text).toContain("$.products[0].priceCents");
    }

    const badJson = parseSnapshotJson("{bad json");
    expect(badJson.ok).toBe(false);
  });

  it("computes active MRR and edge-case warnings in buildMigrationPlan", () => {
    const creemPlan = buildMigrationPlan(SAMPLE_SNAPSHOT, "creem");
    expect(creemPlan.counts.products).toBe(3);
    expect(creemPlan.counts.activeSubscribers).toBe(2);
    // 2900/mo + round(29000/12)=2417 -> 5317 cents
    expect(creemPlan.estimatedMrrCents).toBe(5317);
    expect(
      creemPlan.warnings.some((w) => w.code === "PAY_WHAT_YOU_WANT")
    ).toBe(true);

    const paddlePlan = buildMigrationPlan(SAMPLE_SNAPSHOT, "paddle");
    expect(
      paddlePlan.warnings.some((w) => w.code === "PADDLE_CUSTOM_LICENSING")
    ).toBe(true);
  });
});
