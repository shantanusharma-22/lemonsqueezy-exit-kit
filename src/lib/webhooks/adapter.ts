import type { LemonSqueezyWebhookEventName, TargetProvider } from "../types";

export interface LemonSqueezyNormalizedEvent {
  meta: {
    event_name: LemonSqueezyWebhookEventName;
    custom_data: Record<string, unknown>;
    webhook_id: string;
    test_mode: boolean;
    source_provider: TargetProvider;
    source_event: string;
  };
  data: {
    type: "subscriptions" | "orders" | "license-keys";
    id: string;
    attributes: Record<string, unknown>;
  };
}

export type WebhookProcessResult =
  | { ok: true; status: 200; event: LemonSqueezyNormalizedEvent }
  | { ok: false; status: 400 | 401; error: string };

const textEncoder = new TextEncoder();

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

function hexToBytes(hex: string): Uint8Array | null {
  const cleaned = hex.trim().toLowerCase();
  if (cleaned.length === 0 || cleaned.length % 2 !== 0) return null;
  if (!/^[0-9a-f]+$/.test(cleaned)) return null;
  const out = new Uint8Array(cleaned.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = Number.parseInt(cleaned.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function base64ToBytes(b64: string): Uint8Array | null {
  try {
    const normalized = b64.trim();
    if (typeof atob === "function") {
      const bin = atob(normalized);
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    }
    return new Uint8Array(Buffer.from(normalized, "base64"));
  } catch {
    return null;
  }
}

async function computeHmacSha256(
  secretBytes: Uint8Array,
  message: string
): Promise<Uint8Array> {
  const keyData = Uint8Array.from(secretBytes).buffer;
  const key = await globalThis.crypto.subtle.importKey(
    "raw",
    keyData,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sigBuffer = await globalThis.crypto.subtle.sign(
    "HMAC",
    key,
    textEncoder.encode(message)
  );
  return new Uint8Array(sigBuffer);
}

export function getHeader(
  headers: Headers | Record<string, string | string[] | undefined>,
  name: string
): string | null {
  const target = name.toLowerCase();
  if (typeof (headers as Headers).get === "function") {
    return (headers as Headers).get(target);
  }
  const record = headers as Record<string, string | string[] | undefined>;
  for (const [k, v] of Object.entries(record)) {
    if (k.toLowerCase() === target) {
      if (Array.isArray(v)) return v[0] ?? null;
      return v ?? null;
    }
  }
  return null;
}

export async function verifyWebhookSignature(params: {
  provider: TargetProvider;
  rawBody: string;
  headers: Headers | Record<string, string | string[] | undefined>;
  secret: string;
}): Promise<boolean> {
  const { provider, rawBody, headers, secret } = params;
  if (!secret || secret.trim().length === 0) return false;

  if (provider === "creem") {
    const signature = getHeader(headers, "creem-signature");
    if (!signature) return false;
    const provided = hexToBytes(signature);
    if (!provided) return false;
    const expected = await computeHmacSha256(
      textEncoder.encode(secret),
      rawBody
    );
    return constantTimeEqual(provided, expected);
  }

  if (provider === "paddle") {
    const header = getHeader(headers, "paddle-signature");
    if (!header) return false;
    const parts = Object.fromEntries(
      header
        .split(";")
        .map((segment) => segment.trim().split("="))
        .filter((pair): pair is [string, string] => pair.length === 2)
    );
    if (!parts.ts || !parts.h1) return false;
    const provided = hexToBytes(parts.h1);
    if (!provided) return false;
    const expected = await computeHmacSha256(
      textEncoder.encode(secret),
      `${parts.ts}:${rawBody}`
    );
    return constantTimeEqual(provided, expected);
  }

  // Polar follows the Standard Webhooks specification (webhook-id, webhook-timestamp, webhook-signature)
  const sigHeader = getHeader(headers, "webhook-signature");
  if (!sigHeader) return false;

  const webhookId = getHeader(headers, "webhook-id");
  const webhookTs = getHeader(headers, "webhook-timestamp");
  const rawSecret = secret.startsWith("whsec_")
    ? (base64ToBytes(secret.slice(6)) ?? textEncoder.encode(secret))
    : textEncoder.encode(secret);

  const signedPayload =
    webhookId && webhookTs
      ? `${webhookId}.${webhookTs}.${rawBody}`
      : rawBody;
  const expected = await computeHmacSha256(rawSecret, signedPayload);

  const candidates = sigHeader.split(" ").map((item) => item.trim());
  for (const candidate of candidates) {
    const [, value] = candidate.includes(",")
      ? candidate.split(",", 2)
      : ["v1", candidate];
    if (!value) continue;
    const providedBytes = base64ToBytes(value) ?? hexToBytes(value);
    if (providedBytes && constantTimeEqual(providedBytes, expected)) {
      return true;
    }
  }
  return false;
}

function asRecord(val: unknown): Record<string, unknown> {
  return typeof val === "object" && val !== null && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : {};
}

function mapEventName(
  provider: TargetProvider,
  rawEvent: string
): LemonSqueezyWebhookEventName {
  const normalized = rawEvent.toLowerCase();
  if (
    normalized === "subscription.active" ||
    normalized === "subscription.created" ||
    normalized === "subscription.activated"
  ) {
    return "subscription_created";
  }
  if (
    normalized === "subscription.update" ||
    normalized === "subscription.updated" ||
    normalized === "subscription.paid" ||
    normalized === "subscription.resumed" ||
    normalized === "subscription.uncanceled"
  ) {
    return "subscription_updated";
  }
  if (
    normalized === "subscription.canceled" ||
    normalized === "subscription.cancelled" ||
    normalized === "subscription.scheduled_cancel" ||
    normalized === "subscription.revoked"
  ) {
    return "subscription_cancelled";
  }
  if (
    normalized === "benefit_grant.created" ||
    (provider === "creem" && normalized === "checkout.completed" && false)
  ) {
    return "license_key_created";
  }
  if (
    normalized === "checkout.completed" ||
    normalized === "order.created" ||
    normalized === "order.paid" ||
    normalized === "transaction.completed"
  ) {
    return "order_created";
  }
  return "subscription_updated";
}

export function normalizeWebhookPayload(
  provider: TargetProvider,
  rawPayload: unknown,
  variantMapping: Record<string, string> = {}
): LemonSqueezyNormalizedEvent {
  const root = asRecord(rawPayload);
  const rawEvent = String(
    root.eventType ?? root.type ?? root.event_type ?? "subscription.updated"
  );
  const payloadData = asRecord(root.object ?? root.data ?? root);
  const customerObj = asRecord(payloadData.customer ?? root.customer);
  const productObj = asRecord(payloadData.product);
  const itemsArr = Array.isArray(payloadData.items)
    ? payloadData.items
    : [];
  const firstItem = asRecord(itemsArr[0]);
  const firstItemPrice = asRecord(firstItem.price);

  const rawCustomData = asRecord(
    payloadData.metadata ?? payloadData.custom_data ?? root.metadata
  );

  const targetProductId = String(
    productObj.id ??
      payloadData.product_id ??
      firstItemPrice.product_id ??
      payloadData.price_id ??
      ""
  );
  const mappedSourceVariantId =
    (typeof rawCustomData.lemonsqueezy_variant_id === "string"
      ? rawCustomData.lemonsqueezy_variant_id
      : undefined) ??
    variantMapping[targetProductId] ??
    targetProductId;

  let eventName = mapEventName(provider, rawEvent);
  const hasLicensePayload =
    Boolean(payloadData.license_key) ||
    Boolean(asRecord(payloadData.properties).license_key) ||
    Boolean(asRecord(payloadData.license).key);
  if (hasLicensePayload && eventName === "order_created") {
    eventName = "license_key_created";
  }

  const isLicenseEvent = eventName === "license_key_created";
  const isOrderEvent = eventName === "order_created";
  const dataType: LemonSqueezyNormalizedEvent["data"]["type"] = isLicenseEvent
    ? "license-keys"
    : isOrderEvent
      ? "orders"
      : "subscriptions";

  const entityId = String(
    payloadData.id ?? root.id ?? root.event_id ?? "evt_unknown"
  );
  const userEmail = String(
    customerObj.email ??
      payloadData.customer_email ??
      payloadData.user_email ??
      "unknown@example.com"
  );

  const attributes: Record<string, unknown> = isLicenseEvent
    ? {
        key: String(
          asRecord(payloadData.license).key ??
            asRecord(payloadData.properties).license_key ??
            payloadData.license_key ??
            entityId
        ),
        user_email: userEmail,
        status: String(payloadData.status ?? "active"),
        product_id: targetProductId,
        variant_id: mappedSourceVariantId,
        created_at: String(
          payloadData.created_at ?? root.occurred_at ?? new Date().toISOString()
        ),
      }
    : {
        store_id: rawCustomData.lemonsqueezy_store_id ?? null,
        customer_id: String(
          customerObj.id ?? payloadData.customer_id ?? "unknown"
        ),
        product_id: String(
          rawCustomData.lemonsqueezy_product_id ?? targetProductId
        ),
        variant_id: mappedSourceVariantId,
        product_name: String(productObj.name ?? payloadData.product_name ?? ""),
        user_name: customerObj.name ?? null,
        user_email: userEmail,
        status: String(
          payloadData.status ??
            (eventName === "subscription_cancelled" ? "cancelled" : "active")
        ),
        cancelled: eventName === "subscription_cancelled",
        renews_at:
          payloadData.current_period_end_date ??
          payloadData.current_period_end ??
          asRecord(payloadData.current_billing_period).ends_at ??
          null,
        ends_at: payloadData.canceled_at ?? payloadData.ends_at ?? null,
        created_at: String(
          payloadData.created_at ?? root.occurred_at ?? new Date().toISOString()
        ),
      };

  return {
    meta: {
      event_name: eventName,
      custom_data: rawCustomData,
      webhook_id: String(root.id ?? root.event_id ?? entityId),
      test_mode: Boolean(root.test_mode ?? false),
      source_provider: provider,
      source_event: rawEvent,
    },
    data: {
      type: dataType,
      id: entityId,
      attributes,
    },
  };
}

export async function processWebhookRequest(params: {
  provider: TargetProvider;
  rawBody: string;
  headers: Headers | Record<string, string | string[] | undefined>;
  secret: string;
  variantMapping?: Record<string, string>;
}): Promise<WebhookProcessResult> {
  const validSig = await verifyWebhookSignature({
    provider: params.provider,
    rawBody: params.rawBody,
    headers: params.headers,
    secret: params.secret,
  });

  if (!validSig) {
    return {
      ok: false,
      status: 401,
      error: `Invalid ${params.provider} webhook signature.`,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(params.rawBody);
  } catch {
    return {
      ok: false,
      status: 400,
      error: "Webhook body is not valid JSON.",
    };
  }

  const event = normalizeWebhookPayload(
    params.provider,
    parsed,
    params.variantMapping
  );
  return { ok: true, status: 200, event };
}
