import type {
  BillingInterval,
  ExitSnapshot,
  LicenseKeyStatus,
  MigrationCustomer,
  MigrationLicenseKey,
  MigrationProduct,
  MigrationSubscriber,
  MigrationVariant,
  StoreInfo,
  SubscriptionStatus,
} from "../types";
import { DEFAULT_WEBHOOK_MAPPINGS, validateExitSnapshot } from "../validation";

const DEFAULT_BASE_URL = "https://api.lemonsqueezy.com/v1";
const DEFAULT_MAX_RETRIES = 5;
const DEFAULT_BASE_DELAY_MS = 500;

export interface JsonApiResource<TAttributes = Record<string, unknown>> {
  id: string;
  type: string;
  attributes: TAttributes;
  relationships?: Record<
    string,
    { data?: { id: string; type: string } | Array<{ id: string; type: string }> | null }
  >;
}

export interface JsonApiListResponse<TAttributes = Record<string, unknown>> {
  data: Array<JsonApiResource<TAttributes>>;
  links?: {
    first?: string | null;
    last?: string | null;
    prev?: string | null;
    next?: string | null;
  };
  meta?: {
    page?: {
      currentPage?: number;
      from?: number;
      lastPage?: number;
      perPage?: number;
      to?: number;
      total?: number;
    };
  };
}

export interface JsonApiSingleResponse<TAttributes = Record<string, unknown>> {
  data: JsonApiResource<TAttributes>;
}

export type FetchLike = (
  input: string,
  init?: RequestInit
) => Promise<Response>;

export interface ExporterLogger {
  info: (message: string) => void;
  warn: (message: string) => void;
}

export interface ExportLemonSqueezyOptions {
  storeId: string;
  apiKey: string;
  baseUrl?: string;
  pageSize?: number;
  maxRetries?: number;
  baseDelayMs?: number;
  fetchImpl?: FetchLike;
  sleepImpl?: (ms: number) => Promise<void>;
  logger?: ExporterLogger;
  now?: () => Date;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const defaultLogger: ExporterLogger = {
  info: (message) => console.log(`[exitkit:export] ${message}`),
  warn: (message) => console.warn(`[exitkit:export] ${message}`),
};

function normalizeInterval(
  rawInterval: unknown,
  isSubscription: boolean
): BillingInterval {
  if (!isSubscription) return "one_time";
  if (
    rawInterval === "day" ||
    rawInterval === "week" ||
    rawInterval === "month" ||
    rawInterval === "year"
  ) {
    return rawInterval;
  }
  return "month";
}

function normalizeSubscriptionStatus(raw: unknown): SubscriptionStatus {
  const allowed: SubscriptionStatus[] = [
    "active",
    "on_trial",
    "paused",
    "past_due",
    "unpaid",
    "cancelled",
    "expired",
  ];
  if (typeof raw === "string" && allowed.includes(raw as SubscriptionStatus)) {
    return raw as SubscriptionStatus;
  }
  return "active";
}

function normalizeLicenseStatus(raw: unknown): LicenseKeyStatus {
  const allowed: LicenseKeyStatus[] = [
    "active",
    "inactive",
    "expired",
    "disabled",
  ];
  if (typeof raw === "string" && allowed.includes(raw as LicenseKeyStatus)) {
    return raw as LicenseKeyStatus;
  }
  return "active";
}

function normalizeCustomerStatus(
  raw: unknown
): MigrationCustomer["status"] {
  const allowed: MigrationCustomer["status"][] = [
    "subscribed",
    "unsubscribed",
    "archived",
    "requires_verification",
    "invalid_email",
    "bounced",
  ];
  if (
    typeof raw === "string" &&
    allowed.includes(raw as MigrationCustomer["status"])
  ) {
    return raw as MigrationCustomer["status"];
  }
  return "subscribed";
}

function toInt(value: unknown, fallback = 0): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.max(0, Math.round(value));
  }
  return fallback;
}

function toNullableInt(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.max(0, Math.round(value));
  }
  return null;
}

function toStringOrNull(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function toIsoDate(value: unknown, fallbackIso: string): string {
  if (typeof value === "string" && !Number.isNaN(Date.parse(value))) {
    return value;
  }
  return fallbackIso;
}

function extractRelationshipId(
  resource: JsonApiResource,
  key: string
): string | null {
  const rel = resource.relationships?.[key]?.data;
  if (rel && !Array.isArray(rel) && typeof rel.id === "string") {
    return rel.id;
  }
  return null;
}

function computeRetryDelayMs(
  response: Response,
  attempt: number,
  baseDelayMs: number
): number {
  const retryAfter = response.headers.get("retry-after");
  if (retryAfter) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds) && seconds >= 0) {
      return Math.max(100, Math.round(seconds * 1000));
    }
    const parsedDate = Date.parse(retryAfter);
    if (!Number.isNaN(parsedDate)) {
      return Math.max(100, parsedDate - Date.now());
    }
  }
  return baseDelayMs * Math.pow(2, attempt);
}

export class LemonSqueezyReadOnlyClient {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly maxRetries: number;
  private readonly baseDelayMs: number;
  private readonly fetchImpl: FetchLike;
  private readonly sleepImpl: (ms: number) => Promise<void>;
  private readonly logger: ExporterLogger;

  constructor(options: {
    apiKey: string;
    baseUrl?: string;
    maxRetries?: number;
    baseDelayMs?: number;
    fetchImpl?: FetchLike;
    sleepImpl?: (ms: number) => Promise<void>;
    logger?: ExporterLogger;
  }) {
    if (!options.apiKey || options.apiKey.trim().length === 0) {
      throw new Error(
        "Missing Lemon Squeezy API key. Set LEMONSQUEEZY_API_KEY or pass --api-key."
      );
    }
    this.apiKey = options.apiKey.trim();
    this.baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
    this.maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES;
    this.baseDelayMs = options.baseDelayMs ?? DEFAULT_BASE_DELAY_MS;
    this.fetchImpl = options.fetchImpl ?? ((url, init) => fetch(url, init));
    this.sleepImpl = options.sleepImpl ?? defaultSleep;
    this.logger = options.logger ?? defaultLogger;
  }

  /**
   * Executes a strictly read-only GET request with HTTP 429 exponential backoff.
   */
  async getJson<T>(urlOrPath: string): Promise<T> {
    const url = urlOrPath.startsWith("http")
      ? urlOrPath
      : `${this.baseUrl}${urlOrPath.startsWith("/") ? "" : "/"}${urlOrPath}`;

    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      const response = await this.fetchImpl(url, {
        method: "GET",
        headers: {
          Accept: "application/vnd.api+json",
          "Content-Type": "application/vnd.api+json",
          Authorization: `Bearer ${this.apiKey}`,
        },
      });

      if (response.status === 429) {
        if (attempt === this.maxRetries) {
          throw new Error(
            `Lemon Squeezy rate limit exceeded (HTTP 429) after ${this.maxRetries} retries for ${url}.`
          );
        }
        const delayMs = computeRetryDelayMs(response, attempt, this.baseDelayMs);
        this.logger.warn(
          `Rate limited (HTTP 429) on ${url}. Retrying in ${delayMs}ms (attempt ${attempt + 1}/${this.maxRetries})...`
        );
        await this.sleepImpl(delayMs);
        continue;
      }

      if (!response.ok) {
        const bodyText = await response.text().catch(() => "");
        throw new Error(
          `Lemon Squeezy GET ${url} failed with HTTP ${response.status}: ${bodyText || response.statusText}`
        );
      }

      return (await response.json()) as T;
    }

    throw new Error(`Unreachable retry state for ${url}`);
  }

  async getAllPages<TAttributes = Record<string, unknown>>(
    path: string,
    resourceLabel: string
  ): Promise<Array<JsonApiResource<TAttributes>>> {
    const items: Array<JsonApiResource<TAttributes>> = [];
    let nextUrl: string | null = path;
    let pageNumber = 1;

    while (nextUrl) {
      const page: JsonApiListResponse<TAttributes> =
        await this.getJson<JsonApiListResponse<TAttributes>>(nextUrl);
      const batch = Array.isArray(page.data) ? page.data : [];
      items.push(...batch);
      this.logger.info(
        `Fetched ${resourceLabel} page ${pageNumber} (${batch.length} records, total ${items.length}).`
      );
      nextUrl = page.links?.next ?? null;
      pageNumber += 1;
    }

    return items;
  }
}

export async function exportLemonSqueezyStore(
  options: ExportLemonSqueezyOptions
): Promise<ExitSnapshot> {
  const logger = options.logger ?? defaultLogger;
  const nowIso = (options.now ? options.now() : new Date()).toISOString();
  const pageSize = options.pageSize ?? 100;
  const client = new LemonSqueezyReadOnlyClient({
    apiKey: options.apiKey,
    baseUrl: options.baseUrl,
    maxRetries: options.maxRetries,
    baseDelayMs: options.baseDelayMs,
    fetchImpl: options.fetchImpl,
    sleepImpl: options.sleepImpl,
    logger,
  });

  logger.info(`Starting read-only export for store ${options.storeId}...`);

  let storeInfo: StoreInfo = {
    id: options.storeId,
    name: `Store ${options.storeId}`,
    slug: `store-${options.storeId}`,
    domain: null,
    url: null,
    currency: "USD",
  };

  try {
    const storeRes = await client.getJson<JsonApiSingleResponse>(
      `/stores/${encodeURIComponent(options.storeId)}`
    );
    const attr = storeRes.data?.attributes ?? {};
    storeInfo = {
      id: String(storeRes.data?.id ?? options.storeId),
      name:
        typeof attr.name === "string" && attr.name
          ? attr.name
          : `Store ${options.storeId}`,
      slug:
        typeof attr.slug === "string" && attr.slug
          ? attr.slug
          : `store-${options.storeId}`,
      domain: toStringOrNull(attr.domain),
      url: toStringOrNull(attr.url),
      currency:
        typeof attr.currency === "string" && attr.currency.length === 3
          ? attr.currency.toUpperCase()
          : "USD",
    };
  } catch (err) {
    logger.warn(
      `Could not fetch /stores/${options.storeId} metadata (${err instanceof Error ? err.message : String(err)}); continuing with defaults.`
    );
  }

  const storeFilter = `filter[store_id]=${encodeURIComponent(options.storeId)}&page[size]=${pageSize}`;

  const [rawProducts, rawVariants, rawCustomers, rawSubscriptions, rawLicenseKeys] =
    await Promise.all([
      client.getAllPages(`/products?${storeFilter}`, "products"),
      client.getAllPages(`/variants?page[size]=${pageSize}`, "variants"),
      client.getAllPages(`/customers?${storeFilter}`, "customers"),
      client.getAllPages(`/subscriptions?${storeFilter}`, "subscriptions"),
      client.getAllPages(`/license-keys?${storeFilter}`, "license-keys"),
    ]);

  const productIds = new Set(rawProducts.map((p) => String(p.id)));
  const warnings: string[] = [];

  const variants: MigrationVariant[] = [];
  for (const raw of rawVariants) {
    const a = raw.attributes ?? {};
    const productId = String(
      a.product_id ?? extractRelationshipId(raw, "product") ?? ""
    );
    if (!productId || (productIds.size > 0 && !productIds.has(productId))) {
      continue;
    }

    const isSubscription = Boolean(a.is_subscription);
    const interval = normalizeInterval(a.interval, isSubscription);
    const payWhatYouWant = Boolean(a.pay_what_you_want);
    const hasLicenseKeys = Boolean(a.has_license_keys);
    const status =
      a.status === "draft" || a.status === "pending" ? a.status : "published";

    if (payWhatYouWant) {
      warnings.push(
        `Variant ${raw.id} (${String(a.name ?? "Unnamed")}) uses Pay-What-You-Want pricing; target providers may require a fixed price tier.`
      );
    }

    variants.push({
      sourceId: String(raw.id),
      productId,
      name: String(a.name ?? `Variant ${raw.id}`),
      slug: String(a.slug ?? `variant-${raw.id}`),
      description: toStringOrNull(a.description),
      priceCents: toInt(a.price, 0),
      currency: storeInfo.currency,
      interval,
      intervalCount: Math.max(1, toInt(a.interval_count, 1)),
      isSubscription,
      hasFreeTrial: Boolean(a.has_free_trial),
      trialInterval:
        a.trial_interval === "day" ||
        a.trial_interval === "week" ||
        a.trial_interval === "month" ||
        a.trial_interval === "year"
          ? a.trial_interval
          : null,
      trialIntervalCount: toNullableInt(a.trial_interval_count),
      payWhatYouWant,
      minPriceCents: toNullableInt(a.min_price),
      hasLicenseKeys,
      licenseActivationLimit: toNullableInt(a.license_activation_limit),
      licenseLengthValue: toNullableInt(a.license_length_value),
      licenseLengthUnit:
        a.license_length_unit === "days" ||
        a.license_length_unit === "months" ||
        a.license_length_unit === "years" ||
        a.license_length_unit === "unlimited"
          ? a.license_length_unit
          : null,
      status,
      sort: toInt(a.sort, 0),
    });
  }

  const variantsByProduct = new Map<string, MigrationVariant[]>();
  for (const variant of variants) {
    const existing = variantsByProduct.get(variant.productId) ?? [];
    existing.push(variant);
    variantsByProduct.set(variant.productId, existing);
  }

  const products: MigrationProduct[] = rawProducts.map((raw) => {
    const a = raw.attributes ?? {};
    const productVariants = variantsByProduct.get(String(raw.id)) ?? [];
    const primaryVariant = productVariants[0];
    const isPayWhatYouWant =
      Boolean(a.pay_what_you_want) ||
      productVariants.some((v) => v.payWhatYouWant);
    const hasLicenseKeys = productVariants.some((v) => v.hasLicenseKeys);

    return {
      sourceId: String(raw.id),
      storeId: String(a.store_id ?? options.storeId),
      name: String(a.name ?? `Product ${raw.id}`),
      slug: String(a.slug ?? `product-${raw.id}`),
      description: toStringOrNull(a.description),
      priceCents: primaryVariant
        ? primaryVariant.priceCents
        : toInt(a.price, 0),
      currency: storeInfo.currency,
      interval: primaryVariant ? primaryVariant.interval : "one_time",
      status: a.status === "draft" ? "draft" : "published",
      buyNowUrl: toStringOrNull(a.buy_now_url),
      isPayWhatYouWant,
      hasLicenseKeys,
      variants: productVariants,
    };
  });

  const variantById = new Map(variants.map((v) => [v.sourceId, v]));
  const productById = new Map(products.map((p) => [p.sourceId, p]));

  const customers: MigrationCustomer[] = rawCustomers.map((raw) => {
    const a = raw.attributes ?? {};
    const email =
      typeof a.email === "string" && a.email.includes("@")
        ? a.email
        : `customer-${raw.id}@unknown.local`;
    return {
      sourceId: String(raw.id),
      storeId: String(a.store_id ?? options.storeId),
      name: String(a.name ?? email),
      email,
      status: normalizeCustomerStatus(a.status),
      city: toStringOrNull(a.city),
      region: toStringOrNull(a.region),
      country: toStringOrNull(a.country),
      totalRevenueCents: toInt(a.total_revenue_currency, 0),
      mrrCents: toInt(a.mrr, 0),
      createdAt: toIsoDate(a.created_at, nowIso),
    };
  });

  const subscribers: MigrationSubscriber[] = rawSubscriptions.map((raw) => {
    const a = raw.attributes ?? {};
    const productSourceId = String(
      a.product_id ?? extractRelationshipId(raw, "product") ?? "unknown"
    );
    const variantSourceId =
      a.variant_id !== undefined && a.variant_id !== null
        ? String(a.variant_id)
        : extractRelationshipId(raw, "variant");
    const matchedVariant = variantSourceId
      ? variantById.get(variantSourceId)
      : undefined;
    const matchedProduct = productById.get(productSourceId);
    const pauseObj =
      typeof a.pause === "object" && a.pause !== null
        ? (a.pause as Record<string, unknown>)
        : null;
    const firstItem =
      typeof a.first_subscription_item === "object" &&
      a.first_subscription_item !== null
        ? (a.first_subscription_item as Record<string, unknown>)
        : null;

    const email =
      typeof a.user_email === "string" && a.user_email.includes("@")
        ? a.user_email
        : `subscriber-${raw.id}@unknown.local`;

    const billingAnchorRaw = toNullableInt(a.billing_anchor);
    const billingAnchor =
      billingAnchorRaw !== null && billingAnchorRaw >= 1 && billingAnchorRaw <= 31
        ? billingAnchorRaw
        : null;

    return {
      sourceId: String(raw.id),
      customerId:
        a.customer_id !== undefined && a.customer_id !== null
          ? String(a.customer_id)
          : extractRelationshipId(raw, "customer"),
      email,
      userName: toStringOrNull(a.user_name),
      status: normalizeSubscriptionStatus(a.status),
      productSourceId,
      variantSourceId,
      productName:
        toStringOrNull(a.product_name) ?? matchedProduct?.name ?? null,
      variantName:
        toStringOrNull(a.variant_name) ?? matchedVariant?.name ?? null,
      priceCents:
        matchedVariant?.priceCents ??
        toInt(firstItem?.price, matchedProduct?.priceCents ?? 0),
      currency: storeInfo.currency,
      interval: matchedVariant?.interval ?? matchedProduct?.interval ?? "month",
      renewsAt: a.renews_at ? toIsoDate(a.renews_at, nowIso) : null,
      trialEndsAt: a.trial_ends_at ? toIsoDate(a.trial_ends_at, nowIso) : null,
      endsAt: a.ends_at ? toIsoDate(a.ends_at, nowIso) : null,
      cancelled: Boolean(a.cancelled),
      pauseMode:
        pauseObj?.mode === "void" || pauseObj?.mode === "free"
          ? pauseObj.mode
          : null,
      pauseResumesAt: pauseObj?.resumes_at
        ? toIsoDate(pauseObj.resumes_at, nowIso)
        : null,
      billingAnchor,
      cardBrand: toStringOrNull(a.card_brand),
      cardLastFour: toStringOrNull(a.card_last_four),
      createdAt: toIsoDate(a.created_at, nowIso),
    };
  });

  const licenseKeys: MigrationLicenseKey[] = rawLicenseKeys.map((raw) => {
    const a = raw.attributes ?? {};
    const email =
      typeof a.user_email === "string" && a.user_email.includes("@")
        ? a.user_email
        : `license-${raw.id}@unknown.local`;
    return {
      sourceId: String(raw.id),
      customerId:
        a.customer_id !== undefined && a.customer_id !== null
          ? String(a.customer_id)
          : extractRelationshipId(raw, "customer"),
      orderId:
        a.order_id !== undefined && a.order_id !== null
          ? String(a.order_id)
          : extractRelationshipId(raw, "order"),
      productId:
        a.product_id !== undefined && a.product_id !== null
          ? String(a.product_id)
          : extractRelationshipId(raw, "product"),
      variantId:
        a.variant_id !== undefined && a.variant_id !== null
          ? String(a.variant_id)
          : extractRelationshipId(raw, "variant"),
      key: String(a.key ?? `KEY-${raw.id}`),
      customerEmail: email,
      status: normalizeLicenseStatus(a.status),
      activationsUsed: toInt(a.instances_count, 0),
      activationsLimit: toInt(a.activation_limit, 0),
      expiresAt: a.expires_at ? toIsoDate(a.expires_at, nowIso) : null,
      createdAt: toIsoDate(a.created_at, nowIso),
    };
  });

  const activeSubscribers = subscribers.filter(
    (s) => s.status === "active" || s.status === "on_trial"
  ).length;

  const snapshot: ExitSnapshot = {
    schemaVersion: "1.0",
    exportedAt: nowIso,
    storeId: storeInfo.id,
    store: storeInfo,
    products,
    variants,
    customers,
    subscribers,
    licenseKeys,
    webhookMappings: DEFAULT_WEBHOOK_MAPPINGS,
    metadata: {
      toolVersion: "0.1.0",
      source: "lemonsqueezy-api",
      counts: {
        products: products.length,
        variants: variants.length,
        customers: customers.length,
        subscribers: subscribers.length,
        activeSubscribers,
        licenseKeys: licenseKeys.length,
      },
      warnings,
    },
  };

  const validation = validateExitSnapshot(snapshot);
  if (!validation.ok) {
    const detail = validation.errors
      .map((e) => `${e.path}: ${e.message}`)
      .join("; ");
    throw new Error(`Exported snapshot failed schema validation: ${detail}`);
  }

  logger.info(
    `Export complete: ${products.length} products, ${variants.length} variants, ${subscribers.length} subscribers (${activeSubscribers} active), ${licenseKeys.length} license keys.`
  );

  return snapshot;
}
