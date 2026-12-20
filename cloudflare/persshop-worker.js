/**
 * SHOPDROX x PersShop catalog proxy
 *
 * Cloudflare Worker secrets:
 *   PERSSHOP_API_KEY = Bearer token from PersShop reseller cabinet
 *
 * Deploy this file as the Worker entry point. Never put the API key in the website.
 */
const API_BASE = "https://reseller.persshop.com/api/v1";
const ALLOWED_ORIGINS = new Set([
  "https://umarshov.github.io",
  "http://localhost:5500",
  "http://127.0.0.1:5500"
]);
const DETAIL_CONCURRENCY = 1;
const REQUEST_GAP_MS = 1200;
const MAX_RETRIES = 4;
let lastRequestAt = 0;

function corsHeaders(origin) {
  const allowed = ALLOWED_ORIGINS.has(origin) ? origin : "https://umarshov.github.io";
  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
}

function json(data, status, origin) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: {
      ...corsHeaders(origin),
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=300"
    }
  });
}

function unwrap(value) {
  let current = value;
  for (let i = 0; i < 3; i++) {
    if (current && typeof current === "object" && !Array.isArray(current) && current.data !== undefined) {
      current = current.data;
    } else break;
  }
  return current;
}

function listFrom(value) {
  const body = unwrap(value);
  if (Array.isArray(body)) return body;
  if (!body || typeof body !== "object") return [];
  for (const key of ["items", "results", "catalog", "categories", "offers"]) {
    if (Array.isArray(body[key])) return body[key];
  }
  return [];
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function readableError(value) {
  if (typeof value === "string") return value;
  try { return JSON.stringify(value); } catch { return String(value); }
}

async function persshopFetch(path, env) {
  if (!env.PERSSHOP_API_KEY) throw new Error("Worker secret PERSSHOP_API_KEY is not configured.");
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    const waitForGap = Math.max(0, REQUEST_GAP_MS - (Date.now() - lastRequestAt));
    if (waitForGap) await sleep(waitForGap);
    lastRequestAt = Date.now();
    let response;
    try {
      response = await fetch(API_BASE + path, {
        headers: {
          "Authorization": "Bearer " + env.PERSSHOP_API_KEY,
          "Accept": "application/json"
        }
      });
    } catch (error) {
      if (attempt >= MAX_RETRIES) throw new Error("PersShop connection failed: " + readableError(error && error.message || error));
      await sleep(1500 * Math.pow(2, attempt));
      continue;
    }
    const raw = await response.text();
    let body;
    try { body = raw ? JSON.parse(raw) : {}; }
    catch { body = { message: raw || "Invalid JSON response" }; }
    if (response.ok) return body;

    const message = body && (body.message || body.error || body.detail);
    if ((response.status === 429 || response.status >= 500) && attempt < MAX_RETRIES) {
      const retryAfter = Number(response.headers.get("Retry-After"));
      const delay = Number.isFinite(retryAfter) && retryAfter > 0
        ? Math.min(retryAfter * 1000, 30000)
        : Math.min(2000 * Math.pow(2, attempt), 30000);
      await sleep(delay);
      continue;
    }
    throw new Error("PersShop API HTTP " + response.status + (message ? ": " + readableError(message) : ""));
  }
  throw new Error("PersShop request failed after retries.");
}

function isExcludedKind(kind) {
  const value = String(kind || "").toLowerCase();
  // The ShopDrox catalog includes top-ups and in-game products, not game activation keys.
  return ["game_key", "steam_key", "digital_key", "steam_gift"].includes(value);
}

function toGame(category, detail) {
  const offers = Array.isArray(detail.offers) ? detail.offers : [];
  const items = offers.map((offer, index) => {
    const retailPrice = Number(offer.retailPriceTjs || 0);
    const providerPrice = Number(offer.priceTjs || 0);
    const price = retailPrice > 0 ? retailPrice : providerPrice;
    return {
      id: "ps_" + String(category.id) + "_" + String(offer.offerId ?? index),
      persshopOfferId: String(offer.offerId ?? ""),
      persshopCategoryId: String(category.id),
      cat: String(offer.category || detail.title || category.title || "Основное"),
      name: String(offer.title || "Товар " + (index + 1)),
      amount: String(offer.subtitle || ""),
      price: Number.isFinite(price) && price > 0 ? price.toFixed(2) : "0",
      priceRub: "",
      img: String(offer.imageUrl || detail.imageUrl || category.imageUrl || ""),
      supplierPriceTjs: Number(offer.priceTjs || 0),
      supplierPriceUsd: Number(offer.priceUsd || 0),
      source: "persshop",
      needsPriceSetup: !(Number.isFinite(price) && price > 0)
    };
  });
  const title = String(detail.title || category.title || "Игра");
  return {
    id: "persshop_" + String(category.id),
    persshopId: String(category.id),
    kind: String(category.kind || detail.kind || ""),
    name: title,
    badge: String(detail.subtitle || category.subtitle || "Пополнение"),
    sign: "🎮",
    sub: String(detail.subtitle || category.subtitle || "Товары PersShop"),
    img: String(detail.imageUrl || category.imageUrl || detail.iconUrl || category.iconUrl || ""),
    customCover: "",
    fields: detail.fields || [],
    idCheckField: detail.idCheckField || null,
    items,
    source: "persshop"
  };
}

async function mapLimit(items, limit, task) {
  const output = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      output[index] = await task(items[index], index);
    }
  });
  await Promise.all(workers);
  return output;
}

async function loadCatalog(env, requestedOffset, requestedLimit) {
  // Keep each invocation comfortably below Cloudflare's subrequest limit.
  const limit = Math.max(1, Math.min(5, Number(requestedLimit) || 5));
  const offset = Math.max(0, Number(requestedOffset) || 0);
  const categories = listFrom(await persshopFetch("/catalog?limit=" + limit + "&offset=" + offset, env));
  const eligible = categories.filter(item => item && item.id != null && !isExcludedKind(item.kind));
  const details = await mapLimit(eligible, DETAIL_CONCURRENCY, async category => {
    const result = unwrap(await persshopFetch("/catalog/" + encodeURIComponent(String(category.id)), env));
    const outer = result && typeof result === "object" ? result : {};
    // PersShop wraps category details and offers inside the "category" property.
    const detail = outer.category && typeof outer.category === "object" ? outer.category : outer;
    return toGame(category, detail);
  });

  return {
    ok: true,
    provider: "PersShop",
    importedAt: new Date().toISOString(),
    offset,
    limit,
    categoryCount: details.length,
    productCount: details.reduce((sum, game) => sum + game.items.length, 0),
    hasMore: categories.length === limit,
    nextOffset: offset + categories.length,
    games: details
  };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") || "";
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }
    if (request.method !== "GET") return json({ ok: false, error: "Method not allowed" }, 405, origin);
    if (url.pathname === "/health") return json({ ok: true, provider: "PersShop", keyConfigured: Boolean(env.PERSSHOP_API_KEY) }, 200, origin);
    if (url.pathname === "/catalog-check") {
      try {
        const offset = Math.max(0, Number(url.searchParams.get("offset")) || 0);
        const limit = Math.max(1, Math.min(5, Number(url.searchParams.get("limit")) || 5));
        const raw = await persshopFetch("/catalog?limit=" + limit + "&offset=" + offset, env);
        const categories = listFrom(raw);
        return json({
          ok: true,
          offset,
          limit,
          rawCount: categories.length,
          categories: categories.map(item => ({
            id: item && item.id != null ? String(item.id) : null,
            kind: item && item.kind != null ? String(item.kind) : null,
            title: item && (item.title || item.name) ? String(item.title || item.name) : null,
            excluded: isExcludedKind(item && item.kind)
          }))
        }, 200, origin);
      } catch (error) {
        return json({ ok: false, error: String(error && error.message || error) }, 502, origin);
      }
    }
    if (url.pathname === "/debug") {
      try {
        const id = url.searchParams.get("id");
        if (!id) return json({ ok: false, error: "Pass ?id=category-id" }, 400, origin);
        const raw = await persshopFetch("/catalog/" + encodeURIComponent(id), env);
        const body = unwrap(raw);
        const obj = body && typeof body === "object" ? body : {};
        const detail = obj.category && typeof obj.category === "object" ? obj.category : obj;
        const arrays = {};
        for (const [key, value] of Object.entries(detail)) {
          if (Array.isArray(value)) arrays[key] = { length: value.length, firstItemKeys: value[0] && typeof value[0] === "object" ? Object.keys(value[0]) : [] };
        }
        return json({
          ok: true,
          id,
          rawTopLevelKeys: raw && typeof raw === "object" ? Object.keys(raw) : [],
          unwrappedKeys: Object.keys(obj),
          categoryKeys: detail && typeof detail === "object" ? Object.keys(detail) : [],
          arrays,
          offersCount: Array.isArray(detail.offers) ? detail.offers.length : null,
          detailPreview: {
            id: detail.id,
            title: detail.title,
            fields: detail.fields,
            idCheckField: detail.idCheckField
          }
        }, 200, origin);
      } catch (error) {
        return json({ ok: false, error: String(error && error.message || error) }, 502, origin);
      }
    }
    if (url.pathname !== "/catalog") return json({ ok: false, error: "Not found" }, 404, origin);

    try {
      const catalog = await loadCatalog(env, url.searchParams.get("offset"), url.searchParams.get("limit"));
      return json(catalog, 200, origin);
    } catch (error) {
      return json({ ok: false, error: String(error && error.message || error) }, 502, origin);
    }
  }
};
