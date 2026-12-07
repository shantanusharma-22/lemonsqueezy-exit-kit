import { describe, expect, it } from "vitest";
import {
  exportLemonSqueezyStore,
  type FetchLike,
} from "../src/lib/exporters/lemonsqueezy";
import { validateExitSnapshot } from "../src/lib/validation";

function makeJsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/vnd.api+json",
      ...headers,
    },
  });
}

describe("Lemon Squeezy read-only exporter", () => {
  it("paginates >100 records across links.next and uses strictly GET requests", async () => {
    const methodsCalled: string[] = [];
    const totalCustomers = 125;

    const fakeFetch: FetchLike = async (input, init) => {
      methodsCalled.push(init?.method ?? "GET");
      const url = new URL(input);
      const pageMatch = url.searchParams.get("page[number]") ?? "1";
      const page = Number(pageMatch);

      if (url.pathname.endsWith("/stores/48219")) {
        return makeJsonResponse({
          data: {
            id: "48219",
            type: "stores",
            attributes: {
              name: "Big Store",
              slug: "big-store",
              domain: "big.example.com",
              url: "https://big.lemonsqueezy.com",
              currency: "USD",
            },
          },
        });
      }

      if (url.pathname.endsWith("/products")) {
        return makeJsonResponse({
          data: [
            {
              id: "101",
              type: "products",
              attributes: {
                store_id: 48219,
                name: "Pro Plan",
                slug: "pro-plan",
                status: "published",
                price: 2900,
              },
            },
          ],
          links: { next: null },
        });
      }

      if (url.pathname.endsWith("/variants")) {
        return makeJsonResponse({
          data: [
            {
              id: "201",
              type: "variants",
              attributes: {
                product_id: 101,
                name: "Monthly",
                slug: "monthly",
                price: 2900,
                is_subscription: true,
                interval: "month",
                interval_count: 1,
                status: "published",
                sort: 1,
              },
            },
          ],
          links: { next: null },
        });
      }

      if (url.pathname.endsWith("/customers")) {
        const start = (page - 1) * 100;
        const end = Math.min(start + 100, totalCustomers);
        const data = Array.from({ length: end - start }, (_, idx) => {
          const id = start + idx + 1;
          return {
            id: String(id),
            type: "customers",
            attributes: {
              store_id: 48219,
              name: `Customer ${id}`,
              email: `user${id}@example.com`,
              status: "subscribed",
              total_revenue_currency: 2900,
              mrr: 2900,
              created_at: "2026-10-01T00:00:00.000Z",
            },
          };
        });
        const nextUrl =
          end < totalCustomers
            ? `${url.origin}${url.pathname}?filter[store_id]=48219&page[size]=100&page[number]=${page + 1}`
            : null;
        return makeJsonResponse({ data, links: { next: nextUrl } });
      }

      if (url.pathname.endsWith("/subscriptions")) {
        const start = (page - 1) * 100;
        const end = Math.min(start + 100, totalCustomers);
        const data = Array.from({ length: end - start }, (_, idx) => {
          const id = start + idx + 1;
          return {
            id: `sub_${id}`,
            type: "subscriptions",
            attributes: {
              customer_id: id,
              product_id: 101,
              variant_id: 201,
              user_email: `user${id}@example.com`,
              status: "active",
              renews_at: "2027-01-01T00:00:00.000Z",
              cancelled: false,
              created_at: "2026-10-01T00:00:00.000Z",
            },
          };
        });
        const nextUrl =
          end < totalCustomers
            ? `${url.origin}${url.pathname}?filter[store_id]=48219&page[size]=100&page[number]=${page + 1}`
            : null;
        return makeJsonResponse({ data, links: { next: nextUrl } });
      }

      return makeJsonResponse({ data: [], links: { next: null } });
    };

    const logs: string[] = [];
    const snapshot = await exportLemonSqueezyStore({
      storeId: "48219",
      apiKey: "lsq_test_key",
      fetchImpl: fakeFetch,
      sleepImpl: async () => {},
      logger: {
        info: (msg) => logs.push(msg),
        warn: (msg) => logs.push(msg),
      },
    });

    expect(methodsCalled.every((m) => m === "GET")).toBe(true);
    expect(snapshot.customers).toHaveLength(125);
    expect(snapshot.subscribers).toHaveLength(125);
    expect(snapshot.metadata.counts.activeSubscribers).toBe(125);
    expect(validateExitSnapshot(snapshot).ok).toBe(true);
    expect(logs.some((l) => l.includes("page 2"))).toBe(true);
  });

  it("retries HTTP 429 responses with backoff and progress warnings", async () => {
    let attempts = 0;
    const sleepCalls: number[] = [];
    const warnings: string[] = [];

    const fakeFetch: FetchLike = async (input) => {
      const url = new URL(input);
      if (url.pathname.endsWith("/products")) {
        attempts += 1;
        if (attempts <= 2) {
          return new Response("Too Many Requests", {
            status: 429,
            headers: attempts === 1 ? { "Retry-After": "1" } : {},
          });
        }
      }
      if (url.pathname.endsWith("/stores/48219")) {
        return makeJsonResponse({
          data: {
            id: "48219",
            type: "stores",
            attributes: { name: "Retry Store", slug: "retry-store", currency: "USD" },
          },
        });
      }
      return makeJsonResponse({ data: [], links: { next: null } });
    };

    const snapshot = await exportLemonSqueezyStore({
      storeId: "48219",
      apiKey: "lsq_test_key",
      baseDelayMs: 200,
      fetchImpl: fakeFetch,
      sleepImpl: async (ms) => {
        sleepCalls.push(ms);
      },
      logger: {
        info: () => {},
        warn: (msg) => warnings.push(msg),
      },
    });

    expect(attempts).toBe(3);
    expect(sleepCalls).toEqual([1000, 400]);
    expect(warnings.some((w) => w.includes("HTTP 429"))).toBe(true);
    expect(validateExitSnapshot(snapshot).ok).toBe(true);
  });
});
