import type {
  ExitSnapshot,
  ProductTierMapping,
  TargetProvider,
} from "../types";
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
  switch (target) {
    case "creem":
      return generateCreemMigrationFiles(snapshot, customMappings);
    case "polar":
      return generatePolarMigrationFiles(snapshot, customMappings);
    case "paddle":
      return generatePaddleMigrationFiles(snapshot, customMappings);
  }
}
