import type {
  ExitSnapshot,
  ProductTierMapping,
  TargetProvider,
} from "../types";
import {
  generateBundleReadme,
  generateWebhookAdapterSource,
} from "../webhooks/generator";
import { generateCreemMigrationFiles } from "./creem";
import { generatePaddleMigrationFiles } from "./paddle";
import { generatePolarMigrationFiles } from "./polar";
import {
  buildDefaultTierMappings,
  PROVIDER_SPECS,
  type GeneratedFile,
} from "./shared";

export { buildDefaultTierMappings, PROVIDER_SPECS };
export type { GeneratedFile };

export function generateProviderFiles(
  snapshot: ExitSnapshot,
  target: TargetProvider,
  customMappings?: ProductTierMapping[]
): GeneratedFile[] {
  const mappings = customMappings ?? buildDefaultTierMappings(snapshot, target);
  let baseFiles: GeneratedFile[];

  switch (target) {
    case "creem":
      baseFiles = generateCreemMigrationFiles(snapshot, mappings);
      break;
    case "polar":
      baseFiles = generatePolarMigrationFiles(snapshot, mappings);
      break;
    case "paddle":
      baseFiles = generatePaddleMigrationFiles(snapshot, mappings);
      break;
  }

  return [
    ...baseFiles,
    {
      path: "webhook-adapter.ts",
      language: "typescript",
      content: generateWebhookAdapterSource(target, mappings),
    },
    {
      path: "README.md",
      language: "markdown",
      content: generateBundleReadme(target),
    },
  ];
}
