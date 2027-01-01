// Checks and cleans everything the admin page (or a visitor) sends before it is saved.
// Only known fields are kept ("allow-list"); everything else is dropped.
// Problems are reported with InputError and a friendly sentence the owner can understand.

export class InputError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
    this.expose = true;
    this.extra = null;
  }
}

// ---------- Patterns shared with the rest of the site (CONTRACTS §2–§4) ----------
export const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const UPLOADED_RE =
  /^media\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp|mp4)$/;
export const STATIC_RE = /^(images|videos)\/[a-z0-9][a-z0-9._/-]{0,150}\.(jpg|png|webp|svg|mp4)$/;
export const PENDING_RE =
  /^pending\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.jpg$/;
const ROOT_ICON_RE = /^(favicon\.svg|favicon-32\.png|favicon\.ico|apple-touch-icon\.png)$/;
const REVIEW_ID_RE = /^r-[a-z0-9-]{8,58}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^(\d{2}):(\d{2})$/;
const TEXT_KEY_RE = /^[a-z0-9.\-]{1,60}$/;
const SECTION_LINK_RE = /^#[a-z][a-z0-9-]{0,40}$/;

export const CATEGORIES = ["vr", "laser-tag", "interactive", "arcade"];
export const GAME_BADGES = ["new", "popular", "closed", "soon"];
export const PACKAGE_BADGES = ["popular", "new"];
export const TRUST_ICONS = ["shield", "parking", "star", "cake", "vr", "bolt"];
export const REVIEW_SOURCES = ["google", "site", "instagram"];
const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const IMAGE_EXT = ["jpg", "png", "webp", "svg"];

// ---------- Basic building blocks ----------
function isObj(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function needObj(v, label) {
  if (v === undefined || v === null) return {};
  if (!isObj(v)) throw new InputError(`${label} isn't in the right format.`);
  return v;
}

// Arabic-Indic and Persian digits → 0-9 (used for phone numbers).
export function westernDigits(s) {
  return String(s).replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (d) => {
    const c = d.charCodeAt(0);
    return String(c >= 0x06f0 ? c - 0x06f0 : c - 0x0660);
  });
}

// One piece of text: trimmed, invisible control characters removed, length checked.
export function cleanText(v, label, max, multiline = false) {
  if (v === undefined || v === null) return "";
  if (typeof v === "number" && Number.isFinite(v)) v = String(v);
  if (typeof v !== "string") throw new InputError(`${label} must be text.`);
  let s = v.replace(/\r\n?/g, "\n");
  // Control characters and bidi "override" characters can scramble how text looks.
  s = s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, "");
  s = s.replace(/\t/g, " ");
  if (multiline) {
    s = s.split("\n").map((line) => line.replace(/\s+$/u, "")).join("\n");
    s = s.replace(/\n{3,}/g, "\n\n");
  } else {
    s = s.replace(/\s*\n\s*/g, " ");
  }
  s = s.trim();
  if (s.length > max) throw new InputError(`${label} is too long (${s.length} characters, max ${max}).`);
  return s;
}

// Text in English and Arabic: { en, ar }.
export function l10n(v, label, max, opts = {}) {
  if (v === undefined || v === null) v = {};
  if (typeof v === "string") v = { en: v, ar: "" };
  if (!isObj(v)) throw new InputError(`${label} needs English and Arabic text.`);
  const en = cleanText(v.en, `${label} (English)`, max, opts.multiline);
  const ar = cleanText(v.ar, `${label} (Arabic)`, max, opts.multiline);
  if (opts.required && !en && !ar) throw new InputError(`Please fill in ${label}.`);
  return { en, ar };
}

function bool(v, label, fallback) {
  if (v === undefined || v === null) return fallback;
  if (v === true || v === false) return v;
  if (v === "true" || v === 1) return true;
  if (v === "false" || v === 0) return false;
  throw new InputError(`${label} must be on or off.`);
}

function oneOf(v, label, list, fallback) {
  if ((v === undefined || v === null || v === "") && fallback !== undefined) return fallback;
  if (typeof v === "string" && list.includes(v.trim())) return v.trim();
  throw new InputError(`${label} must be one of: ${list.join(", ")}.`);
}

function list(v, label, max) {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) throw new InputError(`${label} must be a list.`);
  if (v.length > max) throw new InputError(`${label} can have at most ${max} entries.`);
  return v;
}

function subset(v, label, allowed) {
  const out = [];
  for (const x of list(v, label, allowed.length * 2)) {
    const s = oneOf(x, label, allowed);
    if (!out.includes(s)) out.push(s);
  }
  return out;
}

export function int(v, label, min, max, fallback) {
  if ((v === undefined || v === null || v === "") && fallback !== undefined) return fallback;
  const n = typeof v === "string" ? Number(v.trim()) : v;
  if (typeof n !== "number" || !Number.isInteger(n) || n < min || n > max) {
    throw new InputError(`${label} must be a whole number from ${min} to ${max}.`);
  }
  return n;
}

// A price: a number from 0 to 1000 with up to 2 decimals, or null ("Ask us").
export function price(v, label) {
  if (v === undefined || v === null || v === "") return null;
  const n = typeof v === "string" ? Number(westernDigits(v).trim()) : v;
  if (typeof n !== "number" || !Number.isFinite(n) || n < 0 || n > 1000) {
    throw new InputError(`${label} must be a number from 0 to 1000.`);
  }
  const cents = Math.round(n * 100);
  if (Math.abs(cents - n * 100) > 1e-6) throw new InputError(`${label} can have at most 2 decimals.`);
  return cents / 100;
}

export function slugify(text) {
  return String(text || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
}

export function slug(v, label) {
  const s = typeof v === "string" ? v.trim().toLowerCase() : "";
  if (!s || s.length > 60 || !SLUG_RE.test(s)) {
    throw new InputError(`${label} may only use small letters a-z, numbers and dashes (max 60).`);
  }
  return s;
}

// An https:// web address (or "" when allowEmpty).
export function httpsUrl(v, label, allowEmpty = true) {
  const s = typeof v === "string" ? v.trim() : v == null ? "" : null;
  if (s === null) throw new InputError(`${label} must be a web address.`);
  if (!s) {
    if (allowEmpty) return "";
    throw new InputError(`Please fill in ${label}.`);
  }
  if (s.length > 2000) throw new InputError(`${label} is too long.`);
  let u;
  try {
    u = new URL(s);
  } catch {
    throw new InputError(`${label} must be a full web address starting with https://`);
  }
  if (u.protocol !== "https:" || !u.hostname || u.username || u.password) {
    throw new InputError(`${label} must be a full web address starting with https://`);
  }
  return u.href;
}

// A media path (CONTRACTS §3). kind: "image" | "video" | "any".
export function mediaRef(v, label, { kind = "any", nullable = false, allowRoot = false } = {}) {
  if (v === undefined || v === null || v === "") {
    if (nullable) return null;
    throw new InputError(`Please choose ${label}.`);
  }
  if (typeof v !== "string") throw new InputError(`${label} isn't a valid file.`);
  let s = v.trim();
  if (s.startsWith("/") && !s.startsWith("//")) s = s.slice(1);
  const okShape =
    (UPLOADED_RE.test(s) || STATIC_RE.test(s) || (allowRoot && ROOT_ICON_RE.test(s))) &&
    !s.includes("..") && !s.includes("//") && !s.includes("/.");
  if (!okShape) throw new InputError(`${label} isn't a valid file path.`);
  const ext = s.slice(s.lastIndexOf(".") + 1);
  const isVideo = ext === "mp4";
  if (kind === "image" && isVideo) throw new InputError(`${label} must be a photo, not a video.`);
  if (kind === "video" && !isVideo) throw new InputError(`${label} must be an MP4 video.`);
  if (kind === "image" && !IMAGE_EXT.includes(ext) && !(allowRoot && ROOT_ICON_RE.test(s))) {
    throw new InputError(`${label} must be a photo.`);
  }
  return s;
}

function dimension(v, label) {
  if (v === undefined || v === null || v === "") return null;
  return int(v, label, 1, 20000);
}

// One photo or video in a gallery.
export function mediaItem(v, label) {
  if (!isObj(v)) throw new InputError(`${label} isn't in the right format.`);
  const type = oneOf(v.type, `${label} type`, ["image", "video"]);
  return {
    type,
    src: mediaRef(v.src, `${label} file`, { kind: type }),
    thumb: mediaRef(v.thumb, `${label} small version`, { kind: "image", nullable: true }),
    poster: mediaRef(v.poster, `${label} cover picture`, { kind: "image", nullable: true }),
    w: dimension(v.w, `${label} width`),
    h: dimension(v.h, `${label} height`),
    alt: v.alt === undefined || v.alt === null ? null : l10n(v.alt, `${label} description`, 200),
  };
}

function mediaList(v, label) {
  return list(v, label, 40).map((m, i) => mediaItem(m, `${label} ${i + 1}`));
}

// "HH:MM" → minutes. maxHour lets closing times run past midnight (e.g. "26:00" = 2 AM).
function time(v, label, maxMinutes) {
  const m = typeof v === "string" ? TIME_RE.exec(v.trim()) : null;
  const mins = m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
  if (!m || Number(m[2]) > 59 || mins > maxMinutes) {
    throw new InputError(`${label} must be a time like 14:00.`);
  }
  return { text: `${m[1]}:${m[2]}`, mins };
}

function dateOnly(v, label, nullable = false) {
  if ((v === undefined || v === null || v === "") && nullable) return null;
  const s = typeof v === "string" ? v.trim() : "";
  if (!DATE_RE.test(s)) throw new InputError(`${label} must be a date like 2027-03-20.`);
  const d = new Date(`${s}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) {
    throw new InputError(`${label} isn't a real date.`);
  }
  return s;
}

// Makes ids unique inside one list (adds -2, -3 … when needed).
function uniqueId(base, used, fallback) {
  let id = base || fallback;
  if (!id) id = `${fallback || "item"}-${randomId(6)}`;
  let n = 2;
  const root = id.slice(0, 55);
  while (used.has(id)) id = `${root}-${n++}`;
  used.add(id);
  return id;
}

export function randomId(length = 10) {
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let s = "";
  for (const b of bytes) s += alphabet[b % alphabet.length];
  return s;
}

// ---------- Phone numbers ----------
// WhatsApp number as digits only, with Jordan's 962 instead of the leading 0.
export function whatsappNumber(v, label = "WhatsApp number") {
  let s = westernDigits(typeof v === "string" ? v : v == null ? "" : String(v)).replace(/[\s\-().]/g, "");
  if (!s) throw new InputError(`Please fill in the ${label}.`);
  if (s.startsWith("+")) s = s.slice(1);
  else if (s.startsWith("00")) s = s.slice(2);
  else if (/^07\d{8}$/.test(s)) s = `962${s.slice(1)}`;
  else if (/^7\d{8}$/.test(s)) s = `962${s}`;
  if (!/^\d{8,15}$/.test(s)) throw new InputError(`The ${label} doesn't look right. Example: 079 907 0409`);
  return s;
}

function phoneNumber(v, label) {
  return `+${whatsappNumber(v, label)}`;
}

function instagramHandle(v) {
  let s = typeof v === "string" ? v.trim() : "";
  const m = /^https?:\/\/(?:www\.)?instagram\.com\/([^/?#]+)/i.exec(s);
  if (m) s = m[1];
  s = s.replace(/^@/, "");
  if (!s) return "";
  if (!/^[A-Za-z0-9._]{1,30}$/.test(s)) throw new InputError("The Instagram name may only use letters, numbers, dots and underscores.");
  return s;
}

function tiktokHandle(v) {
  let s = typeof v === "string" ? v.trim() : "";
  const m = /^https?:\/\/(?:www\.|m\.)?tiktok\.com\/@?([^/?#]+)/i.exec(s);
  if (m) s = m[1];
  s = s.replace(/^@/, "");
  if (!s) return "";
  if (!/^[A-Za-z0-9._]{1,30}$/.test(s)) throw new InputError("The TikTok name may only use letters, numbers, dots and underscores.");
  return s;
}

// The whole link to a Facebook page: https://www.facebook.com/… (or m., web., fb.com). Empty = no Facebook button.
function facebookLink(v) {
  const s = typeof v === "string" ? v.trim() : "";
  if (!s) return "";
  let u;
  try { u = new URL(s); } catch (e) { u = null; }
  if (!u || u.protocol !== "https:" || !/^(www\.|m\.|web\.)?(facebook\.com|fb\.com)$/i.test(u.hostname) || u.pathname.length < 2 ||
      s.length > 300 || /[\s<>"'\\]/.test(s) || u.username || u.password) {
    throw new InputError("The Facebook link must be the address of your Facebook page, starting with https://www.facebook.com/");
  }
  return u.toString();
}

// ---------- Prices ----------
function priceOption(v, label) {
  const p = needObj(v, label);
  const amount = price(p.amount, `${label} price`);
  let max = price(p.max, `${label} highest price`);
  if (amount === null) max = null;
  if (max !== null && max < amount) throw new InputError(`${label}: the highest price must be more than the lowest.`);
  return { label: l10n(p.label, `${label} name`, 60), amount, max };
}

// ---------- Games (CONTRACTS §2.1) ----------
export function validateGame(input, { id } = {}) {
  const g = needObj(input, "The game");
  const out = {
    id: id !== undefined ? slug(id, "The game's web name") : g.id ? slug(g.id, "The game's web name") : null,
    visible: bool(g.visible, "Show this game", true),
    category: oneOf(g.category, "Category", CATEGORIES),
    name: l10n(g.name, "the game name", 80, { required: true }),
    short: l10n(g.short, "Short line", 140),
    description: l10n(g.description, "Description", 1200, { multiline: true }),
    prices: list(g.prices, "Prices", 10).map((p, i) => priceOption(p, `Price ${i + 1}`)),
    priceNote: l10n(g.priceNote, "Price note", 80),
    badges: subset(g.badges, "Badges", GAME_BADGES),
    heroImage: mediaRef(g.heroImage, "the scroll hero photo", { kind: "image", nullable: true }),
    media: mediaList(g.media, "Photo"),
    draft: bool(g.draft, "Draft", false),
  };
  return out;
}

// ---------- Birthday packages (CONTRACTS §2.2) ----------
export function validatePackage(input, { id } = {}) {
  const p = needObj(input, "The package");
  return {
    id: id !== undefined ? slug(id, "The package's web name") : p.id ? slug(p.id, "The package's web name") : null,
    visible: bool(p.visible, "Show this package", true),
    name: l10n(p.name, "the package name", 80, { required: true }),
    price: price(p.price, "Price per person"),
    includes: list(p.includes, "What's included", 10).map((x, i) => l10n(x, `Included item ${i + 1}`, 120)),
    description: l10n(p.description, "Description", 1200, { multiline: true }),
    badges: subset(p.badges, "Badges", PACKAGE_BADGES),
    media: mediaList(p.media, "Photo"),
    draft: bool(p.draft, "Draft", false),
  };
}

// ---------- Published reviews (CONTRACTS §2.3) ----------
export function detectLang(text) {
  return /[\u0600-\u06FF]/.test(text || "") ? "ar" : "en";
}

export function validateReview(input, { id, today } = {}) {
  const r = needObj(input, "The review");
  let rid = id !== undefined ? id : r.id;
  if (rid !== undefined && rid !== null && rid !== "") {
    rid = typeof rid === "string" ? rid.trim().toLowerCase() : "";
    if (!REVIEW_ID_RE.test(rid)) throw new InputError("The review id isn't valid.");
  } else {
    rid = null;
  }
  const text = cleanText(r.text, "The review text", 1000, true);
  if (!text) throw new InputError("Please write the review text.");
  const gameId = r.gameId === undefined || r.gameId === null || r.gameId === "" ? null : slug(r.gameId, "The game");
  return {
    id: rid,
    visible: bool(r.visible, "Show this review", true),
    name: cleanText(r.name, "The name", 40),
    stars: int(r.stars, "Stars", 1, 5),
    text,
    lang: oneOf(r.lang, "Language", ["en", "ar"], detectLang(text)),
    gameId,
    photo: mediaRef(r.photo, "the review photo", { kind: "image", nullable: true }),
    source: oneOf(r.source, "Where the review is from", REVIEW_SOURCES, "site"),
    date: r.date === undefined || r.date === null || r.date === "" ? today || new Date().toISOString().slice(0, 10) : dateOnly(r.date, "The review date"),
  };
}

export function validateItem(kind, input, opts) {
  if (kind === "games") return validateGame(input, opts);
  if (kind === "packages") return validatePackage(input, opts);
  if (kind === "reviews") return validateReview(input, opts);
  throw new InputError("Unknown kind of item.", 404);
}

// ---------- Settings (CONTRACTS §4) ----------
// Objects may be partial: missing parts keep their default values (deep merge).
// Lists and single values replace the default completely.

// Validates only the keys that are present in an object.
function partial(v, label, spec) {
  const o = needObj(v, label);
  const out = {};
  for (const key of Object.keys(spec)) {
    if (o[key] !== undefined) out[key] = spec[key](o[key]);
  }
  return out;
}

function validateBrand(v) {
  return partial(v, "Brand", {
    name: (x) => l10n(x, "Brand name", 40, { required: true }),
    fullName: (x) => l10n(x, "Full name", 80, { required: true }),
    tagline: (x) => l10n(x, "Tagline", 140),
    taglineAlternates: (x) => list(x, "Other taglines", 10).map((t, i) => l10n(t, `Other tagline ${i + 1}`, 140)),
    logo: (x) => mediaRef(x, "the logo", { kind: "image" }),
    icon: (x) => mediaRef(x, "the icon", { kind: "image" }),
    favicon: (x) => mediaRef(x, "the browser tab icon", { kind: "image", allowRoot: true }),
    ogImage: (x) => mediaRef(x, "the link preview picture", { kind: "image" }),
  });
}

function validateContact(v) {
  return partial(v, "Contact details", {
    phoneDisplay: (x) => cleanText(westernDigits(x == null ? "" : String(x)), "Phone number (as shown)", 30),
    phone: (x) => phoneNumber(x, "phone number"),
    whatsapp: (x) => whatsappNumber(x, "WhatsApp number"),
    instagram: (x) => instagramHandle(x),
    tiktok: (x) => tiktokHandle(x),
    facebook: (x) => facebookLink(x),
    address: (x) => l10n(x, "Address", 200),
    mapsUrl: (x) => httpsUrl(x, "The Google Maps link"),
    googleReviewsUrl: (x) => httpsUrl(x, "The Google reviews link"),
  });
}

function validateSeo(v) {
  return partial(v, "Search engine text", {
    title: (x) => l10n(x, "Page title", 70),
    description: (x) => l10n(x, "Page description", 160),
  });
}

function validateAnnouncement(v) {
  return partial(v, "Announcement bar", {
    on: (x) => bool(x, "Announcement bar", false),
    text: (x) => l10n(x, "Announcement text", 200),
    link: (x) => {
      const s = typeof x === "string" ? x.trim() : "";
      if (!s) return "";
      if (SECTION_LINK_RE.test(s)) return s;
      return httpsUrl(s, "The announcement link");
    },
  });
}

function validateTexts(v, defaults) {
  const o = needObj(v, "Texts");
  const known = isObj(defaults && defaults.texts) ? defaults.texts : {};
  const keys = Object.keys(o);
  if (keys.length > 1000) throw new InputError("Too many texts.");
  const out = {};
  for (const key of keys) {
    const isKnown = Object.prototype.hasOwnProperty.call(known, key);
    if (!isKnown && !TEXT_KEY_RE.test(key)) throw new InputError(`"${key.slice(0, 60)}" isn't a valid text name.`);
    out[key] = l10n(o[key], `Text "${key}"`, 1000, { multiline: true });
  }
  return out;
}

function validateTrust(v) {
  return list(v, "Trust bar", 12).map((t, i) => {
    const o = needObj(t, `Trust item ${i + 1}`);
    return {
      icon: oneOf(o.icon, `Trust item ${i + 1} icon`, TRUST_ICONS),
      text: l10n(o.text, `Trust item ${i + 1} text`, 80, { required: true }),
    };
  });
}

function validateHero(v) {
  return partial(v, "Scroll hero", {
    games: (x) => {
      const ids = [];
      for (const id of list(x, "Scroll hero games", 40)) {
        const s = slug(id, "A scroll hero game");
        if (!ids.includes(s)) ids.push(s);
      }
      return ids;
    },
    final: (x) =>
      partial(x, "Last level", {
        title: (y) => l10n(y, "Last level title", 80),
        text: (y) => l10n(y, "Last level text", 300, { multiline: true }),
        button: (y) => l10n(y, "Last level button", 40),
        image: (y) => mediaRef(y, "the last level photo", { kind: "image", nullable: true }),
      }),
  });
}

function validateParty(v) {
  return partial(v, "Parties", {
    extras: (x) => {
      const used = new Set();
      return list(x, "Extras", 20).map((e, i) => {
        const o = needObj(e, `Extra ${i + 1}`);
        const name = l10n(o.name, `Extra ${i + 1} name`, 80, { required: true });
        const id = o.id ? slug(o.id, `Extra ${i + 1} id`) : slugify(name.en);
        if (o.id && used.has(id)) throw new InputError(`Two extras use the same id "${id}".`);
        return {
          id: uniqueId(id, used, "extra"),
          name,
          price: price(o.price, `Extra ${i + 1} price`),
          per: oneOf(o.per, `Extra ${i + 1} "per"`, ["party", "kid"], "party"),
        };
      });
    },
    rules: (x) => list(x, "Party rules", 20).map((r, i) => l10n(r, `Rule ${i + 1}`, 300, { multiline: true })),
    poster: (x) => mediaRef(x, "the party poster", { kind: "image", nullable: true }),
    kids: (x) => {
      const o = needObj(x, "Number of kids");
      const min = int(o.min, "Smallest number of kids", 1, 500, 1);
      const max = int(o.max, "Largest number of kids", 1, 500, 60);
      const def = int(o.default, "Starting number of kids", 1, 500, Math.min(10, max));
      if (min > max || def < min || def > max) {
        throw new InputError("Number of kids: smallest ≤ starting number ≤ largest.");
      }
      return { min, max, default: def };
    },
    latestEnd: (x) => time(x, "Latest end time", 24 * 60).text,
    maxHours: (x) => {
      const n = price(x, "Longest party (hours)");
      if (n === null || n < 0.5 || n > 24) throw new InputError("Longest party must be from 0.5 to 24 hours.");
      return n;
    },
  });
}

function validateRanges(v, label) {
  const ranges = list(v, label, 4).map((r, i) => {
    const o = needObj(r, `${label} ${i + 1}`);
    const open = time(o.open, `${label} ${i + 1} opening time`, 23 * 60 + 59);
    const close = time(o.close, `${label} ${i + 1} closing time`, 30 * 60);
    if (close.mins <= open.mins) {
      throw new InputError(`${label} ${i + 1}: closing time must be after opening time (use 24:00 for midnight, 26:00 for 2 AM).`);
    }
    return { open: open.text, close: close.text };
  });
  return ranges;
}

function validateHours(v) {
  return partial(v, "Opening hours", {
    weekly: (x) => {
      const spec = {};
      for (const day of DAYS) spec[day] = (y) => validateRanges(y, `Hours (${day})`);
      return partial(x, "Weekly hours", spec);
    },
    special: (x) =>
      list(x, "Special dates", 100).map((s, i) => {
        const o = needObj(s, `Special date ${i + 1}`);
        const date = dateOnly(o.date, `Special date ${i + 1}`);
        const to = dateOnly(o.to, `Special date ${i + 1} end`, true);
        if (to && to < date) throw new InputError(`Special date ${i + 1}: the end date is before the start date.`);
        if (to && (Date.parse(to) - Date.parse(date)) / 86400000 > 366) {
          throw new InputError(`Special date ${i + 1} can last at most a year.`);
        }
        const closed = bool(o.closed, `Special date ${i + 1} closed`, false);
        return {
          date,
          to,
          closed,
          ranges: closed ? [] : validateRanges(o.ranges, `Special date ${i + 1} hours`),
          label: l10n(o.label, `Special date ${i + 1} name`, 80),
        };
      }),
  });
}

function validateFaq(v) {
  const used = new Set();
  return list(v, "FAQ", 60).map((f, i) => {
    const o = needObj(f, `Question ${i + 1}`);
    const q = l10n(o.q, `Question ${i + 1}`, 200, { required: true });
    const id = o.id ? slug(o.id, `Question ${i + 1} id`) : slugify(q.en);
    return {
      id: uniqueId(id, used, "question"),
      q,
      a: l10n(o.a, `Answer ${i + 1}`, 2000, { multiline: true }),
      draft: bool(o.draft, "Draft", false),
    };
  });
}

function validateSteps(v) {
  const used = new Set();
  return list(v, "How to book", 12).map((s, i) => {
    const o = needObj(s, `Step ${i + 1}`);
    const title = l10n(o.title, `Step ${i + 1} title`, 80, { required: true });
    const id = o.id ? slug(o.id, `Step ${i + 1} id`) : slugify(title.en);
    return {
      id: uniqueId(id, used, "step"),
      title,
      text: l10n(o.text, `Step ${i + 1} text`, 400, { multiline: true }),
    };
  });
}

function validateFeatures(v) {
  return partial(v, "Switches", {
    hidePrices: (x) => bool(x, "Hide all prices", false),
    reviewForm: (x) => bool(x, "Review form", true),
    showReviews: (x) => bool(x, "Show reviews", true),
  });
}

// Screenshots of reviews (from Google, Instagram, WhatsApp…) shown under the review cards.
// Pictures only (no videos), uploaded files or the site's own images/ folder, at most 30.
const MAX_REVIEW_SHOTS = 30;
function validateReviewShots(v) {
  return partial(v, "Review screenshots", {
    title: (x) => l10n(x, "Screenshots heading", 80),
    images: (x) =>
      list(x, "Review screenshots", MAX_REVIEW_SHOTS).map((m, i) => {
        const label = `Screenshot ${i + 1}`;
        if (isObj(m) && m.type === "video") throw new InputError(`${label} must be a picture, not a video.`);
        const item = mediaItem(m, label);
        for (const ref of [item.src, item.thumb]) {
          if (ref && !ref.startsWith("media/") && !ref.startsWith("images/")) throw new InputError(`${label} isn't a valid file path.`);
        }
        const alt = item.alt && (item.alt.en || item.alt.ar) ? item.alt : null;
        return { ...item, poster: null, alt };
      }),
  });
}

// Photos and videos of past birthday parties. The first one is the main photo.
function validatePartyGallery(v) {
  return partial(v, "Birthday photos", {
    media: (x) => mediaList(x, "Birthday photo"),
  });
}

const SETTING_VALIDATORS = {
  brand: validateBrand,
  contact: validateContact,
  seo: validateSeo,
  announcement: validateAnnouncement,
  texts: validateTexts,
  trust: validateTrust,
  hero: validateHero,
  party: validateParty,
  partyGallery: validatePartyGallery,
  hours: validateHours,
  faq: validateFaq,
  steps: validateSteps,
  features: validateFeatures,
  reviewShots: validateReviewShots,
};

export const SETTING_KEYS = Object.keys(SETTING_VALIDATORS);

export function validateSetting(key, value, defaults) {
  const fn = Object.prototype.hasOwnProperty.call(SETTING_VALIDATORS, key) ? SETTING_VALIDATORS[key] : null;
  if (!fn) throw new InputError("There's no setting with that name.", 404);
  if (value === undefined) throw new InputError("Nothing to save.");
  return fn(value, defaults);
}
