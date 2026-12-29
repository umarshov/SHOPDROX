const ADMIN_EMAILS = new Set([
  "akhmedhalimov649@gmail.com",
  "davaeeee001@gmail.com",
  "muzaffarmuhammadiqbol@gmail.com"
]);

function corsHeaders(origin, env) {
  const allowed = env.ALLOWED_ORIGIN || "https://umarshov.github.io";
  if (origin !== allowed && origin !== allowed.replace(/\/$/, "")) return {};
  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
}

function json(data, status, cors = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...cors }
  });
}

async function verifyAdmin(request, env) {
  const authorization = request.headers.get("Authorization") || "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;

  const response = await fetch(
    "https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=" + encodeURIComponent(env.FIREBASE_API_KEY),
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken: match[1] })
    }
  );
  if (!response.ok) return null;
  const payload = await response.json();
  const user = Array.isArray(payload.users) ? payload.users[0] : null;
  if (!user || user.emailVerified !== true) return null;
  const email = String(user.email || "").trim().toLowerCase();
  if (!ADMIN_EMAILS.has(email)) return null;
  return { uid: String(user.localId || ""), email };
}

async function sha1Hex(value) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-1", bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const cors = corsHeaders(origin, env);
    if (request.method === "OPTIONS") {
      if (!cors["Access-Control-Allow-Origin"]) return new Response(null, { status: 403 });
      return new Response(null, { status: 204, headers: cors });
    }
    if (origin && !cors["Access-Control-Allow-Origin"]) return json({ error: "Origin is not allowed." }, 403);
    if (request.method !== "POST" || new URL(request.url).pathname !== "/sign") {
      return json({ error: "Not found." }, 404, cors);
    }

    try {
      if (!env.CLOUDINARY_CLOUD_NAME || !env.CLOUDINARY_API_KEY || !env.CLOUDINARY_API_SECRET || !env.FIREBASE_API_KEY) {
        return json({ error: "Cloudinary Worker is not configured yet." }, 503, cors);
      }
      const admin = await verifyAdmin(request, env);
      if (!admin) return json({ error: "Только подтверждённый администратор ShopDrox может загружать видео." }, 403, cors);

      // All signed fields are chosen here, never accepted from the browser.
      const timestamp = Math.floor(Date.now() / 1000);
      const folder = "shopdrox-ads";
      const publicId = "ad-" + crypto.randomUUID();
      const signedParams = [
        ["folder", folder],
        ["overwrite", "false"],
        ["public_id", publicId],
        ["timestamp", String(timestamp)]
      ];
      const toSign = signedParams.map(([key, value]) => key + "=" + value).join("&") + env.CLOUDINARY_API_SECRET;
      const signature = await sha1Hex(toSign);

      return json({
        cloud_name: env.CLOUDINARY_CLOUD_NAME,
        api_key: env.CLOUDINARY_API_KEY,
        timestamp,
        signature,
        folder,
        public_id: publicId
      }, 200, cors);
    } catch (error) {
      return json({ error: "Не удалось подготовить защищённую загрузку." }, 500, cors);
    }
  }
};
