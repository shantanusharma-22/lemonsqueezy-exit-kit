import type {
  BillingInterval,
  ExitSnapshot,
  MigrationProduct,
  MigrationVariant,
  ProductTierMapping,
  TargetProvider,
} from "../types";

export interface GeneratedFile {
  path: string;
  content: string;
  language: "typescript" | "json" | "markdown";
}

export interface ProviderSpec {
  target: TargetProvider;
  displayName: string;
  envVarName: string;
  baseUrl: string;
  productsEndpoint: string;
  webhookSignatureHeader: string;
  webhookSecretEnvVar: string;
  intervalMap: Record<BillingInterval, string>;
}

export const PROVIDER_SPECS: Record<TargetProvider, ProviderSpec> = {
  creem: {
    target: "creem",
    displayName: "Creem.io",
    envVarName: "CREEM_API_KEY",
    baseUrl: "https://api.creem.io/v1",
    productsEndpoint: "/products",
    webhookSignatureHeader: "creem-signature",
    webhookSecretEnvVar: "CREEM_WEBHOOK_SECRET",
    intervalMap: {
      day: "every-day",
      week: "every-week",
      month: "every-month",
      year: "every-year",
      one_time: "once",
    },
  },
  polar: {
    target: "polar",
    displayName: "Polar",
    envVarName: "POLAR_ACCESS_TOKEN",
    baseUrl: "https://api.polar.sh/v1",
    productsEndpoint: "/products",
    webhookSignatureHeader: "webhook-signature",
    webhookSecretEnvVar: "POLAR_WEBHOOK_SECRET",
    intervalMap: {
      day: "day",
      week: "week",
      month: "month",
      year: "year",
      one_time: "one_time",
    },
  },
  paddle: {
    target: "paddle",
    displayName: "Paddle",
    envVarName: "PADDLE_API_KEY",
    baseUrl: "https://api.paddle.com",
    productsEndpoint: "/products",
    webhookSignatureHeader: "paddle-signature",
    webhookSecretEnvVar: "PADDLE_WEBHOOK_SECRET",
    intervalMap: {
      day: "day",
      week: "week",
      month: "month",
      year: "year",
      one_time: "one_time",
    },
  },
};

function collectMappingNotes(
  product: MigrationProduct,
  variant: MigrationVariant | null,
  target: TargetProvider
): string[] {
  const notes: string[] = [];
  if (variant?.payWhatYouWant || product.isPayWhatYouWant) {
    notes.push(
      `MANUAL REVIEW: Pay-What-You-Want pricing is not natively supported identically on ${target}; verify fixed fallback price.`
    );
  }
  if (variant?.hasFreeTrial) {
    notes.push(
      `TRIAL: ${variant.trialIntervalCount ?? 0} ${variant.trialInterval ?? "day"} free trial configured; verify trial behavior on ${target}.`
    );
  }
  if (variant?.hasLicenseKeys || product.hasLicenseKeys) {
    if (target === "paddle") {
      notes.push(
        "LICENSE KEYS: Paddle does not auto-generate license keys; use the generated webhook adapter on transaction.completed."
      );
    } else {
      notes.push(
        `LICENSE KEYS: Configure license/benefit grant (${variant?.licenseActivationLimit ?? "unlimited"} activations) on ${target}.`
      );
    }
  }
  if (variant && variant.intervalCount > 1 && variant.interval !== "one_time") {
    notes.push(
      `INTERVAL: Multi-unit interval (${variant.intervalCount} ${variant.interval}s) — verify target billing cycle support.`
    );
  }
  if (variant && variant.status !== "published") {
    notes.push(
      `LEGACY: Source variant status is "${variant.status}"; confirm whether to migrate.`
    );
  }
  return notes;
}

export function buildDefaultTierMappings(
  snapshot: ExitSnapshot,
  target: TargetProvider
): ProductTierMapping[] {
  const mappings: ProductTierMapping[] = [];

  for (const product of snapshot.products) {
    const variants =
      product.variants.length > 0
        ? product.variants
        : snapshot.variants.filter((v) => v.productId === product.sourceId);

    if (variants.length === 0) {
      mappings.push({
        sourceProductId: product.sourceId,
        sourceVariantId: product.sourceId,
        sourceName: product.name,
        priceCents: product.priceCents,
        currency: product.currency,
        interval: product.interval,
        targetName: product.name,
        targetProductId: `${target}_prod_${product.sourceId}`,
        targetPriceId: `${target}_price_${product.sourceId}`,
        targetInterval: product.interval,
        include: product.status === "published",
        notes: collectMappingNotes(product, null, target),
      });
      continue;
    }

    for (const variant of variants) {
      mappings.push({
        sourceProductId: product.sourceId,
        sourceVariantId: variant.sourceId,
        sourceName: `${product.name} — ${variant.name}`,
        priceCents: variant.priceCents,
        currency: variant.currency,
        interval: variant.interval,
        targetName: `${product.name} (${variant.name})`,
        targetProductId: `${target}_prod_${variant.sourceId}`,
        targetPriceId: `${target}_price_${variant.sourceId}`,
        targetInterval: variant.interval,
        include: variant.status === "published",
        notes: collectMappingNotes(product, variant, target),
      });
    }
  }

  return mappings;
}

export interface ImportPayloadEntry {
  sourceProductId: string;
  sourceVariantId: string;
  idempotencyKey: string;
  targetProductId: string;
  targetPriceId: string;
  payload: Record<string, unknown>;
  notes: string[];
}

export function buildTierMappingJson(
  snapshot: ExitSnapshot,
  target: TargetProvider,
  mappings: ProductTierMapping[]
): string {
  const spec = PROVIDER_SPECS[target];
  return `${JSON.stringify(
    {
      schemaVersion: "1.0",
      generatedAt: snapshot.exportedAt,
      sourceStoreId: snapshot.storeId,
      targetProvider: target,
      requiredEnvVar: spec.envVarName,
      mappings: mappings.map((m) => ({
        sourceProductId: m.sourceProductId,
        sourceVariantId: m.sourceVariantId,
        sourceName: m.sourceName,
        targetName: m.targetName,
        targetProductId: m.targetProductId,
        targetPriceId: m.targetPriceId,
        priceCents: m.priceCents,
        currency: m.currency.toUpperCase(),
        sourceInterval: m.interval,
        targetInterval: spec.intervalMap[m.targetInterval],
        include: m.include,
        notes: m.notes,
      })),
    },
    null,
    2
  )}\n`;
}

export function buildCustomersAndLicensesJson(
  snapshot: ExitSnapshot,
  target: TargetProvider
): string {
  return `${JSON.stringify(
    {
      schemaVersion: "1.0",
      sourceStoreId: snapshot.storeId,
      targetProvider: target,
      note: "Raw payment card tokens cannot be transferred directly across Merchants of Record. Use recheckoutRequired entries to invite active subscribers to confirm billing on the new provider.",
      customers: snapshot.customers.map((c) => ({
        sourceCustomerId: c.sourceId,
        name: c.name,
        email: c.email,
        country: c.country,
        mrrCents: c.mrrCents,
      })),
      activeSubscribersRequiringRecheckout: snapshot.subscribers
        .filter((s) => s.status === "active" || s.status === "on_trial" || s.status === "paused")
        .map((s) => ({
          sourceSubscriptionId: s.sourceId,
          email: s.email,
          status: s.status,
          sourceProductId: s.productSourceId,
          sourceVariantId: s.variantSourceId,
          priceCents: s.priceCents,
          currency: s.currency,
          interval: s.interval,
          renewsAt: s.renewsAt,
          trialEndsAt: s.trialEndsAt,
          pauseMode: s.pauseMode,
        })),
      licenseKeys: snapshot.licenseKeys.map((k) => ({
        sourceLicenseId: k.sourceId,
        key: k.key,
        customerEmail: k.customerEmail,
        status: k.status,
        sourceProductId: k.productId,
        sourceVariantId: k.variantId,
        activationsUsed: k.activationsUsed,
        activationsLimit: k.activationsLimit,
        expiresAt: k.expiresAt,
      })),
    },
    null,
    2
  )}\n`;
}

export function renderProviderImportScript(
  spec: ProviderSpec,
  entries: ImportPayloadEntry[],
  extraHeadersExpr = ""
): string {
  const headerLines = extraHeadersExpr
    ? `        Authorization: \`Bearer \${apiKey}\`,\n        ${extraHeadersExpr}`
    : `        Authorization: \`Bearer \${apiKey}\`,`;

  const entryBlocks = entries
    .map((entry) => {
      const commentBlock =
        entry.notes.length > 0
          ? entry.notes.map((n) => `  // ${n}`).join("\n") + "\n"
          : "";
      return `${commentBlock}  {
    sourceProductId: ${JSON.stringify(entry.sourceProductId)},
    sourceVariantId: ${JSON.stringify(entry.sourceVariantId)},
    idempotencyKey: ${JSON.stringify(entry.idempotencyKey)},
    payload: ${JSON.stringify(entry.payload, null, 4).replace(/\n/g, "\n    ")},
    notes: ${JSON.stringify(entry.notes)},
  }`;
    })
    .join(",\n");

  return `/**
 * Auto-generated ${spec.displayName} catalog import script by LemonSqueezy Exit Kit.
 *
 * Usage:
 *   ${spec.envVarName}=your_key npx tsx import-catalog.ts --dry-run
 *   ${spec.envVarName}=your_key npx tsx import-catalog.ts
 *
 * Security: API credentials are read exclusively from process.env.${spec.envVarName}.
 */
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const DRY_RUN = process.argv.includes("--dry-run");
const API_BASE = ${JSON.stringify(spec.baseUrl)};
const ENDPOINT = ${JSON.stringify(spec.productsEndpoint)};

interface CatalogEntry {
  sourceProductId: string;
  sourceVariantId: string;
  idempotencyKey: string;
  payload: Record<string, unknown>;
  notes: string[];
}

const CATALOG_ENTRIES: CatalogEntry[] = [
${entryBlocks}
];

async function main() {
  const apiKey = process.env.${spec.envVarName};
  if (!DRY_RUN && (!apiKey || apiKey.trim().length === 0)) {
    throw new Error(
      "Missing ${spec.envVarName} environment variable. Run with --dry-run to preview payloads first."
    );
  }

  const mappingPath = path.resolve(process.cwd(), "tier-mapping.json");
  const mappingDoc = JSON.parse(await readFile(mappingPath, "utf8")) as {
    mappings: Array<Record<string, unknown>>;
  };

  console.log(
    \`[\${DRY_RUN ? "DRY-RUN" : "LIVE"}] Importing \${CATALOG_ENTRIES.length} tier(s) to ${spec.displayName}...\`
  );

  for (const entry of CATALOG_ENTRIES) {
    if (entry.notes.length > 0) {
      for (const note of entry.notes) {
        console.warn(\`  [REVIEW] \${entry.sourceVariantId}: \${note}\`);
      }
    }

    const existing = mappingDoc.mappings.find(
      (m) => m.sourceVariantId === entry.sourceVariantId && typeof m.createdRemoteId === "string"
    );
    if (existing) {
      console.log(
        \`  [SKIP] \${entry.sourceVariantId} already imported as \${String(existing.createdRemoteId)}\`
      );
      continue;
    }

    if (DRY_RUN) {
      console.log(
        \`  [PREVIEW] POST \${API_BASE}\${ENDPOINT} (Idempotency-Key: \${entry.idempotencyKey})\`
      );
      console.log(JSON.stringify(entry.payload, null, 2));
      continue;
    }

    const response = await fetch(\`\${API_BASE}\${ENDPOINT}\`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": entry.idempotencyKey,
${headerLines}
      },
      body: JSON.stringify(entry.payload),
    });

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(
        \`Failed to import \${entry.sourceVariantId}: HTTP \${response.status} \${errorBody}\`
      );
    }

    const created = (await response.json()) as { id?: string; data?: { id?: string } };
    const remoteId = created.id ?? created.data?.id ?? "created";
    const row = mappingDoc.mappings.find(
      (m) => m.sourceVariantId === entry.sourceVariantId
    );
    if (row) {
      row.createdRemoteId = remoteId;
      row.targetProductId = remoteId;
    }
    console.log(\`  [CREATED] \${entry.sourceVariantId} -> \${remoteId}\`);
  }

  if (!DRY_RUN) {
    await writeFile(mappingPath, \`\${JSON.stringify(mappingDoc, null, 2)}\\n\`, "utf8");
    console.log(\`Updated \${mappingPath} with remote target IDs.\`);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
});
`;
}
