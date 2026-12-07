import type {
  ExitSnapshot,
  MigrationProduct,
  MigrationVariant,
  TargetProvider,
} from "./types";

export interface PlanWarning {
  severity: "warning" | "info";
  code: string;
  itemId: string;
  message: string;
}

export interface MigrationPlanSummary {
  storeId: string;
  storeName: string;
  target: TargetProvider;
  counts: {
    products: number;
    variants: number;
    customers: number;
    subscribers: number;
    activeSubscribers: number;
    pausedSubscribers: number;
    licenseKeys: number;
  };
  estimatedMrrCents: number;
  currency: string;
  productRows: Array<{
    productId: string;
    variantId: string;
    name: string;
    priceFormatted: string;
    interval: string;
    flags: string[];
  }>;
  warnings: PlanWarning[];
}

export function formatMoneyCents(cents: number, currency: string): string {
  const amount = (cents / 100).toFixed(2);
  return `${currency.toUpperCase()} ${amount}`;
}

function collectVariantFlags(
  product: MigrationProduct,
  variant: MigrationVariant,
  target: TargetProvider
): { flags: string[]; warnings: PlanWarning[] } {
  const flags: string[] = [];
  const warnings: PlanWarning[] = [];

  if (variant.payWhatYouWant || product.isPayWhatYouWant) {
    flags.push("PWYW");
    warnings.push({
      severity: "warning",
      code: "PAY_WHAT_YOU_WANT",
      itemId: variant.sourceId,
      message: `${product.name} / ${variant.name} (${variant.sourceId}) uses Pay-What-You-Want pricing; ${target} requires a fixed price tier or manual override.`,
    });
  }

  if (variant.hasFreeTrial) {
    flags.push(
      `Trial(${variant.trialIntervalCount ?? 0}${variant.trialInterval?.[0] ?? "d"})`
    );
  }

  if (variant.hasLicenseKeys) {
    flags.push("LicenseKeys");
    if (target === "paddle") {
      warnings.push({
        severity: "warning",
        code: "PADDLE_CUSTOM_LICENSING",
        itemId: variant.sourceId,
        message: `${product.name} / ${variant.name} issues license keys; Paddle has no native license-key generator, so the webhook adapter must provision keys externally.`,
      });
    }
  }

  if (variant.status !== "published" || product.status !== "published") {
    flags.push("Legacy/Draft");
    warnings.push({
      severity: "info",
      code: "NON_PUBLISHED_VARIANT",
      itemId: variant.sourceId,
      message: `${product.name} / ${variant.name} has status "${variant.status}"; verify whether legacy subscribers still renew on it.`,
    });
  }

  if (
    variant.interval === "day" ||
    (variant.intervalCount > 1 && target === "creem")
  ) {
    flags.push("CustomInterval");
    warnings.push({
      severity: "warning",
      code: "CUSTOM_BILLING_INTERVAL",
      itemId: variant.sourceId,
      message: `${product.name} / ${variant.name} bills every ${variant.intervalCount} ${variant.interval}(s); confirm interval support on ${target}.`,
    });
  }

  return { flags, warnings };
}

export function buildMigrationPlan(
  snapshot: ExitSnapshot,
  target: TargetProvider
): MigrationPlanSummary {
  const warnings: PlanWarning[] = [];
  const productRows: MigrationPlanSummary["productRows"] = [];

  for (const product of snapshot.products) {
    const variants =
      product.variants.length > 0
        ? product.variants
        : snapshot.variants.filter((v) => v.productId === product.sourceId);

    if (variants.length === 0) {
      productRows.push({
        productId: product.sourceId,
        variantId: product.sourceId,
        name: product.name,
        priceFormatted: formatMoneyCents(product.priceCents, product.currency),
        interval: product.interval,
        flags: product.isPayWhatYouWant ? ["PWYW"] : [],
      });
      continue;
    }

    for (const variant of variants) {
      const { flags, warnings: itemWarnings } = collectVariantFlags(
        product,
        variant,
        target
      );
      warnings.push(...itemWarnings);
      productRows.push({
        productId: product.sourceId,
        variantId: variant.sourceId,
        name: `${product.name} — ${variant.name}`,
        priceFormatted: formatMoneyCents(variant.priceCents, variant.currency),
        interval:
          variant.intervalCount > 1 && variant.interval !== "one_time"
            ? `${variant.intervalCount} ${variant.interval}s`
            : variant.interval,
        flags,
      });
    }
  }

  const activeSubscribers = snapshot.subscribers.filter(
    (s) => s.status === "active" || s.status === "on_trial"
  );
  const pausedSubscribers = snapshot.subscribers.filter(
    (s) => s.status === "paused"
  );

  let estimatedMrrCents = 0;
  for (const sub of activeSubscribers) {
    if (sub.interval === "month") {
      estimatedMrrCents += sub.priceCents;
    } else if (sub.interval === "year") {
      estimatedMrrCents += Math.round(sub.priceCents / 12);
    } else if (sub.interval === "week") {
      estimatedMrrCents += Math.round((sub.priceCents * 52) / 12);
    } else if (sub.interval === "day") {
      estimatedMrrCents += sub.priceCents * 30;
    }
  }

  if (pausedSubscribers.length > 0) {
    warnings.push({
      severity: "info",
      code: "PAUSED_SUBSCRIBERS",
      itemId: "subscribers",
      message: `${pausedSubscribers.length} subscriber(s) are currently paused; schedule re-checkout links or preserve pause state manually on ${target}.`,
    });
  }

  if (activeSubscribers.length > 0) {
    warnings.push({
      severity: "info",
      code: "PAYMENT_TOKEN_HANDOFF",
      itemId: "subscribers",
      message: `${activeSubscribers.length} active subscriber(s) cannot have raw card PANs migrated automatically; generate re-checkout or MoR-assisted migration invites.`,
    });
  }

  for (const metaWarning of snapshot.metadata.warnings) {
    if (!warnings.some((w) => w.message === metaWarning)) {
      warnings.push({
        severity: "warning",
        code: "SNAPSHOT_METADATA_WARNING",
        itemId: "metadata",
        message: metaWarning,
      });
    }
  }

  return {
    storeId: snapshot.storeId,
    storeName: snapshot.store.name,
    target,
    counts: {
      products: snapshot.products.length,
      variants: snapshot.variants.length,
      customers: snapshot.customers.length,
      subscribers: snapshot.subscribers.length,
      activeSubscribers: activeSubscribers.length,
      pausedSubscribers: pausedSubscribers.length,
      licenseKeys: snapshot.licenseKeys.length,
    },
    estimatedMrrCents,
    currency: snapshot.store.currency,
    productRows,
    warnings,
  };
}

export function formatMigrationPlanText(plan: MigrationPlanSummary): string {
  const lines: string[] = [];
  lines.push(`LemonSqueezy Exit Plan -> Target: ${plan.target.toUpperCase()}`);
  lines.push(`Store: ${plan.storeName} (${plan.storeId})`);
  lines.push(
    `Estimated Active MRR: ${formatMoneyCents(plan.estimatedMrrCents, plan.currency)}`
  );
  lines.push("");
  lines.push("Summary Counts:");
  lines.push(`  Products:           ${plan.counts.products}`);
  lines.push(`  Variants:           ${plan.counts.variants}`);
  lines.push(`  Customers:          ${plan.counts.customers}`);
  lines.push(
    `  Subscribers:        ${plan.counts.subscribers} (${plan.counts.activeSubscribers} active, ${plan.counts.pausedSubscribers} paused)`
  );
  lines.push(`  License Keys:       ${plan.counts.licenseKeys}`);
  lines.push("");
  lines.push("Catalog & Variants:");
  lines.push(
    "  Variant ID     | Product / Variant                    | Price      | Interval | Flags"
  );
  lines.push(
    "  ---------------+--------------------------------------+------------+----------+--------------------"
  );
  for (const row of plan.productRows) {
    const id = row.variantId.padEnd(14).slice(0, 14);
    const name = row.name.padEnd(36).slice(0, 36);
    const price = row.priceFormatted.padEnd(10).slice(0, 10);
    const interval = row.interval.padEnd(8).slice(0, 8);
    const flags = row.flags.length > 0 ? row.flags.join(", ") : "-";
    lines.push(`  ${id} | ${name} | ${price} | ${interval} | ${flags}`);
  }

  if (plan.warnings.length > 0) {
    lines.push("");
    lines.push(`Warnings & Review Notes (${plan.warnings.length}):`);
    for (const w of plan.warnings) {
      lines.push(`  [${w.severity.toUpperCase()}] ${w.message}`);
    }
  }

  return lines.join("\n");
}
