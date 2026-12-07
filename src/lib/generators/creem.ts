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

export function generateCreemMigrationFiles(
  snapshot: ExitSnapshot,
  customMappings?: ProductTierMapping[]
): GeneratedFile[] {
  const spec = PROVIDER_SPECS.creem;
  const mappings = customMappings ?? buildDefaultTierMappings(snapshot, "creem");
  const variantById = new Map(snapshot.variants.map((v) => [v.sourceId, v]));

  const entries: ImportPayloadEntry[] = mappings
    .filter((m) => m.include)
    .map((m) => {
      const variant = variantById.get(m.sourceVariantId);
      const billingType = m.targetInterval === "one_time" ? "onetime" : "recurring";
      const payload: Record<string, unknown> = {
        name: m.targetName,
        description:
          variant?.description ?? `Migrated from Lemon Squeezy (${m.sourceVariantId})`,
        price: m.priceCents,
        currency: m.currency.toUpperCase(),
        billing_type: billingType,
        billing_period: spec.intervalMap[m.targetInterval],
        tax_mode: "inclusive",
        custom_fields: [],
        metadata: {
          lemonsqueezy_product_id: m.sourceProductId,
          lemonsqueezy_variant_id: m.sourceVariantId,
        },
      };

      if (variant?.hasFreeTrial && variant.trialIntervalCount) {
        payload.trial_period_days =
          variant.trialInterval === "year"
            ? variant.trialIntervalCount * 365
            : variant.trialInterval === "month"
              ? variant.trialIntervalCount * 30
              : variant.trialInterval === "week"
                ? variant.trialIntervalCount * 7
                : variant.trialIntervalCount;
      }

      if (variant?.hasLicenseKeys) {
        payload.features = [
          {
            type: "license_key",
            activation_limit: variant.licenseActivationLimit ?? 3,
          },
        ];
      }

      return {
        sourceProductId: m.sourceProductId,
        sourceVariantId: m.sourceVariantId,
        idempotencyKey: `exitkit-creem-${snapshot.storeId}-${m.sourceVariantId}`,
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
      content: renderProviderImportScript(spec, entries, '"x-api-key": apiKey,'),
    },
    {
      path: "tier-mapping.json",
      language: "json",
      content: buildTierMappingJson(snapshot, "creem", mappings),
    },
    {
      path: "customers-and-licenses.json",
      language: "json",
      content: buildCustomersAndLicensesJson(snapshot, "creem"),
    },
  ];
}
