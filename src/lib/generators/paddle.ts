import type { ExitSnapshot, ProductTierMapping } from "../types";
import {
  buildCustomersAndLicensesJson,
  buildDefaultTierMappings,
  buildTierMappingJson,
  PROVIDER_SPECS,
  renderProviderImportScript,
  type GeneratedFile,
  type ImportPayloadEntry,
} from "./shared";

export function generatePaddleMigrationFiles(
  snapshot: ExitSnapshot,
  customMappings?: ProductTierMapping[]
): GeneratedFile[] {
  const spec = PROVIDER_SPECS.paddle;
  const mappings = customMappings ?? buildDefaultTierMappings(snapshot, "paddle");
  const variantById = new Map(snapshot.variants.map((v) => [v.sourceId, v]));

  const entries: ImportPayloadEntry[] = mappings
    .filter((m) => m.include)
    .map((m) => {
      const variant = variantById.get(m.sourceVariantId);
      const isRecurring = m.targetInterval !== "one_time";

      const priceDraft: Record<string, unknown> = {
        description: `${m.targetName} price`,
        unit_price: {
          amount: String(m.priceCents),
          currency_code: m.currency.toUpperCase(),
        },
        billing_cycle: isRecurring
          ? {
              interval: spec.intervalMap[m.targetInterval],
              frequency: variant?.intervalCount ?? 1,
            }
          : null,
        custom_data: {
          lemonsqueezy_variant_id: m.sourceVariantId,
        },
      };

      if (variant?.hasFreeTrial && variant.trialIntervalCount) {
        priceDraft.trial_period = {
          interval: variant.trialInterval ?? "day",
          frequency: variant.trialIntervalCount,
        };
      }

      const payload: Record<string, unknown> = {
        name: m.targetName,
        description:
          variant?.description ?? `Migrated from Lemon Squeezy (${m.sourceVariantId})`,
        tax_category: "standard",
        custom_data: {
          lemonsqueezy_product_id: m.sourceProductId,
          lemonsqueezy_variant_id: m.sourceVariantId,
          has_license_keys: Boolean(variant?.hasLicenseKeys),
        },
        prices_to_create: [priceDraft],
      };

      return {
        sourceProductId: m.sourceProductId,
        sourceVariantId: m.sourceVariantId,
        idempotencyKey: `exitkit-paddle-${snapshot.storeId}-${m.sourceVariantId}`,
        targetProductId: m.targetProductId,
        targetPriceId: m.targetPriceId,
        payload,
        notes: m.notes,
      };
    });

  return [
    {
      path: "import-catalog.ts",
      language: "typescript",
      content: renderProviderImportScript(spec, entries),
    },
    {
      path: "tier-mapping.json",
      language: "json",
      content: buildTierMappingJson(snapshot, "paddle", mappings),
    },
    {
      path: "customers-and-licenses.json",
      language: "json",
      content: buildCustomersAndLicensesJson(snapshot, "paddle"),
    },
  ];
}
