import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  normalizeWebhookPayload,
  processWebhookRequest,
} from "../src/lib/webhooks/adapter";
import { generateWebhookAdapterSource } from "../src/lib/webhooks/generator";

function signCreem(secret: string, rawBody: string): string {
  return createHmac("sha256", secret).update(rawBody).digest("hex");
}

function signPaddle(secret: string, ts: string, rawBody: string): string {
  const h1 = createHmac("sha256", secret)
    .update(`${ts}:${rawBody}`)
    .digest("hex");
  return `ts=${ts};h1=${h1}`;
}

function signPolar(
  secret: string,
  id: string,
  ts: string,
  rawBody: string
): string {
  const rawKey = secret.startsWith("whsec_")
    ? Buffer.from(secret.slice(6), "base64")
    : Buffer.from(secret, "utf8");
  const sig = createHmac("sha256", rawKey)
    .update(`${id}.${ts}.${rawBody}`)
    .digest("base64");
  return `v1,${sig}`;
}

describe("webhook payload adapters and signature verification", () => {
  it("verifies and normalizes Creem subscription_created payloads", async () => {
    const secret = "creem_wh_secret_123";
    const payload = {
      id: "evt_creem_1",
      eventType: "subscription.active",
      object: {
        id: "sub_creem_99",
        status: "active",
        product: { id: "creem_prod_var_101_mo", name: "ShipFast Pro" },
        customer: { id: "cust_1", email: "elena@acme-dev.example", name: "Elena" },
        current_period_end_date: "2027-01-12T00:00:00.000Z",
        metadata: { lemonsqueezy_variant_id: "var_101_mo" },
      },
    };
    const rawBody = JSON.stringify(payload);
    const sig = signCreem(secret, rawBody);

    const okRes = await processWebhookRequest({
      provider: "creem",
      rawBody,
      headers: { "creem-signature": sig },
      secret,
    });
    expect(okRes.ok).toBe(true);
    if (okRes.ok) {
      expect(okRes.event.meta.event_name).toBe("subscription_created");
      expect(okRes.event.data.type).toBe("subscriptions");
      expect(okRes.event.data.attributes.variant_id).toBe("var_101_mo");
      expect(okRes.event.data.attributes.user_email).toBe(
        "elena@acme-dev.example"
      );
    }

    const badRes = await processWebhookRequest({
      provider: "creem",
      rawBody,
      headers: { "creem-signature": "deadbeef" },
      secret,
    });
    expect(badRes.ok).toBe(false);
    if (!badRes.ok) {
      expect(badRes.status).toBe(401);
    }
  });

  it("verifies Polar Standard Webhooks and normalizes license & subscription events", async () => {
    const secret = "whsec_dGVzdF9wb2xhcl9zZWNyZXRfMTIzNDU=";
    const payload = {
      type: "subscription.canceled",
      data: {
        id: "sub_polar_77",
        status: "canceled",
        product_id: "polar_prod_1",
        customer: { id: "cus_p1", email: "marcus@northstar.example" },
        canceled_at: "2026-12-31T00:00:00.000Z",
      },
    };
    const rawBody = JSON.stringify(payload);
    const msgId = "msg_001";
    const ts = "1796620000";
    const sig = signPolar(secret, msgId, ts, rawBody);

    const headers = new Headers({
      "webhook-id": msgId,
      "webhook-timestamp": ts,
      "webhook-signature": sig,
    });

    const okRes = await processWebhookRequest({
      provider: "polar",
      rawBody,
      headers,
      secret,
      variantMapping: { polar_prod_1: "var_101_yr" },
    });
    expect(okRes.ok).toBe(true);
    if (okRes.ok) {
      expect(okRes.event.meta.event_name).toBe("subscription_cancelled");
      expect(okRes.event.data.attributes.cancelled).toBe(true);
      expect(okRes.event.data.attributes.variant_id).toBe("var_101_yr");
    }

    const invalid = await processWebhookRequest({
      provider: "polar",
      rawBody,
      headers: new Headers({
        "webhook-id": msgId,
        "webhook-timestamp": ts,
        "webhook-signature": "v1,aW52YWxpZA==",
      }),
      secret,
    });
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) {
      expect(invalid.status).toBe(401);
    }

    const licenseEvent = normalizeWebhookPayload("polar", {
      type: "benefit_grant.created",
      data: {
        id: "grant_1",
        customer_email: "priya@kestrel.example",
        properties: { license_key: "SHIP-9F4A-22C8-E10B" },
      },
    });
    expect(licenseEvent.meta.event_name).toBe("license_key_created");
    expect(licenseEvent.data.type).toBe("license-keys");
    expect(licenseEvent.data.attributes.key).toBe("SHIP-9F4A-22C8-E10B");
  });

  it("verifies Paddle signatures and normalizes order & subscription updates", async () => {
    const secret = "pdl_ntfset_secret_xyz";
    const payload = {
      event_id: "evt_pad_1",
      event_type: "transaction.completed",
      occurred_at: "2026-12-07T05:00:00.000Z",
      data: {
        id: "txn_99",
        customer_id: "ctm_1",
        status: "completed",
        items: [{ price: { product_id: "pro_pad_1" } }],
        custom_data: { lemonsqueezy_variant_id: "var_202_std" },
      },
    };
    const rawBody = JSON.stringify(payload);
    const ts = "1796620100";
    const sig = signPaddle(secret, ts, rawBody);

    const okRes = await processWebhookRequest({
      provider: "paddle",
      rawBody,
      headers: { "paddle-signature": sig },
      secret,
    });
    expect(okRes.ok).toBe(true);
    if (okRes.ok) {
      expect(okRes.event.meta.event_name).toBe("order_created");
      expect(okRes.event.data.type).toBe("orders");
      expect(okRes.event.data.attributes.variant_id).toBe("var_202_std");
    }

    const tampered = await processWebhookRequest({
      provider: "paddle",
      rawBody: `${rawBody} `,
      headers: { "paddle-signature": sig },
      secret,
    });
    expect(tampered.ok).toBe(false);
    if (!tampered.ok) {
      expect(tampered.status).toBe(401);
    }
  });

  it("emits drop-in webhook-adapter.ts compatible with Next.js App Router, Express, and Fetch", () => {
    const source = generateWebhookAdapterSource("creem");
    expect(source).toContain("createWebWebhookHandler");
    expect(source).toContain("createExpressWebhookHandler");
    expect(source).toContain("CREEM_WEBHOOK_SECRET");
    expect(source).toContain("status: 401");
  });
});
