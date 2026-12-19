"use strict";

const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");
const { setGlobalOptions } = require("firebase-functions/v2");

setGlobalOptions({
  region: "us-central1",
  maxInstances: 2
});

const DONATIX_API_KEY = defineSecret("DONATIX_API_KEY");

// Donatix integration: catalog and account validation only.
// Live supplier orders are intentionally not exposed until a trusted payment
// provider webhook can verify payment server-side.
const donatixBuckets = new Map();

function donatixLimit(request, action) {
  if (!request.auth || !request.auth.uid) {
    throw new HttpsError("unauthenticated", "Войди в аккаунт, чтобы продолжить.");
  }
  if (request.auth.token.email_verified !== true) {
    throw new HttpsError("permission-denied", "Подтверди электронную почту, чтобы продолжить.");
  }
  const key = action + ":" + String(request.auth.uid).slice(0, 128);
  const now = Date.now();
  const bucket = donatixBuckets.get(key) || { start: now, count: 0 };
  if (now - bucket.start >= 60_000) {
    bucket.start = now;
    bucket.count = 0;
  }
  bucket.count += 1;
  donatixBuckets.set(key, bucket);
  if (donatixBuckets.size > 2000) {
    for (const [id, item] of donatixBuckets) {
      if (now - item.start > 120_000) donatixBuckets.delete(id);
    }
  }
  const max = action === "catalog" ? 15 : 8;
  if (bucket.count > max) {
    throw new HttpsError("resource-exhausted", "Слишком много запросов. Подожди минуту.");
  }
}

async function donatixFetch(path, options) {
  const key = DONATIX_API_KEY.value();
  if (!key) {
    throw new HttpsError("unavailable", "Donatix ещё не настроен администратором.");
  }
  let response;
  try {
    response = await fetch("https://donatix.tj/api/v1" + path, {
      ...options,
      headers: {
        "X-API-Key": key,
        "Accept": "application/json",
        ...(options && options.headers || {})
      },
      signal: AbortSignal.timeout(20_000)
    });
  } catch (error) {
    console.error("Donatix network error:", error && error.name || "network_error");
    throw new HttpsError("unavailable", "Donatix временно не отвечает.");
  }
  let data;
  try {
    data = await response.json();
  } catch (_) {
    throw new HttpsError("unavailable", "Donatix вернул некорректный ответ.");
  }
  if (!response.ok || !data || data.ok !== true) {
    const status = response.status;
    console.error("Donatix API error status:", status);
    if (status === 401 || status === 403) {
      throw new HttpsError("failed-precondition", "Ключ Donatix не принят. Администратору нужно проверить настройки.");
    }
    if (status === 429) {
      throw new HttpsError("resource-exhausted", "Лимит Donatix достигнут. Попробуй позже.");
    }
    throw new HttpsError("unavailable", "Не удалось получить данные Donatix.");
  }
  return data;
}

exports.shopdroxDonatixCategories = onCall(
  {
    secrets: [DONATIX_API_KEY],
    timeoutSeconds: 30,
    memory: "256MiB",
    maxInstances: 2,
    cors: ["https://umarshov.github.io"]
  },
  async (request) => {
    donatixLimit(request, "catalog");
    const data = await donatixFetch("/categories", { method: "GET" });
    return { items: Array.isArray(data.items) ? data.items.slice(0, 300) : [] };
  }
);

exports.shopdroxDonatixProducts = onCall(
  {
    secrets: [DONATIX_API_KEY],
    timeoutSeconds: 30,
    memory: "256MiB",
    maxInstances: 2,
    cors: ["https://umarshov.github.io"]
  },
  async (request) => {
    donatixLimit(request, "catalog");
    const input = request.data || {};
    const allowedKinds = new Set([
      "topup", "telegram_stars", "telegram_premium",
      "steam_topup", "steam_gift", "gift_card", "game_key"
    ]);
    const kind = String(input.kind || "topup");
    if (!allowedKinds.has(kind)) {
      throw new HttpsError("invalid-argument", "Неподдерживаемая категория товаров.");
    }
    const params = new URLSearchParams();
    params.set("kind", kind);
    const categoryId = String(input.category_id || "").trim();
    const query = String(input.q || "").trim();
    const limit = Math.min(500, Math.max(1, Number.parseInt(input.limit, 10) || 100));
    const offset = Math.min(10000, Math.max(0, Number.parseInt(input.offset, 10) || 0));
    if (categoryId) {
      if (!/^[a-zA-Z0-9_-]{1,80}$/.test(categoryId)) {
        throw new HttpsError("invalid-argument", "Некорректная категория.");
      }
      params.set("category_id", categoryId);
    }
    if (query) params.set("q", query.slice(0, 80));
    params.set("limit", String(limit));
    params.set("offset", String(offset));
    const data = await donatixFetch("/products?" + params.toString(), { method: "GET" });
    return { items: Array.isArray(data.items) ? data.items.slice(0, limit) : [] };
  }
);

exports.shopdroxDonatixCheckAccount = onCall(
  {
    secrets: [DONATIX_API_KEY],
    timeoutSeconds: 30,
    memory: "256MiB",
    maxInstances: 2,
    cors: ["https://umarshov.github.io"]
  },
  async (request) => {
    donatixLimit(request, "account-check");
    const input = request.data || {};
    const productId = String(input.product_id || "").trim();
    if (!/^topup-[a-z0-9]{10}$/i.test(productId)) {
      throw new HttpsError("invalid-argument", "Некорректный ID товара.");
    }
    const supplied = input.fields || {};
    const fields = {};
    for (const name of ["player_id", "server", "zone"]) {
      if (supplied[name] !== undefined) {
        const value = String(supplied[name]).trim();
        if (!value || value.length > 100) {
          throw new HttpsError("invalid-argument", "Проверь введённые данные аккаунта.");
        }
        fields[name] = value;
      }
    }
    if (!fields.player_id) {
      throw new HttpsError("invalid-argument", "Укажи ID игрока.");
    }
    const data = await donatixFetch("/accounts/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ product_id: productId, fields })
    });
    return {
      supported: Boolean(data.supported),
      valid: Boolean(data.valid),
      player_name: data.player_name ? String(data.player_name).slice(0, 80) : null,
      region: data.region ? String(data.region).slice(0, 40) : null
    };
  }
);
