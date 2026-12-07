import type {
  BillingInterval,
  ExitSnapshot,
  LemonSqueezyWebhookEventName,
  LicenseKeyStatus,
  MigrationCustomer,
  MigrationLicenseKey,
  MigrationMetadata,
  MigrationProduct,
  MigrationSubscriber,
  MigrationVariant,
  StoreInfo,
  SubscriptionStatus,
  WebhookEventMapping,
} from "./types";

export interface SnapshotValidationError {
  path: string;
  message: string;
}

export type SnapshotValidationResult =
  | { ok: true; snapshot: ExitSnapshot }
  | { ok: false; errors: SnapshotValidationError[] };

const BILLING_INTERVALS = new Set<BillingInterval>([
  "month",
  "year",
  "week",
  "day",
  "one_time",
]);

const SUBSCRIPTION_STATUSES = new Set<SubscriptionStatus>([
  "active",
  "on_trial",
  "paused",
  "past_due",
  "unpaid",
  "cancelled",
  "expired",
]);

const LICENSE_STATUSES = new Set<LicenseKeyStatus>([
  "active",
  "inactive",
  "expired",
  "disabled",
]);

const CUSTOMER_STATUSES = new Set<MigrationCustomer["status"]>([
  "subscribed",
  "unsubscribed",
  "archived",
  "requires_verification",
  "invalid_email",
  "bounced",
]);

const LICENSE_UNITS = new Set<
  NonNullable<MigrationVariant["licenseLengthUnit"]>
>(["days", "months", "years", "unlimited"]);

const WEBHOOK_EVENTS = new Set<LemonSqueezyWebhookEventName>([
  "subscription_created",
  "subscription_updated",
  "subscription_cancelled",
  "subscription_resumed",
  "subscription_expired",
  "subscription_paused",
  "subscription_unpaused",
  "subscription_payment_success",
  "subscription_payment_failed",
  "order_created",
  "license_key_created",
]);

export const DEFAULT_WEBHOOK_MAPPINGS: WebhookEventMapping[] = [
  {
    sourceEvent: "subscription_created",
    targetEvents: {
      creem: ["subscription.active", "checkout.completed"],
      polar: ["subscription.created", "subscription.active"],
      paddle: ["subscription.created", "subscription.activated"],
    },
    notes: "Triggered when a customer starts a new recurring subscription.",
  },
  {
    sourceEvent: "subscription_updated",
    targetEvents: {
      creem: ["subscription.update", "subscription.paid"],
      polar: ["subscription.updated"],
      paddle: ["subscription.updated"],
    },
    notes: "Triggered on plan changes, renewals, or status updates.",
  },
  {
    sourceEvent: "subscription_cancelled",
    targetEvents: {
      creem: ["subscription.canceled", "subscription.scheduled_cancel"],
      polar: ["subscription.canceled", "subscription.revoked"],
      paddle: ["subscription.canceled"],
    },
    notes: "Triggered when a subscription is cancelled or scheduled to cancel.",
  },
  {
    sourceEvent: "subscription_paused",
    targetEvents: {
      creem: ["subscription.paused"],
      polar: ["subscription.updated"],
      paddle: ["subscription.paused"],
    },
    notes: "Polar handles pauses via subscription status fields on update.",
  },
  {
    sourceEvent: "subscription_resumed",
    targetEvents: {
      creem: ["subscription.active"],
      polar: ["subscription.uncanceled"],
      paddle: ["subscription.resumed"],
    },
    notes: "Triggered when a paused or scheduled-cancel subscription resumes.",
  },
  {
    sourceEvent: "order_created",
    targetEvents: {
      creem: ["checkout.completed"],
      polar: ["order.created", "order.paid"],
      paddle: ["transaction.completed"],
    },
    notes: "Triggered for one-time purchases and initial checkout orders.",
  },
  {
    sourceEvent: "license_key_created",
    targetEvents: {
      creem: ["checkout.completed"],
      polar: ["benefit_grant.created"],
      paddle: ["transaction.completed"],
    },
    notes: "Creem & Polar expose license keys/grants via order or benefit events; Paddle requires custom license issuance on transaction.completed.",
  },
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function isBoolean(value: unknown): value is boolean {
  return typeof value === "boolean";
}

function isIsoDateString(value: unknown): value is string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}

function pushError(
  errors: SnapshotValidationError[],
  path: string,
  message: string
): void {
  errors.push({ path, message });
}

function validateVariant(
  raw: unknown,
  path: string,
  errors: SnapshotValidationError[]
): MigrationVariant | null {
  if (!isRecord(raw)) {
    pushError(errors, path, "Expected variant object.");
    return null;
  }

  if (!isNonEmptyString(raw.sourceId)) {
    pushError(errors, `${path}.sourceId`, "Must be a non-empty string.");
  }
  if (!isNonEmptyString(raw.productId)) {
    pushError(errors, `${path}.productId`, "Must be a non-empty string.");
  }
  if (!isNonEmptyString(raw.name)) {
    pushError(errors, `${path}.name`, "Must be a non-empty string.");
  }
  if (!isNonEmptyString(raw.slug)) {
    pushError(errors, `${path}.slug`, "Must be a non-empty string.");
  }
  if (!isNullableString(raw.description)) {
    pushError(errors, `${path}.description`, "Must be a string or null.");
  }
  if (!isNonNegativeInt(raw.priceCents)) {
    pushError(errors, `${path}.priceCents`, "Must be a non-negative integer.");
  }
  if (!isNonEmptyString(raw.currency) || raw.currency.length !== 3) {
    pushError(errors, `${path}.currency`, "Must be a 3-letter ISO currency code.");
  }
  if (typeof raw.interval !== "string" || !BILLING_INTERVALS.has(raw.interval as BillingInterval)) {
    pushError(
      errors,
      `${path}.interval`,
      "Must be one of: month, year, week, day, one_time."
    );
  }
  if (!isNonNegativeInt(raw.intervalCount) || raw.intervalCount < 1) {
    pushError(errors, `${path}.intervalCount`, "Must be an integer >= 1.");
  }
  if (!isBoolean(raw.isSubscription)) {
    pushError(errors, `${path}.isSubscription`, "Must be a boolean.");
  }
  if (!isBoolean(raw.hasFreeTrial)) {
    pushError(errors, `${path}.hasFreeTrial`, "Must be a boolean.");
  }
  if (
    raw.trialInterval !== null &&
    (typeof raw.trialInterval !== "string" ||
      raw.trialInterval === "one_time" ||
      !BILLING_INTERVALS.has(raw.trialInterval as BillingInterval))
  ) {
    pushError(
      errors,
      `${path}.trialInterval`,
      "Must be day, week, month, year, or null."
    );
  }
  if (
    raw.trialIntervalCount !== null &&
    (!isNonNegativeInt(raw.trialIntervalCount) || raw.trialIntervalCount < 1)
  ) {
    pushError(errors, `${path}.trialIntervalCount`, "Must be integer >= 1 or null.");
  }
  if (!isBoolean(raw.payWhatYouWant)) {
    pushError(errors, `${path}.payWhatYouWant`, "Must be a boolean.");
  }
  if (raw.minPriceCents !== null && !isNonNegativeInt(raw.minPriceCents)) {
    pushError(errors, `${path}.minPriceCents`, "Must be non-negative integer or null.");
  }
  if (!isBoolean(raw.hasLicenseKeys)) {
    pushError(errors, `${path}.hasLicenseKeys`, "Must be a boolean.");
  }
  if (
    raw.licenseActivationLimit !== null &&
    !isNonNegativeInt(raw.licenseActivationLimit)
  ) {
    pushError(
      errors,
      `${path}.licenseActivationLimit`,
      "Must be non-negative integer or null."
    );
  }
  if (
    raw.licenseLengthValue !== null &&
    !isNonNegativeInt(raw.licenseLengthValue)
  ) {
    pushError(
      errors,
      `${path}.licenseLengthValue`,
      "Must be non-negative integer or null."
    );
  }
  if (
    raw.licenseLengthUnit !== null &&
    (typeof raw.licenseLengthUnit !== "string" ||
      !LICENSE_UNITS.has(
        raw.licenseLengthUnit as NonNullable<MigrationVariant["licenseLengthUnit"]>
      ))
  ) {
    pushError(
      errors,
      `${path}.licenseLengthUnit`,
      "Must be days, months, years, unlimited, or null."
    );
  }
  if (
    raw.status !== "published" &&
    raw.status !== "draft" &&
    raw.status !== "pending"
  ) {
    pushError(errors, `${path}.status`, "Must be published, draft, or pending.");
  }
  if (!isNonNegativeInt(raw.sort)) {
    pushError(errors, `${path}.sort`, "Must be a non-negative integer.");
  }

  return raw as unknown as MigrationVariant;
}

function validateProduct(
  raw: unknown,
  path: string,
  errors: SnapshotValidationError[]
): MigrationProduct | null {
  if (!isRecord(raw)) {
    pushError(errors, path, "Expected product object.");
    return null;
  }

  if (!isNonEmptyString(raw.sourceId)) {
    pushError(errors, `${path}.sourceId`, "Must be a non-empty string.");
  }
  if (!isNonEmptyString(raw.storeId)) {
    pushError(errors, `${path}.storeId`, "Must be a non-empty string.");
  }
  if (!isNonEmptyString(raw.name)) {
    pushError(errors, `${path}.name`, "Must be a non-empty string.");
  }
  if (!isNonEmptyString(raw.slug)) {
    pushError(errors, `${path}.slug`, "Must be a non-empty string.");
  }
  if (!isNullableString(raw.description)) {
    pushError(errors, `${path}.description`, "Must be a string or null.");
  }
  if (!isNonNegativeInt(raw.priceCents)) {
    pushError(errors, `${path}.priceCents`, "Must be a non-negative integer.");
  }
  if (!isNonEmptyString(raw.currency) || raw.currency.length !== 3) {
    pushError(errors, `${path}.currency`, "Must be a 3-letter ISO currency code.");
  }
  if (typeof raw.interval !== "string" || !BILLING_INTERVALS.has(raw.interval as BillingInterval)) {
    pushError(
      errors,
      `${path}.interval`,
      "Must be one of: month, year, week, day, one_time."
    );
  }
  if (raw.status !== "published" && raw.status !== "draft") {
    pushError(errors, `${path}.status`, "Must be published or draft.");
  }
  if (!isNullableString(raw.buyNowUrl)) {
    pushError(errors, `${path}.buyNowUrl`, "Must be a string or null.");
  }
  if (!isBoolean(raw.isPayWhatYouWant)) {
    pushError(errors, `${path}.isPayWhatYouWant`, "Must be a boolean.");
  }
  if (!isBoolean(raw.hasLicenseKeys)) {
    pushError(errors, `${path}.hasLicenseKeys`, "Must be a boolean.");
  }
  if (!Array.isArray(raw.variants)) {
    pushError(errors, `${path}.variants`, "Must be an array of variants.");
  } else {
    raw.variants.forEach((v, idx) =>
      validateVariant(v, `${path}.variants[${idx}]`, errors)
    );
  }

  return raw as unknown as MigrationProduct;
}

function validateCustomer(
  raw: unknown,
  path: string,
  errors: SnapshotValidationError[]
): MigrationCustomer | null {
  if (!isRecord(raw)) {
    pushError(errors, path, "Expected customer object.");
    return null;
  }
  if (!isNonEmptyString(raw.sourceId)) {
    pushError(errors, `${path}.sourceId`, "Must be a non-empty string.");
  }
  if (!isNonEmptyString(raw.storeId)) {
    pushError(errors, `${path}.storeId`, "Must be a non-empty string.");
  }
  if (!isNonEmptyString(raw.name)) {
    pushError(errors, `${path}.name`, "Must be a non-empty string.");
  }
  if (!isNonEmptyString(raw.email) || !raw.email.includes("@")) {
    pushError(errors, `${path}.email`, "Must be a valid email string.");
  }
  if (
    typeof raw.status !== "string" ||
    !CUSTOMER_STATUSES.has(raw.status as MigrationCustomer["status"])
  ) {
    pushError(errors, `${path}.status`, "Invalid customer status.");
  }
  if (!isNullableString(raw.city)) {
    pushError(errors, `${path}.city`, "Must be a string or null.");
  }
  if (!isNullableString(raw.region)) {
    pushError(errors, `${path}.region`, "Must be a string or null.");
  }
  if (!isNullableString(raw.country)) {
    pushError(errors, `${path}.country`, "Must be a string or null.");
  }
  if (!isNonNegativeInt(raw.totalRevenueCents)) {
    pushError(errors, `${path}.totalRevenueCents`, "Must be a non-negative integer.");
  }
  if (!isNonNegativeInt(raw.mrrCents)) {
    pushError(errors, `${path}.mrrCents`, "Must be a non-negative integer.");
  }
  if (!isIsoDateString(raw.createdAt)) {
    pushError(errors, `${path}.createdAt`, "Must be an ISO-8601 date string.");
  }

  return raw as unknown as MigrationCustomer;
}

function validateSubscriber(
  raw: unknown,
  path: string,
  errors: SnapshotValidationError[]
): MigrationSubscriber | null {
  if (!isRecord(raw)) {
    pushError(errors, path, "Expected subscriber object.");
    return null;
  }

  if (!isNonEmptyString(raw.sourceId)) {
    pushError(errors, `${path}.sourceId`, "Must be a non-empty string.");
  }
  if (!isNullableString(raw.customerId)) {
    pushError(errors, `${path}.customerId`, "Must be a string or null.");
  }
  if (!isNonEmptyString(raw.email) || !raw.email.includes("@")) {
    pushError(errors, `${path}.email`, "Must be a valid email string.");
  }
  if (!isNullableString(raw.userName)) {
    pushError(errors, `${path}.userName`, "Must be a string or null.");
  }
  if (
    typeof raw.status !== "string" ||
    !SUBSCRIPTION_STATUSES.has(raw.status as SubscriptionStatus)
  ) {
    pushError(errors, `${path}.status`, "Invalid subscription status.");
  }
  if (!isNonEmptyString(raw.productSourceId)) {
    pushError(errors, `${path}.productSourceId`, "Must be a non-empty string.");
  }
  if (!isNullableString(raw.variantSourceId)) {
    pushError(errors, `${path}.variantSourceId`, "Must be a string or null.");
  }
  if (!isNullableString(raw.productName)) {
    pushError(errors, `${path}.productName`, "Must be a string or null.");
  }
  if (!isNullableString(raw.variantName)) {
    pushError(errors, `${path}.variantName`, "Must be a string or null.");
  }
  if (!isNonNegativeInt(raw.priceCents)) {
    pushError(errors, `${path}.priceCents`, "Must be a non-negative integer.");
  }
  if (!isNonEmptyString(raw.currency) || raw.currency.length !== 3) {
    pushError(errors, `${path}.currency`, "Must be a 3-letter ISO currency code.");
  }
  if (typeof raw.interval !== "string" || !BILLING_INTERVALS.has(raw.interval as BillingInterval)) {
    pushError(errors, `${path}.interval`, "Invalid billing interval.");
  }
  for (const dateField of ["renewsAt", "trialEndsAt", "endsAt", "pauseResumesAt"] as const) {
    const val = raw[dateField];
    if (val !== null && !isIsoDateString(val)) {
      pushError(errors, `${path}.${dateField}`, "Must be an ISO-8601 date string or null.");
    }
  }
  if (!isBoolean(raw.cancelled)) {
    pushError(errors, `${path}.cancelled`, "Must be a boolean.");
  }
  if (raw.pauseMode !== null && raw.pauseMode !== "void" && raw.pauseMode !== "free") {
    pushError(errors, `${path}.pauseMode`, "Must be void, free, or null.");
  }
  if (
    raw.billingAnchor !== null &&
    (!isNonNegativeInt(raw.billingAnchor) || raw.billingAnchor < 1 || raw.billingAnchor > 31)
  ) {
    pushError(errors, `${path}.billingAnchor`, "Must be 1..31 or null.");
  }
  if (!isNullableString(raw.cardBrand)) {
    pushError(errors, `${path}.cardBrand`, "Must be a string or null.");
  }
  if (!isNullableString(raw.cardLastFour)) {
    pushError(errors, `${path}.cardLastFour`, "Must be a string or null.");
  }
  if (!isIsoDateString(raw.createdAt)) {
    pushError(errors, `${path}.createdAt`, "Must be an ISO-8601 date string.");
  }

  return raw as unknown as MigrationSubscriber;
}

function validateLicenseKey(
  raw: unknown,
  path: string,
  errors: SnapshotValidationError[]
): MigrationLicenseKey | null {
  if (!isRecord(raw)) {
    pushError(errors, path, "Expected license key object.");
    return null;
  }

  if (!isNonEmptyString(raw.sourceId)) {
    pushError(errors, `${path}.sourceId`, "Must be a non-empty string.");
  }
  for (const idField of ["customerId", "orderId", "productId", "variantId"] as const) {
    if (!isNullableString(raw[idField])) {
      pushError(errors, `${path}.${idField}`, "Must be a string or null.");
    }
  }
  if (!isNonEmptyString(raw.key)) {
    pushError(errors, `${path}.key`, "Must be a non-empty string.");
  }
  if (!isNonEmptyString(raw.customerEmail) || !raw.customerEmail.includes("@")) {
    pushError(errors, `${path}.customerEmail`, "Must be a valid email string.");
  }
  if (
    typeof raw.status !== "string" ||
    !LICENSE_STATUSES.has(raw.status as LicenseKeyStatus)
  ) {
    pushError(
      errors,
      `${path}.status`,
      "Must be active, inactive, expired, or disabled."
    );
  }
  if (!isNonNegativeInt(raw.activationsUsed)) {
    pushError(errors, `${path}.activationsUsed`, "Must be a non-negative integer.");
  }
  if (!isNonNegativeInt(raw.activationsLimit)) {
    pushError(errors, `${path}.activationsLimit`, "Must be a non-negative integer.");
  }
  if (raw.expiresAt !== null && !isIsoDateString(raw.expiresAt)) {
    pushError(errors, `${path}.expiresAt`, "Must be an ISO-8601 date string or null.");
  }
  if (!isIsoDateString(raw.createdAt)) {
    pushError(errors, `${path}.createdAt`, "Must be an ISO-8601 date string.");
  }

  return raw as unknown as MigrationLicenseKey;
}

function validateStoreInfo(
  raw: unknown,
  path: string,
  errors: SnapshotValidationError[]
): StoreInfo | null {
  if (!isRecord(raw)) {
    pushError(errors, path, "Expected store object.");
    return null;
  }
  if (!isNonEmptyString(raw.id)) {
    pushError(errors, `${path}.id`, "Must be a non-empty string.");
  }
  if (!isNonEmptyString(raw.name)) {
    pushError(errors, `${path}.name`, "Must be a non-empty string.");
  }
  if (!isNonEmptyString(raw.slug)) {
    pushError(errors, `${path}.slug`, "Must be a non-empty string.");
  }
  if (!isNullableString(raw.domain)) {
    pushError(errors, `${path}.domain`, "Must be a string or null.");
  }
  if (!isNullableString(raw.url)) {
    pushError(errors, `${path}.url`, "Must be a string or null.");
  }
  if (!isNonEmptyString(raw.currency) || raw.currency.length !== 3) {
    pushError(errors, `${path}.currency`, "Must be a 3-letter ISO currency code.");
  }
  return raw as unknown as StoreInfo;
}

function validateWebhookMappings(
  raw: unknown,
  path: string,
  errors: SnapshotValidationError[]
): WebhookEventMapping[] {
  if (!Array.isArray(raw)) {
    pushError(errors, path, "Must be an array of webhook mappings.");
    return [];
  }
  raw.forEach((item, idx) => {
    const itemPath = `${path}[${idx}]`;
    if (!isRecord(item)) {
      pushError(errors, itemPath, "Expected webhook mapping object.");
      return;
    }
    if (
      typeof item.sourceEvent !== "string" ||
      !WEBHOOK_EVENTS.has(item.sourceEvent as LemonSqueezyWebhookEventName)
    ) {
      pushError(errors, `${itemPath}.sourceEvent`, "Invalid Lemon Squeezy event name.");
    }
    if (!isRecord(item.targetEvents)) {
      pushError(errors, `${itemPath}.targetEvents`, "Must be an object keyed by provider.");
    } else {
      for (const provider of ["creem", "polar", "paddle"] as const) {
        const list = item.targetEvents[provider];
        if (!Array.isArray(list) || !list.every(isNonEmptyString)) {
          pushError(
            errors,
            `${itemPath}.targetEvents.${provider}`,
            "Must be an array of non-empty event names."
          );
        }
      }
    }
    if (typeof item.notes !== "string") {
      pushError(errors, `${itemPath}.notes`, "Must be a string.");
    }
  });
  return raw as WebhookEventMapping[];
}

function validateMetadata(
  raw: unknown,
  path: string,
  errors: SnapshotValidationError[]
): MigrationMetadata | null {
  if (!isRecord(raw)) {
    pushError(errors, path, "Expected metadata object.");
    return null;
  }
  if (!isNonEmptyString(raw.toolVersion)) {
    pushError(errors, `${path}.toolVersion`, "Must be a non-empty string.");
  }
  if (
    raw.source !== "lemonsqueezy-api" &&
    raw.source !== "mock-fixture" &&
    raw.source !== "manual"
  ) {
    pushError(
      errors,
      `${path}.source`,
      "Must be lemonsqueezy-api, mock-fixture, or manual."
    );
  }
  if (!isRecord(raw.counts)) {
    pushError(errors, `${path}.counts`, "Must be a counts object.");
  } else {
    for (const key of [
      "products",
      "variants",
      "customers",
      "subscribers",
      "activeSubscribers",
      "licenseKeys",
    ] as const) {
      if (!isNonNegativeInt(raw.counts[key])) {
        pushError(errors, `${path}.counts.${key}`, "Must be a non-negative integer.");
      }
    }
  }
  if (!Array.isArray(raw.warnings) || !raw.warnings.every((w) => typeof w === "string")) {
    pushError(errors, `${path}.warnings`, "Must be an array of strings.");
  }
  return raw as unknown as MigrationMetadata;
}

export function validateExitSnapshot(input: unknown): SnapshotValidationResult {
  const errors: SnapshotValidationError[] = [];

  if (!isRecord(input)) {
    return {
      ok: false,
      errors: [{ path: "$", message: "Snapshot root must be a JSON object." }],
    };
  }

  if (input.schemaVersion !== "1.0") {
    pushError(errors, "$.schemaVersion", 'Must equal "1.0".');
  }
  if (!isIsoDateString(input.exportedAt)) {
    pushError(errors, "$.exportedAt", "Must be a valid ISO-8601 timestamp.");
  }
  if (!isNonEmptyString(input.storeId)) {
    pushError(errors, "$.storeId", "Must be a non-empty string.");
  }

  validateStoreInfo(input.store, "$.store", errors);

  if (!Array.isArray(input.products)) {
    pushError(errors, "$.products", "Must be an array of products.");
  } else {
    input.products.forEach((p, idx) =>
      validateProduct(p, `$.products[${idx}]`, errors)
    );
  }

  if (!Array.isArray(input.variants)) {
    pushError(errors, "$.variants", "Must be an array of variants.");
  } else {
    input.variants.forEach((v, idx) =>
      validateVariant(v, `$.variants[${idx}]`, errors)
    );
  }

  if (!Array.isArray(input.customers)) {
    pushError(errors, "$.customers", "Must be an array of customers.");
  } else {
    input.customers.forEach((c, idx) =>
      validateCustomer(c, `$.customers[${idx}]`, errors)
    );
  }

  if (!Array.isArray(input.subscribers)) {
    pushError(errors, "$.subscribers", "Must be an array of subscribers.");
  } else {
    input.subscribers.forEach((s, idx) =>
      validateSubscriber(s, `$.subscribers[${idx}]`, errors)
    );
  }

  if (!Array.isArray(input.licenseKeys)) {
    pushError(errors, "$.licenseKeys", "Must be an array of license keys.");
  } else {
    input.licenseKeys.forEach((k, idx) =>
      validateLicenseKey(k, `$.licenseKeys[${idx}]`, errors)
    );
  }

  validateWebhookMappings(input.webhookMappings, "$.webhookMappings", errors);
  validateMetadata(input.metadata, "$.metadata", errors);

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return { ok: true, snapshot: input as unknown as ExitSnapshot };
}

export function parseSnapshotJson(jsonText: string): SnapshotValidationResult {
  try {
    const parsed: unknown = JSON.parse(jsonText);
    return validateExitSnapshot(parsed);
  } catch (err) {
    return {
      ok: false,
      errors: [
        {
          path: "$",
          message:
            err instanceof Error
              ? `Invalid JSON: ${err.message}`
              : "Invalid JSON input.",
        },
      ],
    };
  }
}

export function formatValidationErrors(errors: SnapshotValidationError[]): string {
  return errors.map((e) => `${e.path}: ${e.message}`).join("\n");
}
