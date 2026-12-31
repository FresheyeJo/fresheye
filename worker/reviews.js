// Visitor reviews: the "Write a review" form, daily limits, photo cleaning and publishing.
import { HttpError, ammanDate } from "./http.js";
import { getItem, getSubmission, itemExists, mergeSettings, getSaved, isInitialised, requireDb } from "./db.js";
import { cleanText, detectLang, int, InputError, PENDING_RE, randomId, slug, validateReview, westernDigits } from "./validate.js";

const MB = 1024 * 1024;
const PHOTO_LIMIT = 5 * MB;
const BODY_LIMIT = 6 * MB;
const PER_VISITOR_PER_DAY = 3;
const MAX_WAITING = 100;
const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

// Both Turnstile secrets exist (the form can work at all).
export function turnstileReady(env) {
  return !!(String(env.TURNSTILE_SITE_KEY || "").trim() && String(env.TURNSTILE_SECRET_KEY || "").trim());
}

// What the public page needs to know about the form.
export function reviewFormState(env, settings, initialised = true) {
  const on = !!(initialised && settings && settings.features && settings.features.reviewForm !== false);
  const enabled = on && turnstileReady(env);
  return { enabled, siteKey: enabled ? String(env.TURNSTILE_SITE_KEY).trim() : null };
}

// ---------- Flags for the owner (phone numbers or links in a review) ----------
export function reviewFlags(...texts) {
  const flags = [];
  // NFKC turns look-alike characters (full-width digits, math digits, ｗｗｗ．) into plain ones first.
  const all = westernDigits(texts.filter(Boolean).join(" \n ").normalize("NFKC"));
  // 7+ digits, allowing spaces, dashes, dots, brackets or "+" between them.
  if (/(?:\+?\d[\s\-().\u00A0]*){7,}/.test(all)) flags.push("phone");
  if (
    /(?:https?:\/\/|www\.)/i.test(all) ||
    /\b[a-z0-9-]{2,}\.(?:com|net|org|jo|io|me|co|info|biz|xyz|app|link|ly|gl|to|site|online|shop|store)\b/i.test(all) ||
    /[^\s@]+@[^\s@]+\.[^\s@]+/.test(all) ||
    /(?:^|\s)@[a-z0-9_.]{3,}/i.test(all) ||
    /wa\.me|t\.me|bit\.ly/i.test(all)
  ) flags.push("link");
  return flags;
}

// ---------- JPEG cleaning: removes hidden data (EXIF/GPS, comments, extra pictures) ----------
// Keeps only the picture itself: drops every APP0–APP15 and COM segment (wherever it sits)
// and anything after the end-of-image marker. At most 200 segments (real photos have 10–30).
export function stripJpeg(bytes) {
  const bad = () => new InputError("That photo seems to be broken. Please try another one.");
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new InputError("That photo couldn't be read. Please use a JPG photo.");
  const out = new Uint8Array(bytes.length); out[0] = 0xff; out[1] = 0xd8;
  let o = 2, i = 2;
  for (let segments = 0; ; segments++) {
    if (segments > 200) throw bad();                          // real photos have ~10-30
    while (i < bytes.length && bytes[i] === 0xff) i++;
    if (i >= bytes.length || bytes[i - 1] !== 0xff) throw bad();
    const marker = bytes[i++];
    if (marker === 0xd9) { out[o++] = 0xff; out[o++] = 0xd9; return out.slice(0, o); } // drop anything after the end
    if (i + 2 > bytes.length) throw bad();
    const len = (bytes[i] << 8) | bytes[i + 1];
    if (len < 2 || i + len > bytes.length) throw bad();
    const hidden = (marker >= 0xe0 && marker <= 0xef) || marker === 0xfe;   // APP0-APP15, comments
    if (!hidden) { out[o++] = 0xff; out[o++] = marker; out.set(bytes.subarray(i, i + len), o); o += len; }
    i += len;
    if (marker === 0xda) {                                    // copy scan data up to the next real marker
      let j = i;
      for (;;) { j = bytes.indexOf(0xff, j); if (j < 0 || j + 1 >= bytes.length) throw bad();
        const n = bytes[j + 1]; if (n === 0 || (n >= 0xd0 && n <= 0xd7)) { j += 2; continue; } break; }
      out.set(bytes.subarray(i, j), o); o += j - i; i = j;
    }
  }
}

// One visitor = one IPv4 address, or one IPv6 /64 network (a single home or phone owns a whole /64).
export function visitorNetwork(ip) {
  ip = String(ip || "").trim().toLowerCase();
  if (!ip.includes(":")) return ip || "unknown";
  const [a, b = ""] = ip.split("::");
  const head = a ? a.split(":") : [];
  const tail = b ? b.split(":") : [];
  const groups = [...head, ...Array(Math.max(0, 8 - head.length - tail.length)).fill("0"), ...tail];
  return groups.slice(0, 4).map((g) => g.padStart(4, "0")).join(":") + "::/64";
}

async function hmacHex(secret, message) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message)));
  return [...sig].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function verifyTurnstile(env, token, ip, host) {
  const body = new FormData();
  body.append("secret", String(env.TURNSTILE_SECRET_KEY).trim());
  body.append("response", token);
  if (ip) body.append("remoteip", ip);
  body.append("idempotency_key", crypto.randomUUID());
  let res;
  try {
    res = await fetch(SITEVERIFY_URL, { method: "POST", body, signal: AbortSignal.timeout(8000) });
  } catch (err) {
    console.error("Turnstile siteverify unreachable", String(err && err.message));
    throw new HttpError(503, "We couldn't check the form right now. Please try again in a minute.");
  }
  let data = null;
  try { data = await res.json(); } catch { /* ignore */ }
  // Cloudflare's public test keys (1x…AA, 2x…AA, 3x…AA) don't report the real hostname.
  const testKey = /^[123]x0+AA$/.test(String(env.TURNSTILE_SECRET_KEY).trim());
  const wrongPlace = !testKey && data && (data.hostname !== host || (data.action && data.action !== "review"));
  if (!data || data.success !== true || wrongPlace) {
    console.error("Turnstile rejected", JSON.stringify((data && data["error-codes"]) || res.status));
    throw new HttpError(403, "The security check didn't pass. Please try again.");
  }
}

function formString(form, name) {
  const v = form.get(name);
  return typeof v === "string" ? v : "";
}

// POST /api/reviews  (multipart form from the public page)
export async function handleReviewPost(request, env) {
  const closed = () => new HttpError(503, "Reviews can't be sent right now.");
  if (!env.DB || !turnstileReady(env)) throw closed();
  const db = await requireDb(env);
  if (!(await isInitialised(db))) throw closed();
  const settings = mergeSettings(await getSaved(db));
  if (!reviewFormState(env, settings).enabled) throw closed();

  const type = request.headers.get("Content-Type") || "";
  if (!/^multipart\/form-data/i.test(type)) throw new HttpError(400, "The form wasn't sent correctly. Please try again.");
  const declared = request.headers.get("Content-Length");
  if (!declared) throw new HttpError(411, "The form didn't say how big it is. Please try again.");
  if (!/^\d+$/.test(declared) || Number(declared) > BODY_LIMIT) throw new HttpError(413, "The photo is too big. Photos can be at most 5 MB.");
  let form;
  try {
    form = await request.formData();
  } catch {
    throw new HttpError(400, "The form wasn't sent correctly. Please try again.");
  }

  // 1. Check the fields.
  const stars = int(formString(form, "stars"), "Stars", 1, 5);
  const text = cleanText(formString(form, "text"), "Your review", 1000, true);
  if (text.length < 2) throw new InputError("Please write a few words about your visit.");
  const name = cleanText(formString(form, "name"), "Your name", 40);
  let gameId = formString(form, "gameId").trim() || null;
  if (gameId) {
    gameId = slug(gameId, "The game");
    if (!(await itemExists(db, "games", gameId))) gameId = null;
  }
  const photo = form.get("photo");
  const hasPhoto = !!(photo && typeof photo === "object" && typeof photo.arrayBuffer === "function" && photo.size > 0);
  if (hasPhoto && photo.size > PHOTO_LIMIT) throw new HttpError(413, "The photo is too big. Photos can be at most 5 MB.");
  if (hasPhoto) {
    // Only the first 3 bytes are read here: is it a JPG at all? (The whole photo is read after the checks.)
    const head = new Uint8Array(await photo.slice(0, 3).arrayBuffer());
    if (!(head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff)) throw new HttpError(415, "Photos must be JPG pictures.");
  }
  const token = formString(form, "cf-turnstile-response").trim();
  if (!token || token.length > 2048) throw new HttpError(403, "Please complete the security check and try again.");

  // 2. Human check (Cloudflare Turnstile), before any heavy work.
  const ip = request.headers.get("CF-Connecting-IP") || "";
  await verifyTurnstile(env, token, ip, new URL(request.url).hostname);

  // 3. Limits: at most 3 per visitor per day (Amman date) and 100 waiting in total.
  //    The visitor is a one-way code of their network + date: the IP itself is never stored.
  const today = ammanDate();
  const cutoff = ammanDate(new Date(Date.now() - 2 * 86400000));
  const visitor = await hmacHex(String(env.TURNSTILE_SECRET_KEY).trim(), `${visitorNetwork(ip)}|${today}`);
  const [, counted] = await db.batch([
    db.prepare("DELETE FROM review_limits WHERE day < ?1").bind(cutoff),
    // Counting and checking in one step, so many reviews sent at the same moment can't slip through.
    db
      .prepare("INSERT INTO review_limits (visitor, day, count) VALUES (?1, ?2, 1) ON CONFLICT(visitor, day) DO UPDATE SET count = count + 1 RETURNING count")
      .bind(visitor, today),
  ]);
  const used = (counted.results && counted.results[0] && counted.results[0].count) || 1;
  if (used > PER_VISITOR_PER_DAY) throw new HttpError(429, "Thanks! You've already sent a few reviews today. Please try again tomorrow.", { tooMany: true });

  // 4. Clean the photo (only now, after the checks) and keep it in the waiting area (never public).
  let photoKey = null;
  if (hasPhoto) {
    const photoBytes = stripJpeg(new Uint8Array(await photo.arrayBuffer()));
    if (!env.MEDIA) throw new HttpError(503, "Photos can't be sent right now. Please try without a photo.");
    photoKey = `pending/${crypto.randomUUID()}.jpg`;
    await env.MEDIA.put(photoKey, photoBytes, { httpMetadata: { contentType: "image/jpeg" } });
  }

  // 5. Save the submission, but only while fewer than 100 are waiting (checked in the same step).
  const id = `s-${randomId(12)}`;
  const flags = reviewFlags(text, name);
  const data = { name, stars, text, gameId, photo: photoKey, lang: detectLang(text) };
  let saved;
  try {
    saved = await db
      .prepare("INSERT INTO submissions (id, created_at, flags, data) SELECT ?1, ?2, ?3, ?4 WHERE (SELECT COUNT(*) FROM submissions) < ?5")
      .bind(id, new Date().toISOString(), JSON.stringify(flags), JSON.stringify(data), MAX_WAITING)
      .run();
  } catch (err) {
    if (photoKey) await env.MEDIA.delete(photoKey).catch(() => {});
    throw err;
  }
  if (!saved.meta || !saved.meta.changes) {
    if (photoKey) await env.MEDIA.delete(photoKey).catch(() => {});
    throw new HttpError(429, "We have lots of reviews waiting right now. Please try again in a few days.", { tooMany: true });
  }
  return {};
}

// POST /api/admin/submissions/<id>/publish  { edits? }
export async function publishSubmission(env, db, id, edits) {
  const sub = await getSubmission(db, id);
  if (!sub) throw new HttpError(404, "That review isn't waiting any more. Please reload the page.");
  const e = edits && typeof edits === "object" && !Array.isArray(edits) ? edits : {};
  const d = sub.data || {};
  const pendingKey = typeof d.photo === "string" && PENDING_RE.test(d.photo) ? d.photo : null;

  // Which photo will the published review use?
  let photo = null;
  let copyFrom = null;
  if (e.removePhoto === true) photo = null;
  else if (e.photo !== undefined && e.photo !== null && e.photo !== "") photo = e.photo; // replaced by the owner (checked below)
  else if (pendingKey) {
    photo = `media/${pendingKey.slice("pending/".length)}`;
    copyFrom = pendingKey;
  }

  const has = (k) => Object.prototype.hasOwnProperty.call(e, k);
  const item = validateReview(
    {
      name: has("name") ? e.name : d.name,
      text: has("text") ? e.text : d.text,
      stars: has("stars") ? e.stars : d.stars,
      gameId: has("gameId") ? e.gameId : d.gameId,
      lang: has("lang") ? e.lang : d.lang,
      photo,
      source: "site",
      visible: true,
      date: ammanDate(new Date(sub.createdAt || Date.now())),
    },
    {},
  );
  item.id = `r-${randomId(10)}`;

  // Move the photo from the waiting area to the public media folder.
  if (copyFrom) {
    if (!env.MEDIA) throw new HttpError(503, "Photo storage isn't connected yet.");
    const obj = await env.MEDIA.get(copyFrom);
    if (obj) {
      const buf = await obj.arrayBuffer();
      await env.MEDIA.put(item.photo, buf, {
        httpMetadata: { contentType: "image/jpeg", cacheControl: "public, max-age=31536000, immutable" },
      });
    } else {
      item.photo = null; // the waiting photo is gone; publish without it
    }
  }
  // Add the review and remove it from the waiting list in one step.
  try {
    await db.batch([
      db
        .prepare("INSERT INTO reviews (id, position, visible, data, updated_at) SELECT ?1, COALESCE(MAX(position), -1) + 1, 1, ?2, ?3 FROM reviews")
        .bind(item.id, JSON.stringify(item), new Date().toISOString()),
      db.prepare("DELETE FROM submissions WHERE id = ?1").bind(id),
    ]);
  } catch (err) {
    if (copyFrom && item.photo) await env.MEDIA.delete(item.photo).catch(() => {});
    throw err;
  }
  if (pendingKey && env.MEDIA) await env.MEDIA.delete(pendingKey).catch((err) => console.error("pending delete failed", String(err)));
  return getItem(db, "reviews", item.id);
}

// DELETE /api/admin/submissions/<id>
export async function deleteSubmission(env, db, id) {
  const sub = await getSubmission(db, id);
  if (!sub) throw new HttpError(404, "That review isn't waiting any more. Please reload the page.");
  await db.prepare("DELETE FROM submissions WHERE id = ?1").bind(id).run();
  const key = sub.data && typeof sub.data.photo === "string" && PENDING_RE.test(sub.data.photo) ? sub.data.photo : null;
  if (key && env.MEDIA) await env.MEDIA.delete(key).catch((err) => console.error("pending delete failed", String(err)));
}
