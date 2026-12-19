export const API_URL = "https://api.cfj-global.com/customer/packages";
export const SITE_BASE = "https://www.cfj-global.com";
export const WEBAPP_BASE = "https://web-app.cfj-global.com";
const CACHE_TTL_MS = 5 * 60 * 1000;

export interface DestInfo {
  code: string;
  zhHant: string;
  zhHans: string;
  en: string;
  vi: string;
  aliases: string[];
}

export const DESTINATIONS: Record<string, DestInfo> = {
  HK: { code: "HK", zhHant: "香港", zhHans: "香港", en: "Hong Kong", vi: "Hồng Kông", aliases: ["hk", "hong kong", "hongkong", "香港", "hồng kông"] },
  SG: { code: "SG", zhHant: "新加坡", zhHans: "新加坡", en: "Singapore", vi: "Singapore", aliases: ["sg", "singapore", "新加坡", "singtel"] },
  JP: { code: "JP", zhHant: "日本", zhHans: "日本", en: "Japan", vi: "Nhật Bản", aliases: ["jp", "japan", "日本", "nhật bản", "nhat ban", "tokyo", "osaka"] },
  KR: { code: "KR", zhHant: "韓國", zhHans: "韩国", en: "South Korea", vi: "Hàn Quốc", aliases: ["kr", "korea", "south korea", "韓國", "韩国", "hàn quốc", "han quoc", "seoul"] },
  TW: { code: "TW", zhHant: "台灣", zhHans: "台湾", en: "Taiwan", vi: "Đài Loan", aliases: ["tw", "taiwan", "台灣", "台湾", "đài loan", "dai loan", "taipei"] },
  MO: { code: "MO", zhHant: "澳門", zhHans: "澳门", en: "Macau", vi: "Ma Cao", aliases: ["mo", "macau", "macao", "澳門", "澳门", "ma cao"] },
  MY: { code: "MY", zhHant: "馬來西亞", zhHans: "马来西亚", en: "Malaysia", vi: "Malaysia", aliases: ["my", "malaysia", "馬來西亞", "马来西亚", "kuala lumpur"] },
  ID: { code: "ID", zhHant: "印尼", zhHans: "印尼", en: "Indonesia", vi: "Indonesia", aliases: ["id", "indonesia", "印尼", "印度尼西亞", "印度尼西亚", "bali", "jakarta"] },
  PH: { code: "PH", zhHant: "菲律賓", zhHans: "菲律宾", en: "Philippines", vi: "Philippines", aliases: ["ph", "philippines", "菲律賓", "菲律宾", "manila"] },
  TH: { code: "TH", zhHant: "泰國", zhHans: "泰国", en: "Thailand", vi: "Thái Lan", aliases: ["th", "thailand", "泰國", "泰国", "thái lan", "thai lan", "bangkok"] },
  VN: { code: "VN", zhHant: "越南", zhHans: "越南", en: "Vietnam", vi: "Việt Nam", aliases: ["vn", "vietnam", "viet nam", "越南", "việt nam"] },
  AE: { code: "AE", zhHant: "阿聯酋", zhHans: "阿联酋", en: "United Arab Emirates", vi: "UAE", aliases: ["ae", "uae", "dubai", "united arab emirates", "阿聯酋", "阿联酋", "杜拜", "迪拜"] },
  GB: { code: "GB", zhHant: "英國", zhHans: "英国", en: "United Kingdom", vi: "Vương quốc Anh", aliases: ["gb", "uk", "united kingdom", "britain", "英國", "英国", "london", "vương quốc anh"] },
  DE: { code: "DE", zhHant: "德國", zhHans: "德国", en: "Germany", vi: "Đức", aliases: ["de", "germany", "德國", "德国", "đức", "duc", "berlin", "frankfurt"] },
  US: { code: "US", zhHant: "美國", zhHans: "美国", en: "United States", vi: "Hoa Kỳ", aliases: ["us", "usa", "united states", "america", "美國", "美国", "hoa kỳ", "hoa ky"] },
  CA: { code: "CA", zhHant: "加拿大", zhHans: "加拿大", en: "Canada", vi: "Canada", aliases: ["ca", "canada", "加拿大", "toronto", "vancouver"] },
};

export interface EsimPlan {
  package_id: string;
  group_code: string;
  group_name: string;
  name: string;
  data_gb: number | null;
  data_unlimited: boolean;
  data_display: string;
  days: number;
  price_usd: number;
  currency: "USD";
  price_per_gb_usd: number | null;
  coverage: string[];
  supports_mainland_china_roaming: boolean;
  data_only: boolean;
  with_number: boolean;
  is_popular: boolean;
  destination_url_en: string;
  destination_url_zh: string;
  destination_url_vi: string;
  checkout_url: string;
}

interface RawGroup {
  country_code: string;
  country_name: string;
  region?: string;
  packages?: Array<{
    package_id: string;
    name: string;
    data_gb: number | null;
    data_amount?: string | null;
    days: number;
    price_usd: number;
    currency?: string;
    data_only?: boolean;
    is_popular?: boolean;
    kind?: string;
    with_number?: boolean;
    coverage?: string[];
    rules?: string;
    sale_open?: boolean;
  }>;
}

let cachedPlans: EsimPlan[] | null = null;
let cacheExpiresAt = 0;

export function destinationUrl(code: string, lang: "zh-TW" | "en" | "vi" = "en"): string {
  const cl = code.toLowerCase();
  if (lang === "zh-TW") return SITE_BASE + "/esim/" + cl;
  return SITE_BASE + "/" + lang + "/esim/" + cl;
}

export function checkoutUrl(packageId: string, code: string): string {
  return WEBAPP_BASE + "/?country=" + encodeURIComponent(code.toUpperCase()) + "&pkg=" + encodeURIComponent(packageId);
}

export function resolveDestinationCode(input?: string): string | null {
  if (!input) return null;
  const q = input.trim().toLowerCase();
  if (!q) return null;
  const upper = q.toUpperCase();
  if (DESTINATIONS[upper]) return upper;
  for (const [code, info] of Object.entries(DESTINATIONS)) {
    if (info.aliases.some((a) => a === q || q.includes(a))) {
      return code;
    }
  }
  return null;
}

export async function getLivePlans(forceRefresh = false): Promise<EsimPlan[]> {
  const now = Date.now();
  if (!forceRefresh && cachedPlans && now < cacheExpiresAt) {
    return cachedPlans;
  }

  const res = await fetch(API_URL, {
    headers: { "User-Agent": "cfj-link-mcp-server/1.0.0", Accept: "application/json" },
  });
  if (!res.ok) {
    throw new Error("Failed to fetch CFJ-Link catalog: HTTP " + res.status);
  }
  const json = (await res.json()) as { data?: { items?: RawGroup[] } | RawGroup[] };
  const groups: RawGroup[] = Array.isArray(json.data)
    ? json.data
    : Array.isArray(json.data?.items)
      ? json.data.items
      : [];

  const plans: EsimPlan[] = [];
  for (const grp of groups) {
    const gc = String(grp.country_code || "").toUpperCase();
    for (const p of grp.packages || []) {
      // Strictly exclude non-data / SMS verification-number items
      if (p.kind !== "data") continue;
      if (p.sale_open === false) continue;

      const covSet = new Set<string>();
      if (DESTINATIONS[gc]) covSet.add(gc);
      for (const c of p.coverage || []) {
        const cu = String(c).toUpperCase();
        if (DESTINATIONS[cu]) covSet.add(cu);
      }
      const coverage = Array.from(covSet).sort();
      const gb = p.data_gb != null && p.data_gb > 0 ? Number(p.data_gb) : null;
      const unlimited = gb === null;
      const price = Number(p.price_usd);

      plans.push({
        package_id: String(p.package_id),
        group_code: gc,
        group_name: DESTINATIONS[gc]?.en || grp.country_name || gc,
        name: String(p.name),
        data_gb: gb,
        data_unlimited: unlimited,
        data_display: unlimited ? "Unlimited" : gb + " GB",
        days: Number(p.days),
        price_usd: Math.round(price * 100) / 100,
        currency: "USD",
        price_per_gb_usd: gb ? Math.round((price / gb) * 1000) / 1000 : null,
        coverage,
        supports_mainland_china_roaming: String(p.rules || "").includes("中國大陸支持漫遊"),
        data_only: Boolean(p.data_only ?? true),
        with_number: Boolean(p.with_number ?? false),
        is_popular: Boolean(p.is_popular ?? false),
        destination_url_en: destinationUrl(gc, "en"),
        destination_url_zh: destinationUrl(gc, "zh-TW"),
        destination_url_vi: destinationUrl(gc, "vi"),
        checkout_url: checkoutUrl(String(p.package_id), gc),
      });
    }
  }

  cachedPlans = plans;
  cacheExpiresAt = now + CACHE_TTL_MS;
  return plans;
}
