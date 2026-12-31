// Checks that a request comes from the owner, signed in through Cloudflare Access.
// Cloudflare Access adds a signed token (a "JWT") to every request it lets through.
// We check the signature with Cloudflare's public keys, then the token's details,
// then that the email is in ADMIN_EMAILS. Anything unexpected = no entry. This never throws.
import { isLocalHost } from "./http.js";

const CERTS_TTL_MS = 10 * 60 * 1000; // keep Cloudflare's public keys for 10 minutes
const REFETCH_GAP_MS = 60 * 1000; // ask again for unknown keys at most once a minute
const LEEWAY_S = 60; // allow clocks to differ by a minute

// Public keys per team: { keys: Map(kid → CryptoKey), fetchedAt, lastAttempt }
const keyCache = new Map();

// "fresheye", "fresheye.cloudflareaccess.com" or "https://fresheye.cloudflareaccess.com" → https origin.
export function teamOrigin(value) {
  const raw = String(value || "").trim();
  if (!raw) return null;
  try {
    if (/^https:\/\//i.test(raw)) {
      const u = new URL(raw);
      if (u.protocol !== "https:" || u.username || u.password || !u.hostname) return null;
      return u.origin;
    }
    if (/^[a-z0-9-]{1,63}$/i.test(raw)) return `https://${raw.toLowerCase()}.cloudflareaccess.com`;
    if (/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(raw)) return `https://${raw.toLowerCase()}`;
  } catch {
    return null;
  }
  return null;
}

function adminEmails(value) {
  return String(value || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

// Is the admin switched on (all three secrets present)?
export function adminConfigured(env) {
  return !!(teamOrigin(env.ACCESS_TEAM_DOMAIN) && String(env.ACCESS_AUD || "").trim() && adminEmails(env.ADMIN_EMAILS).length);
}

function b64urlToBytes(s) {
  if (typeof s !== "string" || !/^[A-Za-z0-9_-]*$/.test(s)) throw new Error("bad base64url");
  const pad = s.length % 4 === 2 ? "==" : s.length % 4 === 3 ? "=" : s.length % 4 === 1 ? null : "";
  if (pad === null) throw new Error("bad base64url length");
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function b64urlJson(s) {
  return JSON.parse(new TextDecoder().decode(b64urlToBytes(s)));
}

function readCookie(header, name) {
  if (!header) return null;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    if (part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}

// Token from Access: the Cf-Access-Jwt-Assertion header, otherwise the CF_Authorization cookie.
function getToken(request) {
  const header = request.headers.get("Cf-Access-Jwt-Assertion");
  if (header && header.trim()) return header.trim();
  const cookie = readCookie(request.headers.get("Cookie"), "CF_Authorization");
  return cookie || null;
}

async function importKeys(jwks) {
  const keys = new Map();
  const list = jwks && Array.isArray(jwks.keys) ? jwks.keys : [];
  for (const jwk of list) {
    try {
      if (!jwk || jwk.kty !== "RSA" || typeof jwk.kid !== "string" || !jwk.n || !jwk.e) continue;
      if (jwk.alg && jwk.alg !== "RS256") continue;
      const key = await crypto.subtle.importKey(
        "jwk",
        { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
        { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
        false,
        ["verify"],
      );
      keys.set(jwk.kid, key);
    } catch {
      // skip keys we can't read
    }
  }
  return keys;
}

async function fetchTeamKeys(origin) {
  const res = await fetch(`${origin}/cdn-cgi/access/certs`, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error(`certs fetch failed: ${res.status}`);
  return importKeys(await res.json());
}

// Finds the public key for a "kid", fetching Cloudflare's keys when needed.
async function findKey(origin, kid, testJwks) {
  if (testJwks !== null) {
    let entry = keyCache.get(`test:${testJwks}`);
    if (!entry) {
      entry = { keys: await importKeys(JSON.parse(testJwks)), fetchedAt: Date.now(), lastAttempt: Date.now() };
      keyCache.set(`test:${testJwks}`, entry);
    }
    return entry.keys.get(kid) || null;
  }
  const now = Date.now();
  let entry = keyCache.get(origin);
  const fresh = entry && now - entry.fetchedAt < CERTS_TTL_MS;
  if (fresh && entry.keys.has(kid)) return entry.keys.get(kid);
  // First time, out of date, or an unknown kid: ask Cloudflare again, but at most once a minute.
  // (If Cloudflare can't be reached, the last keys we had keep working in the meantime.)
  if (!entry || now - entry.lastAttempt >= REFETCH_GAP_MS) {
    const previous = entry;
    entry = { keys: previous ? previous.keys : new Map(), fetchedAt: previous ? previous.fetchedAt : 0, lastAttempt: now };
    keyCache.set(origin, entry);
    try {
      const keys = await fetchTeamKeys(origin);
      entry.keys = keys;
      entry.fetchedAt = Date.now();
    } catch (err) {
      console.error("Access: couldn't fetch public keys", String(err && err.message));
    }
  }
  return entry.keys.get(kid) || null;
}

/**
 * Checks the request. Returns one of:
 *   { ok: true, email }
 *   { ok: false, reason: "off" }     admin isn't switched on (a secret is missing)
 *   { ok: false, reason: "signin" }  no token, or the token isn't valid
 *   { ok: false, reason: "email" }   valid token, but the email isn't allowed
 */
export async function checkAdmin(request, env) {
  try {
    const origin = teamOrigin(env.ACCESS_TEAM_DOMAIN);
    const aud = String(env.ACCESS_AUD || "").trim();
    const allowed = adminEmails(env.ADMIN_EMAILS);
    if (!origin || !aud || !allowed.length) return { ok: false, reason: "off" };

    const token = getToken(request);
    if (!token || token.length > 16384) return { ok: false, reason: "signin" };
    const parts = token.split(".");
    if (parts.length !== 3) return { ok: false, reason: "signin" };

    const header = b64urlJson(parts[0]);
    const payload = b64urlJson(parts[1]);
    if (!header || header.alg !== "RS256" || typeof header.kid !== "string") return { ok: false, reason: "signin" };
    if (!payload || typeof payload !== "object") return { ok: false, reason: "signin" };

    // Test keys are only ever used on this computer (127.0.0.1 / localhost).
    const url = new URL(request.url);
    // …and only together with the made-up test team, so they can never unlock the real one.
    const testJwks = isLocalHost(url) && origin === "https://fresheye-test.cloudflareaccess.com" &&
      typeof env.ACCESS_TEST_JWKS === "string" && env.ACCESS_TEST_JWKS.trim()
      ? env.ACCESS_TEST_JWKS.trim()
      : null;

    const key = await findKey(origin, header.kid, testJwks);
    if (!key) return { ok: false, reason: "signin" };
    const signature = b64urlToBytes(parts[2]);
    const signed = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
    const valid = await crypto.subtle.verify({ name: "RSASSA-PKCS1-v1_5" }, key, signature, signed);
    if (!valid) return { ok: false, reason: "signin" };

    const auds = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (!auds.includes(aud)) return { ok: false, reason: "signin" };
    if (payload.iss !== origin) return { ok: false, reason: "signin" };
    const now = Math.floor(Date.now() / 1000);
    if (typeof payload.exp !== "number" || now > payload.exp + LEEWAY_S) return { ok: false, reason: "signin" };
    if (payload.nbf !== undefined && (typeof payload.nbf !== "number" || now < payload.nbf - LEEWAY_S)) {
      return { ok: false, reason: "signin" };
    }
    if (payload.iat !== undefined && (typeof payload.iat !== "number" || payload.iat > now + LEEWAY_S)) {
      return { ok: false, reason: "signin" };
    }

    const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
    if (!email) return { ok: false, reason: "signin" };
    if (!allowed.includes(email)) return { ok: false, reason: "email" };
    return { ok: true, email };
  } catch (err) {
    console.error("Access check failed", String(err && err.message));
    return { ok: false, reason: "signin" };
  }
}
