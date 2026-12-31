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
  const all = westernDigits(texts.filter(Boolean).join(" \n "));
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

// ---------- JPEG cleaning: removes hidden data (EXIF/GPS, comments) ----------
// Keeps the picture itself. Drops APP1–APP15 and COM segments that sit before the image data.
export function stripJpeg(bytes) {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new InputError("That photo couldn't be read. Please use a JPG photo.");
  const keep = [bytes.subarray(0, 2)];
  let i = 2;
  for (;;) {
    if (i >= bytes.length) throw new InputError("That photo seems to be broken. Please try another one.");
    if (bytes[i] !== 0xff) throw new InputError("That photo seems to be broken. Please try another one.");
    // Skip "fill" bytes (extra 0xFF).
    let j = i;
    while (j < bytes.length && bytes[j] === 0xff) j++;
    if (j >= bytes.length) throw new InputError("That photo seems to be broken. Please try another one.");
    const marker = bytes[j];
    const segStart = j - 1;
    if (marker === 0xd9) { // end of image
      keep.push(bytes.subarray(segStart, j + 1));
      break;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { // markers without a length
      keep.push(bytes.subarray(segStart, j + 1));
      i = j + 1;
      continue;
    }
    if (j + 2 >= bytes.length) throw new InputError("That photo seems to be broken. Please try another one.");
    const length = (bytes[j + 1] << 8) | bytes[j + 2];
    if (length < 2 || j + 1 + length > bytes.length) throw new InputError("That photo seems to be broken. Please try another one.");
    const segEnd = j + 1 + length;
    if (marker === 0xda) { // start of the image data: keep everything from here on
      keep.push(bytes.subarray(segStart));
      break;
    }
    const isAppN = marker >= 0xe1 && marker <= 0xef;
    const isComment = marker === 0xfe;
    if (!isAppN && !isComment) keep.push(bytes.subarray(segStart, segEnd));
    i = segEnd;
  }
  const total = keep.reduce((n, part) => n + part.length, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const part of keep) { out.set(part, o); o += part.length; }
  return out;
}

async function hmacHex(secret, message) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message)));
  return [...sig].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function verifyTurnstile(env, token, ip) {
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
  if (!data || data.success !== true) {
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
  let photoBytes = null;
  if (photo && typeof photo === "object" && typeof photo.arrayBuffer === "function" && photo.size > 0) {
    if (photo.size > PHOTO_LIMIT) throw new HttpError(413, "The photo is too big. Photos can be at most 5 MB.");
    const raw = new Uint8Array(await photo.arrayBuffer());
    if (!(raw[0] === 0xff && raw[1] === 0xd8 && raw[2] === 0xff)) throw new HttpError(415, "Photos must be JPG pictures.");
    photoBytes = stripJpeg(raw);
  }
  const token = formString(form, "cf-turnstile-response").trim();
  if (!token || token.length > 2048) throw new HttpError(403, "Please complete the security check and try again.");

  // 2. Human check (Cloudflare Turnstile).
  const ip = request.headers.get("CF-Connecting-IP") || "";
  await verifyTurnstile(env, token, ip);

  // 3. Limits: at most 3 per visitor per day (Amman date) and 100 waiting in total.
  //    The visitor is a one-way code of IP + date: the IP itself is never stored.
  const today = ammanDate();
  const cutoff = ammanDate(new Date(Date.now() - 2 * 86400000));
  const visitor = await hmacHex(String(env.TURNSTILE_SECRET_KEY).trim(), `${ip || "unknown"}|${today}`);
  const [, waitingRes, limitRes] = await db.batch([
    db.prepare("DELETE FROM review_limits WHERE day < ?1").bind(cutoff),
    db.prepare("SELECT COUNT(*) AS n FROM submissions"),
    db.prepare("SELECT count FROM review_limits WHERE visitor = ?1 AND day = ?2").bind(visitor, today),
  ]);
  const waiting = (waitingRes.results && waitingRes.results[0] && waitingRes.results[0].n) || 0;
  const used = (limitRes.results && limitRes.results[0] && limitRes.results[0].count) || 0;
  if (used >= PER_VISITOR_PER_DAY) throw new HttpError(429, "Thanks! You've already sent a few reviews today. Please try again tomorrow.", { tooMany: true });
  if (waiting >= MAX_WAITING) throw new HttpError(429, "We have lots of reviews waiting right now. Please try again in a few days.", { tooMany: true });

  // 4. Save the photo (waiting area, never public) and the submission.
  let photoKey = null;
  if (photoBytes) {
    photoKey = `pending/${crypto.randomUUID()}.jpg`;
    if (!env.MEDIA) throw new HttpError(503, "Photos can't be sent right now. Please try without a photo.");
    await env.MEDIA.put(photoKey, photoBytes, { httpMetadata: { contentType: "image/jpeg" } });
  }
  const id = `s-${randomId(12)}`;
  const flags = reviewFlags(text, name);
  const data = { name, stars, text, gameId, photo: photoKey, lang: detectLang(text) };
  try {
    await db.batch([
      db.prepare("INSERT INTO submissions (id, created_at, flags, data) VALUES (?1, ?2, ?3, ?4)").bind(id, new Date().toISOString(), JSON.stringify(flags), JSON.stringify(data)),
      db
        .prepare("INSERT INTO review_limits (visitor, day, count) VALUES (?1, ?2, 1) ON CONFLICT(visitor, day) DO UPDATE SET count = count + 1")
        .bind(visitor, today),
    ]);
  } catch (err) {
    if (photoKey) await env.MEDIA.delete(photoKey).catch(() => {});
    throw err;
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
