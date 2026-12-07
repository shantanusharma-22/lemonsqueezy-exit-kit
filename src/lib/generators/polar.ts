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

export function generatePolarMigrationFiles(
  snapshot: ExitSnapshot,
  customMappings?: ProductTierMapping[]
): GeneratedFile[] {
  const spec = PROVIDER_SPECS.polar;
  const mappings = customMappings ?? buildDefaultTierMappings(snapshot, "polar");
  const variantById = new Map(snapshot.variants.map((v) => [v.sourceId, v]));

  const entries: ImportPayloadEntry[] = mappings
    .filter((m) => m.include)
    .map((m) => {
      const variant = variantById.get(m.sourceVariantId);
      const isRecurring = m.targetInterval !== "one_time";

      const priceObject: Record<string, unknown> = {
        amount_type: variant?.payWhatYouWant ? "custom" : "fixed",
        price_currency: m.currency.toLowerCase(),
        price_amount: m.priceCents,
      };
      if (variant?.payWhatYouWant && variant.minPriceCents !== null) {
        priceObject.minimum_amount = variant.minPriceCents;
      }

      const payload: Record<string, unknown> = {
        name: m.targetName,
        description:
          variant?.description ?? `Migrated from Lemon Squeezy (${m.sourceVariantId})`,
        recurring_interval: isRecurring
          ? spec.intervalMap[m.targetInterval]
          : null,
        prices: [priceObject],
        metadata: {
          lemonsqueezy_product_id: m.sourceProductId,
          lemonsqueezy_variant_id: m.sourceVariantId,
          has_license_keys: Boolean(variant?.hasLicenseKeys),
        },
      };

      if (variant?.hasFreeTrial && variant.trialIntervalCount) {
        payload.trial_interval = variant.trialInterval ?? "day";
        payload.trial_interval_count = variant.trialIntervalCount;
      }

      return {
        sourceProductId: m.sourceProductId,
        sourceVariantId: m.sourceVariantId,
        idempotencyKey: `exitkit-polar-${snapshot.storeId}-${m.sourceVariantId}`,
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
      content: buildTierMappingJson(snapshot, "polar", mappings),
    },
    {
      path: "customers-and-licenses.json",
      language: "json",
      content: buildCustomersAndLicensesJson(snapshot, "polar"),
    },
  ];
}
