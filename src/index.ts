#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import {
  DESTINATIONS,
  checkoutUrl,
  destinationUrl,
  getLivePlans,
  resolveDestinationCode,
} from "./catalog.js";

const server = new McpServer({
  name: "cfj-link-mcp-server",
  version: "1.0.0",
});

server.tool(
  "search_esim_plans",
  "Search and filter live CFJ-Link travel eSIM data plans (67 plans across 16 covered destinations). Supports queries in English, Traditional/Simplified Chinese, Vietnamese, or ISO country codes.",
  {
    destination: z.string().optional().describe("ISO 2-letter code or destination name (e.g. JP, HK, Japan, 日本, Nhật Bản)"),
    query: z.string().optional().describe("Free-text search query (destination, Singtel, unlimited, 100G, etc.)"),
    max_price_usd: z.number().positive().optional().describe("Maximum price in USD"),
    min_data_gb: z.number().nonnegative().optional().describe("Minimum data allowance in GB (unlimited plans always match)"),
    min_days: z.number().int().positive().optional().describe("Minimum validity in days"),
    max_days: z.number().int().positive().optional().describe("Maximum validity in days"),
    unlimited_only: z.boolean().optional().describe("Only return unlimited data plans"),
    limit: z.number().int().min(1).max(67).optional().describe("Maximum number of results to return (default 15)"),
  },
  async (args) => {
    const all = await getLivePlans();
    const destCode = resolveDestinationCode(args.destination) || resolveDestinationCode(args.query);

    let filtered = all.filter((p) => {
      if (destCode && !p.coverage.includes(destCode)) return false;
      if (args.max_price_usd !== undefined && p.price_usd > args.max_price_usd) return false;
      if (args.min_data_gb !== undefined && !p.data_unlimited && (p.data_gb ?? 0) < args.min_data_gb) return false;
      if (args.min_days !== undefined && p.days < args.min_days) return false;
      if (args.max_days !== undefined && p.days > args.max_days) return false;
      if (args.unlimited_only && !p.data_unlimited) return false;
      if (args.query && !destCode) {
        const q = args.query.trim().toLowerCase();
        const hay = [p.package_id, p.group_code, p.group_name, p.name, p.data_display, ...p.coverage].join(" ").toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    filtered.sort((a, b) => a.price_usd - b.price_usd || a.days - b.days);
    const limit = args.limit ?? 15;
    const sliced = filtered.slice(0, limit);

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              total_catalog_plans: all.length,
              matched_count: filtered.length,
              returned_count: sliced.length,
              currency: "USD",
              activation_note: "Scan QR code or enter LPA code to activate in about 5 minutes.",
              plans: sliced,
            },
            null,
            2,
          ),
        },
      ],
    };
  },
);

server.tool(
  "get_destination_pricing",
  "Get all live CFJ-Link data eSIM plans, price range, data options, and official landing page URLs for a specific destination code (e.g. HK, JP, SG, KR, TH, US, GB).",
  {
    destination: z.string().min(1).describe("Destination ISO code or name in English, Chinese, or Vietnamese (e.g. JP, 日本, Hong Kong)"),
  },
  async ({ destination }) => {
    const code = resolveDestinationCode(destination);
    if (!code) {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: JSON.stringify({
              error: "Unsupported destination: " + destination,
              supported_destinations: Object.values(DESTINATIONS).map((d) => ({
                code: d.code,
                en: d.en,
                zh_tw: d.zhHant,
                vi: d.vi,
              })),
            }, null, 2),
          },
        ],
      };
    }

    const all = await getLivePlans();
    const plans = all
      .filter((p) => p.coverage.includes(code))
      .sort((a, b) => (a.group_code === code ? 0 : 1) - (b.group_code === code ? 0 : 1) || a.price_usd - b.price_usd);

    const prices = plans.map((p) => p.price_usd);
    const info = DESTINATIONS[code];
    const supportsMainlandRoaming = plans.some((p) => p.supports_mainland_china_roaming);

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              destination_code: code,
              destination_name: { en: info.en, zh_tw: info.zhHant, vi: info.vi },
              plan_count: plans.length,
              currency: "USD",
              lowest_price_usd: Math.min(...prices),
              highest_price_usd: Math.max(...prices),
              mainland_china_roaming_note: supportsMainlandRoaming
                ? "中國大陸支持漫遊，也支持長期漫遊"
                : null,
              official_pages: {
                zh_tw: destinationUrl(code, "zh-TW"),
                en: destinationUrl(code, "en"),
                vi: destinationUrl(code, "vi"),
              },
              plans,
            },
            null,
            2,
          ),
        },
      ],
    };
  },
);

server.tool(
  "compare_plans",
  "Compare 2 to 5 CFJ-Link data eSIM plans side-by-side by package_id (price USD, price per GB, validity days, data cap, coverage, and checkout URL).",
  {
    package_ids: z.array(z.string().min(1)).min(2).max(5).describe("2 to 5 package_id values from search_esim_plans or get_destination_pricing"),
  },
  async ({ package_ids }) => {
    const all = await getLivePlans();
    const byId = new Map(all.map((p) => [p.package_id, p]));
    const found = [];
    const missing = [];

    for (const id of package_ids) {
      const p = byId.get(id);
      if (p) found.push(p);
      else missing.push(id);
    }

    if (found.length < 2) {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: JSON.stringify({ error: "At least 2 valid package_ids are required", missing }, null, 2),
          },
        ],
      };
    }

    const cheapest = [...found].sort((a, b) => a.price_usd - b.price_usd)[0];
    const bestPerGb = [...found]
      .filter((p) => p.price_per_gb_usd !== null)
      .sort((a, b) => (a.price_per_gb_usd ?? 999) - (b.price_per_gb_usd ?? 999))[0] || null;

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              compared_count: found.length,
              missing_ids: missing,
              summary: {
                lowest_price_plan: cheapest.package_id,
                lowest_price_usd: cheapest.price_usd,
                best_value_per_gb_plan: bestPerGb?.package_id ?? null,
                best_value_per_gb_usd: bestPerGb?.price_per_gb_usd ?? null,
              },
              comparison: found.map((p) => ({
                package_id: p.package_id,
                group_code: p.group_code,
                name: p.name,
                data_display: p.data_display,
                days: p.days,
                price_usd: p.price_usd,
                price_per_gb_usd: p.price_per_gb_usd,
                coverage_count: p.coverage.length,
                coverage: p.coverage,
                supports_mainland_china_roaming: p.supports_mainland_china_roaming,
                checkout_url: p.checkout_url,
              })),
            },
            null,
            2,
          ),
        },
      ],
    };
  },
);

server.tool(
  "get_checkout_link",
  "Get the official CFJ-Link destination landing page URL and Web App checkout URL for a given package_id and/or destination.",
  {
    package_id: z.string().optional().describe("Exact package_id (e.g. pkg_ks_hk_30d100g)"),
    destination: z.string().optional().describe("Destination ISO code or name (e.g. HK, JP, Japan)"),
    lang: z.enum(["zh-TW", "en", "vi"]).optional().describe("Preferred landing page language (default: en)"),
  },
  async ({ package_id, destination, lang = "en" }) => {
    const all = await getLivePlans();

    if (package_id) {
      const plan = all.find((p) => p.package_id === package_id);
      if (!plan) {
        return {
          isError: true,
          content: [{ type: "text", text: JSON.stringify({ error: "Unknown package_id: " + package_id }) }],
        };
      }
      const code = resolveDestinationCode(destination) || plan.group_code;
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                package_id: plan.package_id,
                name: plan.name,
                price_usd: plan.price_usd,
                currency: "USD",
                destination_code: code,
                destination_page_url: destinationUrl(code, lang),
                checkout_url: checkoutUrl(plan.package_id, code),
              },
              null,
              2,
            ),
          },
        ],
      };
    }

    const code = resolveDestinationCode(destination);
    if (!code) {
      return {
        isError: true,
        content: [{ type: "text", text: JSON.stringify({ error: "Provide a valid package_id or destination code." }) }],
      };
    }

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              destination_code: code,
              destination_page_url: destinationUrl(code, lang),
              checkout_url: "https://web-app.cfj-global.com/?country=" + code,
            },
            null,
            2,
          ),
        },
      ],
    };
  },
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error("Fatal error in cfj-link-mcp-server:", err);
  process.exit(1);
});
