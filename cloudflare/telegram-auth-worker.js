const ALLOWED_ORIGIN = "https://umarshov.github.io";
const FIREBASE_PROJECT_ID = "donat-shop-tj";
const MAX_AUTH_AGE_SECONDS = 10 * 60;

function json(data, status = 200, origin = ALLOWED_ORIGIN) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "access-control-allow-origin": origin,
      "access-control-allow-methods": "POST, OPTIONS",
      "access-control-allow-headers": "content-type",
      "vary": "Origin",
      "cache-control": "no-store"
    }
  });
}

function base64url(input) {
  const bytes = input instanceof Uint8Array ? input : new TextEncoder().encode(input);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\\+/g, "-").replace(/\\//g, "_");
}

function pemToArrayBuffer(pem) {
  const body = pem.replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\\s/g, "");
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

async function sha256(data) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", data));
}

async function hmacSha256(keyBytes, message) {
  const key = await crypto.subtle.importKey(
    "raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message)));
}

function constantTimeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

async function verifyTelegram(data, botToken) {
  if (!data || typeof data !== "object" || typeof data.hash !== "string") return false;
  const received = data.hash.toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(received)) return false;

  const authDate = Number(data.auth_date);
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isInteger(authDate) || authDate > now + 30 || now - authDate > MAX_AUTH_AGE_SECONDS) return false;

  const checkString = Object.keys(data)
    .filter((key) => key !== "hash" && data[key] !== undefined && data[key] !== null)
    .sort()
    .map((key) => `${key}=${String(data[key])}`)
    .join("\\n");

  const secretKey = await sha256(new TextEncoder().encode(botToken));
  const expected = await hmacSha256(secretKey, checkString);
  const receivedBytes = Uint8Array.from(received.match(/.{2}/g), (hex) => parseInt(hex, 16));
  return constantTimeEqual(expected, receivedBytes);
}

async function createFirebaseCustomToken(uid, serviceAccount) {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = base64url(JSON.stringify({
    iss: serviceAccount.client_email,
    sub: serviceAccount.client_email,
    aud: "https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit",
    iat: now,
    exp: now + 3600,
    uid,
    claims: { provider: "telegram" }
  }));
  const unsigned = `${header}.${payload}`;
  const privateKey = await crypto.subtle.importKey(
    "pkcs8",
    pemToArrayBuffer(serviceAccount.private_key),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = new Uint8Array(await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5", privateKey, new TextEncoder().encode(unsigned)
  ));
  return `${unsigned}.${base64url(signature)}`;
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    if (origin !== ALLOWED_ORIGIN) return new Response("Forbidden", { status: 403 });

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "access-control-allow-origin": ALLOWED_ORIGIN,
          "access-control-allow-methods": "POST, OPTIONS",
          "access-control-allow-headers": "content-type",
          "access-control-max-age": "86400",
          "vary": "Origin"
        }
      });
    }

    if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
    if (!env.TELEGRAM_BOT_TOKEN || !env.FIREBASE_SERVICE_ACCOUNT) {
      return json({ error: "Server authentication is not configured" }, 503);
    }

    try {
      const raw = await request.text();
      if (raw.length > 16000) return json({ error: "Request too large" }, 413);
      const telegramData = JSON.parse(raw);
      if (!(await verifyTelegram(telegramData, env.TELEGRAM_BOT_TOKEN))) {
        return json({ error: "Invalid or expired Telegram login" }, 401);
      }

      const telegramId = String(telegramData.id || "");
      if (!/^\\d{1,20}$/.test(telegramId)) return json({ error: "Invalid Telegram user ID" }, 400);

      let serviceAccount;
      try {
        serviceAccount = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT);
      } catch {
        return json({ error: "Firebase service account secret is not valid JSON" }, 503);
      }
      if (serviceAccount.project_id !== FIREBASE_PROJECT_ID ||
          !serviceAccount.client_email || !serviceAccount.private_key) {
        return json({ error: "Firebase service account configuration is invalid" }, 503);
      }

      const customToken = await createFirebaseCustomToken(`tg_${telegramId}`, serviceAccount);
      return json({
        customToken,
        user: {
          uid: `tg_${telegramId}`,
          telegramId,
          displayName: [telegramData.first_name, telegramData.last_name].filter(Boolean).join(" "),
          username: telegramData.username || "",
          photoURL: telegramData.photo_url || ""
        }
      });
    } catch (error) {
      console.error("Telegram authentication failed", error);
      return json({ error: "Authentication service error" }, 500);
    }
  }
};
