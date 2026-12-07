export type TargetProvider = "creem" | "polar" | "paddle";

export type BillingInterval = "month" | "year" | "week" | "day" | "one_time";

export type SubscriptionStatus =
  | "active"
  | "on_trial"
  | "paused"
  | "past_due"
  | "unpaid"
  | "cancelled"
  | "expired";

export type LicenseKeyStatus = "active" | "inactive" | "expired" | "disabled";

export interface StoreInfo {
  id: string;
  name: string;
  slug: string;
  domain: string | null;
  url: string | null;
  currency: string;
}

export interface MigrationVariant {
  sourceId: string;
  productId: string;
  name: string;
  slug: string;
  description: string | null;
  priceCents: number;
  currency: string;
  interval: BillingInterval;
  intervalCount: number;
  isSubscription: boolean;
  hasFreeTrial: boolean;
  trialInterval: Exclude<BillingInterval, "one_time"> | null;
  trialIntervalCount: number | null;
  payWhatYouWant: boolean;
  minPriceCents: number | null;
  hasLicenseKeys: boolean;
  licenseActivationLimit: number | null;
  licenseLengthValue: number | null;
  licenseLengthUnit: "days" | "months" | "years" | "unlimited" | null;
  status: "published" | "draft" | "pending";
  sort: number;
}

export interface MigrationProduct {
  sourceId: string;
  storeId: string;
  name: string;
  slug: string;
  description: string | null;
  priceCents: number;
  currency: string;
  interval: BillingInterval;
  status: "published" | "draft";
  buyNowUrl: string | null;
  isPayWhatYouWant: boolean;
  hasLicenseKeys: boolean;
  variants: MigrationVariant[];
}

export interface MigrationCustomer {
  sourceId: string;
  storeId: string;
  name: string;
  email: string;
  status: "subscribed" | "unsubscribed" | "archived" | "requires_verification" | "invalid_email" | "bounced";
  city: string | null;
  region: string | null;
  country: string | null;
  totalRevenueCents: number;
  mrrCents: number;
  createdAt: string;
}

export interface MigrationSubscriber {
  sourceId: string;
  customerId: string | null;
  email: string;
  userName: string | null;
  status: SubscriptionStatus;
  productSourceId: string;
  variantSourceId: string | null;
  productName: string | null;
  variantName: string | null;
  priceCents: number;
  currency: string;
  interval: BillingInterval;
  renewsAt: string | null;
  trialEndsAt: string | null;
  endsAt: string | null;
  cancelled: boolean;
  pauseMode: "void" | "free" | null;
  pauseResumesAt: string | null;
  billingAnchor: number | null;
  cardBrand: string | null;
  cardLastFour: string | null;
  createdAt: string;
}

export interface MigrationLicenseKey {
  sourceId: string;
  customerId: string | null;
  orderId: string | null;
  productId: string | null;
  variantId: string | null;
  key: string;
  customerEmail: string;
  status: LicenseKeyStatus;
  activationsUsed: number;
  activationsLimit: number;
  expiresAt: string | null;
  createdAt: string;
}

export type LemonSqueezyWebhookEventName =
  | "subscription_created"
  | "subscription_updated"
  | "subscription_cancelled"
  | "subscription_resumed"
  | "subscription_expired"
  | "subscription_paused"
  | "subscription_unpaused"
  | "subscription_payment_success"
  | "subscription_payment_failed"
  | "order_created"
  | "license_key_created";

export interface WebhookEventMapping {
  sourceEvent: LemonSqueezyWebhookEventName;
  targetEvents: Record<TargetProvider, string[]>;
  notes: string;
}

export interface SnapshotCounts {
  products: number;
  variants: number;
  customers: number;
  subscribers: number;
  activeSubscribers: number;
  licenseKeys: number;
}

export interface MigrationMetadata {
  toolVersion: string;
  source: "lemonsqueezy-api" | "mock-fixture" | "manual";
  counts: SnapshotCounts;
  warnings: string[];
}

export interface ExitSnapshot {
  schemaVersion: "1.0";
  exportedAt: string;
  storeId: string;
  store: StoreInfo;
  products: MigrationProduct[];
  variants: MigrationVariant[];
  customers: MigrationCustomer[];
  subscribers: MigrationSubscriber[];
  licenseKeys: MigrationLicenseKey[];
  webhookMappings: WebhookEventMapping[];
  metadata: MigrationMetadata;
}

export interface ProductTierMapping {
  sourceProductId: string;
  sourceVariantId: string;
  sourceName: string;
  priceCents: number;
  currency: string;
  interval: BillingInterval;
  targetName: string;
  targetProductId: string;
  targetPriceId: string;
  targetInterval: BillingInterval;
  include: boolean;
  notes: string[];
}
