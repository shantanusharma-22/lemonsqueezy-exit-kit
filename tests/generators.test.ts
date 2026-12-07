import { describe, expect, it } from "vitest";
import {
  generateProviderFiles,
  PROVIDER_SPECS,
} from "../src/lib/generators";
import { SAMPLE_SNAPSHOT } from "../src/lib/sample-snapshot";
import type { TargetProvider } from "../src/lib/types";
import { buildZipArchive } from "../src/lib/zip";

const TARGETS: TargetProvider[] = ["creem", "polar", "paddle"];

describe("target provider import generators", () => {
  for (const target of TARGETS) {
    it(`generates complete self-contained migration files for ${target}`, () => {
      const files = generateProviderFiles(SAMPLE_SNAPSHOT, target);
      const fileNames = files.map((f) => f.path);

      expect(fileNames).toEqual([
        "import-catalog.ts",
        "tier-mapping.json",
        "customers-and-licenses.json",
        "webhook-adapter.ts",
        "README.md",
      ]);

      const importScript = files.find((f) => f.path === "import-catalog.ts")!;
      const envVar = PROVIDER_SPECS[target].envVarName;
      expect(importScript.content).toContain(`process.env.${envVar}`);
      expect(importScript.content).toContain("--dry-run");
      expect(importScript.content).toContain("Idempotency-Key");
      expect(importScript.content).toContain("MANUAL REVIEW: Pay-What-You-Want");

      const mappingDoc = JSON.parse(
        files.find((f) => f.path === "tier-mapping.json")!.content
      ) as {
        targetProvider: string;
        requiredEnvVar: string;
        mappings: Array<{
          sourceVariantId: string;
          targetInterval: string;
          currency: string;
        }>;
      };
      expect(mappingDoc.targetProvider).toBe(target);
      expect(mappingDoc.requiredEnvVar).toBe(envVar);
      expect(mappingDoc.mappings).toHaveLength(4);
      expect(mappingDoc.mappings[0].currency).toBe("USD");
    });
  }

  it("packages generated files into a valid ZIP archive", () => {
    const files = generateProviderFiles(SAMPLE_SNAPSHOT, "polar");
    const zipBytes = buildZipArchive(
      files.map((f) => ({ name: f.path, content: f.content }))
    );
    // PK\x03\x04 local file header magic
    expect(zipBytes[0]).toBe(0x50);
    expect(zipBytes[1]).toBe(0x4b);
    expect(zipBytes[2]).toBe(0x03);
    expect(zipBytes[3]).toBe(0x04);
    expect(zipBytes.length).toBeGreaterThan(500);
  });
});
