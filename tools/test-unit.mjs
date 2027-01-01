#!/usr/bin/env node
// Quick checks of the Worker code without a server: node tools/test-unit.mjs
// Covers the sign-in check, input checking (including every starting setting and item in data/*.js),
// photo cleaning, file type detection, review flags, and how the page is filled in.
import { webcrypto } from "node:crypto";
import { checkAdmin, teamOrigin } from "../worker/auth.js";
import { validateSetting, validateItem, whatsappNumber, mediaRef, SETTING_KEYS, InputError } from "../worker/validate.js";
import { bundled, deepMerge, mergeSettings } from "../worker/db.js";
import { sniff, collectMediaRefs } from "../worker/media.js";
import { stripJpeg, reviewFlags, visitorNetwork } from "../worker/reviews.js";
import { safeJson, pageMeta, renderPage, routeFor, defaultSiteData } from "../worker/html.js";

let passed = 0;
let failed = 0;
function ok(cond, name, extra) {
  if (cond) passed++;
  else {
    failed++;
    console.log(`FAIL ${name}${extra !== undefined ? ` → ${typeof extra === "string" ? extra : JSON.stringify(extra)}` : ""}`);
  }
}
function throws(fn, name) {
  try { fn(); ok(false, name, "did not throw"); } catch (e) { ok(e instanceof InputError, name, e.message); }
}

// ---------- 1. Starting content passes the same checks the admin page will use ----------
const b = bundled();
const defaults = b.defaults;
ok(Object.keys(defaults).length > 0, "data/config.js sets FRESHEYE_DEFAULTS");
for (const key of Object.keys(defaults)) {
  if (!SETTING_KEYS.includes(key)) { ok(false, `defaults key "${key}" is known to the validator`); continue; }
  try {
    const v = validateSetting(key, defaults[key], defaults);
    const same = JSON.stringify(v) === JSON.stringify(defaults[key]);
    if (!same) console.log(`note: settings.${key} is changed slightly by validation (e.g. trimming/normalising)`);
    ok(true, key);
  } catch (e) {
    ok(false, `defaults.${key} validates`, e.message);
  }
}
for (const key of SETTING_KEYS) if (!(key in defaults)) console.log(`note: defaults has no "${key}"`);
for (const kind of ["games", "packages", "reviews"]) {
  for (const item of b[kind]) {
    try {
      const v = validateItem(kind, item, {});
      const same = JSON.stringify(v) === JSON.stringify(item);
      if (!same) {
        const diff = Object.keys(v).filter((k) => JSON.stringify(v[k]) !== JSON.stringify(item[k]));
        console.log(`note: ${kind}/${item.id} fields normalised by validation: ${diff.join(", ")}`);
      }
      ok(true, `${kind}/${item.id}`);
    } catch (e) {
      ok(false, `${kind}/${item.id} validates`, e.message);
    }
  }
}
console.log(`starting content: ${b.games.length} games, ${b.packages.length} packages, ${b.reviews.length} reviews`);

// ---------- 2. Validation details ----------
ok(whatsappNumber("079 907 0409") === "962799070409", "WhatsApp 07… → 9627…");
ok(whatsappNumber("+962 79 907 0409") === "962799070409", "WhatsApp +962");
ok(whatsappNumber("٠٧٩٩٠٧٠٤٠٩") === "962799070409", "WhatsApp Arabic-Indic digits");
throws(() => whatsappNumber("12"), "WhatsApp too short");
ok(mediaRef("images/games/vr-01.jpg", "x") === "images/games/vr-01.jpg", "static ref ok");
ok(mediaRef("media/123e4567-e89b-42d3-a456-426614174000.mp4", "x") === "media/123e4567-e89b-42d3-a456-426614174000.mp4", "uploaded ref ok");
throws(() => mediaRef("images/../worker/index.js", "x"), "ref with ..");
throws(() => mediaRef("images//x.jpg", "x"), "ref with //");
throws(() => mediaRef("https://evil.example/x.jpg", "x"), "ref absolute URL");
throws(() => mediaRef("javascript:alert(1)", "x"), "ref javascript:");
throws(() => mediaRef("pending/123e4567-e89b-42d3-a456-426614174000.jpg", "x"), "pending ref not allowed in content");
throws(() => mediaRef("media/123e4567-e89b-42d3-a456-426614174000.mp4", "x", { kind: "image" }), "video where photo expected");
throws(() => validateSetting("announcement", { link: "javascript:alert(1)" }), "announcement link javascript:");
throws(() => validateSetting("contact", { mapsUrl: "http://maps.example" }), "maps link must be https");
{
  const pg = validateSetting("partyGallery", { media: [
    { type: "video", src: "media/123e4567-e89b-42d3-a456-426614174000.mp4", poster: "media/123e4567-e89b-42d3-a456-426614174001.jpg", thumb: null, w: 1280, h: 720, alt: null },
    { type: "image", src: "images/party/party-02.jpg", thumb: "images/party/party-02-sm.jpg", w: 1600, h: 900, alt: { en: "Cake time", ar: "" } },
  ], junk: 1 });
  ok(pg.media.length === 2 && pg.media[0].type === "video" && pg.media[1].alt.en === "Cake time" && !("junk" in pg), "birthday photos: photos and videos", pg);
  ok(validateSetting("partyGallery", { media: [] }).media.length === 0, "birthday photos can be empty");
  throws(() => validateSetting("partyGallery", { media: [{ type: "image", src: "https://evil.example/x.jpg" }] }), "birthday photo from another site");
  throws(() => validateSetting("partyGallery", { media: [{ type: "image", src: "../secret.jpg" }] }), "birthday photo path with ..");
  throws(() => validateSetting("partyGallery", { media: new Array(41).fill({ type: "image", src: "images/party/party-01.jpg" }) }), "41 birthday photos refused");
  ok(defaults.hero.final.image === null && defaults.partyGallery.media[0].src === "images/party/party-01.jpg", "the last hero level uses the main birthday photo by default");
}
{
  const c = validateSetting("contact", { tiktok: "https://www.tiktok.com/@fresheye_jo?lang=en", facebook: " https://www.facebook.com/fresheye.jo " });
  ok(c.tiktok === "fresheye_jo" && c.facebook === "https://www.facebook.com/fresheye.jo", "TikTok link → name, Facebook link kept", c);
  ok(validateSetting("contact", { tiktok: "@fresheye_jo", facebook: "" }).facebook === "" && validateSetting("contact", { tiktok: "@fresheye_jo" }).tiktok === "fresheye_jo", "TikTok @name, empty Facebook");
  ok(validateSetting("contact", { facebook: "https://m.facebook.com/profile.php?id=123" }).facebook === "https://m.facebook.com/profile.php?id=123", "Facebook profile.php link ok");
  throws(() => validateSetting("contact", { tiktok: "bad name!" }), "TikTok name with a space");
  throws(() => validateSetting("contact", { facebook: "http://www.facebook.com/x" }), "Facebook link must be https");
  throws(() => validateSetting("contact", { facebook: "https://evil.example/facebook.com/x" }), "Facebook link must be facebook.com");
  throws(() => validateSetting("contact", { facebook: "https://www.facebook.com/" }), "Facebook link needs a page");
  throws(() => validateSetting("contact", { facebook: "javascript:alert(1)" }), "Facebook javascript: link");
  throws(() => validateSetting("contact", { facebook: 'https://www.facebook.com/x"onmouseover=alert(1)' }), "Facebook link with a quote");
}
throws(() => validateSetting("texts", { "Bad Key!": { en: "x" } }, defaults), "bad text key");
ok(validateSetting("texts", { "new.key": { en: "x", ar: "" } }, defaults)["new.key"].en === "x", "new text key ok");
throws(() => validateSetting("nope", {}), "unknown setting");
throws(() => validateSetting("hours", { weekly: { sun: [{ open: "14:00", close: "13:00" }] } }), "close before open");
ok(validateSetting("hours", { weekly: { fri: [{ open: "16:00", close: "26:00" }] } }).weekly.fri[0].close === "26:00", "close after midnight ok");
const g = validateItem("games", { name: { en: " Test  " }, category: "vr", prices: [{ amount: "4.5" }], extra: "dropped", position: 3 }, {});
ok(g.name.en === "Test" && g.prices[0].amount === 4.5 && !("extra" in g) && !("position" in g), "game allow-list + trim + price", g);
throws(() => validateItem("games", { name: { en: "x" }, category: "vr", prices: [{ amount: 1.234 }] }, {}), "price 3 decimals");
throws(() => validateItem("games", { name: { en: "x" }, category: "space" }, {}), "bad category");
throws(() => validateItem("reviews", { text: "hi", stars: 6 }, {}), "stars 6");
ok(validateItem("reviews", { text: "رائع", stars: 5 }, { today: "2026-12-31" }).lang === "ar", "review language detected");

// ---------- 3. Settings merge: objects merge, lists and values replace ----------
const merged = deepMerge({ a: { b: 1, c: [1, 2] }, d: 1 }, { a: { c: [3] }, d: null });
ok(JSON.stringify(merged) === JSON.stringify({ a: { b: 1, c: [3] }, d: null }), "deepMerge", merged);
const polluted = deepMerge({}, JSON.parse('{"__proto__": {"x": 1}}'));
ok(({}).x === undefined && polluted.x === undefined, "deepMerge ignores __proto__");
ok(mergeSettings({ features: { hidePrices: true } }).features.reviewForm === defaults.features.reviewForm, "mergeSettings keeps other defaults");

// ---------- 3b. Review screenshots: a new setting with a safe default (the live database needs nothing) ----------
const SHOT_A = "media/123e4567-e89b-42d3-a456-426614174000.png";
const SHOT_B = "media/123e4567-e89b-42d3-a456-426614174001.jpg";
const DEF_SHOTS = defaults.reviewShots.images.length;
ok(Array.isArray(defaults.reviewShots.images) && defaults.reviewShots.images.every((m) => m.type === "image"), "reviewShots default is a list of pictures", defaults.reviewShots);
ok(validateSetting("reviewShots", defaults.reviewShots, defaults).images.length === DEF_SHOTS, "the default screenshots pass the checks");
ok(JSON.stringify(mergeSettings({}).reviewShots) === JSON.stringify(defaults.reviewShots), "reviewShots appears with no saved row");
const oldSaved = { features: { hidePrices: true }, texts: { "reviews.title": { en: "Reviews", ar: "" } } };
const oldMerged = mergeSettings(oldSaved);
ok(oldMerged.reviewShots.images.length === DEF_SHOTS && oldMerged.texts["reviews.shotAlt"].en === defaults.texts["reviews.shotAlt"].en &&
  oldMerged.texts["reviews.title"].en === "Reviews", "existing saved settings + new defaults merge (new text keys appear)");
ok(mergeSettings({ reviewShots: { title: { en: "Hi", ar: "" } } }).reviewShots.images.length === DEF_SHOTS, "saved title only keeps the default list");
ok(mergeSettings({ reviewShots: { images: [{ type: "image", src: SHOT_A }] } }).reviewShots.images.length === 1, "saved list replaces the default list");
ok(defaults.texts["reviews.shotAlt"].ar && defaults.texts["reviews.shotAlt"].en.includes("{n}") && defaults.texts["reviews.shotAlt"].ar.includes("{n}"), "new text keys in English and Arabic");
ok(defaultSiteData("https://fresheyejo.com").settings.reviewShots.images.length === DEF_SHOTS, "page data (defaults) has reviewShots");
const shot = { type: "image", src: SHOT_A, thumb: SHOT_B, poster: "images/party/party-01.jpg", w: 1170, h: 2532, alt: { en: " Google review ", ar: "" }, extra: "dropped" };
const vShots = validateSetting("reviewShots", { images: [shot], junk: 1 }, defaults);
ok(vShots.images.length === 1 && vShots.images[0].src === SHOT_A && vShots.images[0].thumb === SHOT_B && vShots.images[0].poster === null &&
  vShots.images[0].alt.en === "Google review" && !("extra" in vShots.images[0]) && !("junk" in vShots) && !("title" in vShots), "reviewShots allow-list + trim", vShots);
ok(validateSetting("reviewShots", { images: [{ ...shot, alt: { en: " ", ar: "" } }] }).images[0].alt === null, "empty description → null");
ok(validateSetting("reviewShots", { images: [{ type: "image", src: "images/games/flash-game-01.jpg" }] }).images[0].thumb === null, "static images/ picture ok");
ok(validateSetting("reviewShots", { title: { en: "From our guests", ar: "" } }).title.en === "From our guests", "optional title");
ok(validateSetting("reviewShots", { images: new Array(30).fill(shot) }).images.length === 30, "30 screenshots ok");
throws(() => validateSetting("reviewShots", { images: new Array(31).fill(shot) }), "31 screenshots refused");
throws(() => validateSetting("reviewShots", { images: [{ ...shot, type: "video", poster: SHOT_B }] }), "screenshot can't be a video");
throws(() => validateSetting("reviewShots", { images: [{ ...shot, src: "media/123e4567-e89b-42d3-a456-426614174000.mp4" }] }), "screenshot file can't be an MP4");
throws(() => validateSetting("reviewShots", { images: [{ ...shot, src: "pending/123e4567-e89b-42d3-a456-426614174000.jpg" }] }), "screenshot can't be a waiting (pending) photo");
throws(() => validateSetting("reviewShots", { images: [{ ...shot, src: "videos/x.jpg" }] }), "screenshot from videos/ refused");
throws(() => validateSetting("reviewShots", { images: [{ ...shot, src: "https://evil.example/x.png" }] }), "screenshot from another website refused");
throws(() => validateSetting("reviewShots", { images: [{ ...shot, src: "images/../worker/index.js" }] }), "screenshot path with .. refused");
throws(() => validateSetting("reviewShots", { images: [{ ...shot, thumb: "favicon.svg" }] }), "screenshot small copy must be media/ or images/");
throws(() => validateSetting("reviewShots", { images: [{ ...shot, alt: { en: "a".repeat(201), ar: "" } }] }), "description over 200 refused");
throws(() => validateSetting("reviewShots", { images: "nope" }), "images must be a list");
throws(() => validateSetting("reviewShots", { images: ["media/x.png"] }), "a screenshot must be a picture item");
throws(() => validateSetting("reviewShots", { title: { en: "a".repeat(81), ar: "" } }), "title over 80 refused");
const shotRefs = collectMediaRefs({ images: [shot] });
ok(shotRefs.has(SHOT_A) && shotRefs.has(SHOT_B) && shotRefs.size === 2, "clean-up finds both files of a screenshot", [...shotRefs]);

// ---------- 4. File types and photo cleaning ----------
const enc = (s) => [...Buffer.from(s, "latin1")];
ok(sniff(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])) === "jpg", "sniff jpg");
ok(sniff(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) === "png", "sniff png");
ok(sniff(new Uint8Array(enc("RIFF\0\0\0\0WEBPVP8 "))) === "webp", "sniff webp");
ok(sniff(new Uint8Array(enc("\0\0\0\x18ftypisom\0\0\0\0"))) === "mp4", "sniff mp4");
ok(sniff(new Uint8Array(enc("\0\0\0\x18ftypheic\0\0\0\0"))) === null, "HEIC is not mp4");
ok(sniff(new Uint8Array(enc("hello, I am text"))) === null, "text is nothing");

function seg(marker, payload) {
  const len = payload.length + 2;
  return [0xff, marker, len >> 8, len & 255, ...payload];
}
const jpeg = new Uint8Array([
  0xff, 0xd8,
  ...seg(0xe0, enc("JFIF\0\x01\x01\0\0\x01\0\x01\0\0")),
  ...seg(0xe1, enc("Exif\0\0GPS-SECRET-31.96,35.90")),
  ...seg(0xed, enc("Photoshop 3.0\0IPTC-SECRET")),
  ...seg(0xfe, enc("COMMENT-SECRET")),
  ...seg(0xdb, new Array(65).fill(1)),
  ...seg(0xda, [1, 1, 0, 0, 63, 0]),
  0x12, 0x34, 0xff, 0x00, 0x56,
  0xff, 0xd9,
]);
const clean = stripJpeg(jpeg);
const cleanText = Buffer.from(clean).toString("latin1");
ok(!cleanText.includes("SECRET"), "EXIF/IPTC/comments removed");
ok(!cleanText.includes("JFIF") && clean[0] === 0xff && clean[1] === 0xd8, "all APP segments dropped, start kept");
ok(Buffer.from(clean).includes(Buffer.from([0x12, 0x34, 0xff, 0x00, 0x56])), "picture data kept");
// Hidden data after the end-of-image marker, or a second APP1 between scans, must go too.
const tricky = new Uint8Array([...jpeg, ...enc("AFTER-END-SECRET")]);
ok(!Buffer.from(stripJpeg(tricky)).toString("latin1").includes("SECRET"), "data after the end removed");
const twoScans = new Uint8Array([
  0xff, 0xd8, ...seg(0xdb, new Array(65).fill(1)), ...seg(0xda, [1, 1, 0, 0, 63, 0]), 0x11, 0x22,
  ...seg(0xe1, enc("Exif\0\0MID-SECRET")), ...seg(0xda, [1, 1, 0, 0, 63, 0]), 0x33, 0xff, 0xd9,
]);
ok(!Buffer.from(stripJpeg(twoScans)).toString("latin1").includes("SECRET"), "APP data between scans removed");
ok(clean[clean.length - 2] === 0xff && clean[clean.length - 1] === 0xd9, "end of image kept");
throws(() => stripJpeg(new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff])), "broken jpeg");

ok(visitorNetwork("203.0.113.7") === "203.0.113.7", "IPv4 visitor is the address");
ok(visitorNetwork("2001:db8:abcd:12:1:2:3:4") === visitorNetwork("2001:0db8:abcd:0012:ffff::1"), "IPv6 visitor is the /64 network");
ok(visitorNetwork("2001:db8::1") === "2001:0db8:0000:0000::/64", "IPv6 :: expanded");
ok(visitorNetwork("2001:db8:abcd:12::1") !== visitorNetwork("2001:db8:abcd:13::1"), "different /64 networks differ");

// ---------- 5. Review flags ----------
ok(reviewFlags("Call me 079 907 0409").includes("phone"), "phone flag");
ok(reviewFlags("اتصل ٠٧٩٩٠٧٠٤٠٩").includes("phone"), "Arabic-Indic phone flag");
ok(reviewFlags("see www.example.com").includes("link"), "link flag");
ok(reviewFlags("follow @someone_here").includes("link"), "handle flag");
ok(reviewFlags("Great place, 5 stars!").length === 0, "no flags");

// ---------- 6. Page helpers ----------
const sj = safeJson({ x: "</script><script>alert(1)</script>&\u2028\u2029" });
ok(!sj.includes("<") && !sj.includes(">") && !sj.includes("&") && !sj.includes("\u2028") && !sj.includes("\u2029"), "safeJson escapes");
ok(JSON.parse(sj).x.startsWith("</script>"), "safeJson round-trips");
ok(routeFor("/g/vr-simulator").id === "vr-simulator" && routeFor("/party/package-1/").kind === "party" && routeFor("/x") === null, "routes");
ok(routeFor("/games").kind === "games" && routeFor("/games/").kind === "games" && routeFor("/games/x") === null, "the All games page route");
const view = defaultSiteData("https://fresheyejo.com");
view.games = [{ id: "evil", name: { en: '"><script>alert(1)</script>' }, short: { en: "x" }, media: [{ type: "image", src: "images/games/evil-01.jpg", w: 1600, h: 900 }] }];
const meta = pageMeta(view, { kind: "game", id: "evil" }, "https://fresheyejo.com");
ok(meta.image === "https://fresheyejo.com/images/games/evil-01.jpg" && meta.url === "https://fresheyejo.com/g/evil", "game meta", meta);
const gmeta = pageMeta(view, { kind: "games" }, "https://fresheyejo.com");
ok(gmeta.url === "https://fresheyejo.com/games" && /^All games · /.test(gmeta.title), "All games page meta", gmeta);

const template = `<!doctype html><html><head>
  <meta charset="utf-8">
  <!-- FE:META:START -->
  <title>x</title>
  <!-- FE:META:END -->
  <script>/* lang */</script>
</head><body>
  <!-- FE:DATA:START -->
  <script src="data/config.js"></script>
  <!-- FE:DATA:END -->
  <script src="js/app.js"></script>
</body></html>`;
const env = { ASSETS: { fetch: async () => new Response(template, { status: 200 }) } };
const res = await renderPage(new Request("https://fresheyejo.com/g/vr-simulator"), env, { kind: "game", id: "vr-simulator" });
const html = await res.text();
const csp = res.headers.get("Content-Security-Policy");
const nonce = /'nonce-([^']+)'/.exec(csp)[1];
ok(res.status === 200 && /<head>\s*<base href="\/">/.test(html), "base inserted after <head>");
ok((html.match(/<script\b/g) || []).length === (html.match(new RegExp(`<script nonce="${nonce.replace(/[+/=]/g, "\\$&")}"`, "g")) || []).length, "every script has the nonce");
ok(html.includes('src="data/config.js"'), "DATA block left as is without D1");
ok(html.includes("<title>VR Simulator · Fresheye</title>") && html.includes('rel="canonical" href="https://fresheyejo.com/g/vr-simulator"'), "game title + canonical");
ok(!csp.includes("challenges.cloudflare.com") && csp.includes("frame-src 'none'") && csp.includes("upgrade-insecure-requests"), "CSP without Turnstile", csp);
ok(res.headers.get("Cache-Control") === "no-cache", "page no-cache");
const gRes = await renderPage(new Request("https://fresheyejo.com/games"), env, { kind: "games" });
const gHtml = await gRes.text();
ok(gRes.status === 200 && gHtml.includes('<html data-fe-page="games">') && !gHtml.includes('rel="preload" as="image"') && gHtml.includes('rel="canonical" href="https://fresheyejo.com/games"'), "All games page: marked, no hero preload, canonical");
const missing = await renderPage(new Request("https://fresheyejo.com/"), { ASSETS: { fetch: async () => new Response("nf", { status: 404 }) } }, { kind: "home" });
ok(missing.status === 503, "missing index.html → 503");

// ---------- 7. Sign-in check (Cloudflare Access token) ----------
const subtle = webcrypto.subtle;
const pair = await subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
const otherPair = await subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
const pub = await subtle.exportKey("jwk", pair.publicKey);
const JWKS = JSON.stringify({ keys: [{ kty: "RSA", kid: "k1", n: pub.n, e: pub.e, alg: "RS256" }] });
const ISS = "https://fresheye-test.cloudflareaccess.com";
const b64u = (x) => Buffer.from(typeof x === "string" ? x : new Uint8Array(x)).toString("base64url");
async function token(over = {}, { key = pair.privateKey, header = {} } = {}) {
  const now = Math.floor(Date.now() / 1000);
  const h = { alg: "RS256", kid: "k1", ...header };
  const p = { aud: ["test-aud"], iss: ISS, email: "Admin@Example.com", exp: now + 3600, nbf: now - 10, iat: now, ...over };
  const data = `${b64u(JSON.stringify(h))}.${b64u(JSON.stringify(p))}`;
  const sig = await subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(data));
  return `${data}.${b64u(sig)}`;
}
const goodEnv = { ACCESS_TEAM_DOMAIN: "fresheye-test", ACCESS_AUD: "test-aud", ADMIN_EMAILS: "someone@x.com, admin@example.com", ACCESS_TEST_JWKS: JWKS };
const req = (t, { url = "http://127.0.0.1:8787/api/admin/me", cookie = false } = {}) =>
  new Request(url, { headers: t ? (cookie ? { Cookie: `a=b; CF_Authorization=${t}` } : { "Cf-Access-Jwt-Assertion": t }) : {} });

let fetchCalls = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = async () => { fetchCalls++; return new Response("no", { status: 500 }); };

ok((await checkAdmin(req(await token()), goodEnv)).ok === true, "valid token accepted");
ok((await checkAdmin(req(await token(), { cookie: true }), goodEnv)).ok === true, "valid token in cookie accepted");
ok((await checkAdmin(req(null), goodEnv)).reason === "signin", "no token denied");
ok((await checkAdmin(req(await token({ email: "other@example.com" })), goodEnv)).reason === "email", "wrong email denied");
ok((await checkAdmin(req(await token({ exp: Math.floor(Date.now() / 1000) - 120 })), goodEnv)).ok === false, "expired denied");
ok((await checkAdmin(req(await token({ exp: Math.floor(Date.now() / 1000) - 30 })), goodEnv)).ok === true, "just expired within leeway ok");
ok((await checkAdmin(req(await token({ nbf: Math.floor(Date.now() / 1000) + 600 })), goodEnv)).ok === false, "not yet valid denied");
ok((await checkAdmin(req(await token({ aud: ["other"] })), goodEnv)).ok === false, "wrong aud denied");
ok((await checkAdmin(req(await token({ aud: "test-aud" })), goodEnv)).ok === true, "aud as string ok");
ok((await checkAdmin(req(await token({ iss: "https://evil.cloudflareaccess.com" })), goodEnv)).ok === false, "wrong iss denied");
ok((await checkAdmin(req(await token({}, { key: otherPair.privateKey })), goodEnv)).ok === false, "bad signature denied");
ok((await checkAdmin(req(await token({}, { header: { alg: "HS256" } })), goodEnv)).ok === false, "HS256 denied");
const t0 = await token();
const [h0, p0] = t0.split(".");
ok((await checkAdmin(req(`${b64u(JSON.stringify({ alg: "none", kid: "k1" }))}.${p0}.`), goodEnv)).ok === false, "alg none denied");
const tampered = `${h0}.${b64u(JSON.stringify({ ...JSON.parse(Buffer.from(p0, "base64url")), email: "admin@example.com", exp: 9999999999 }))}.${t0.split(".")[2]}`;
ok((await checkAdmin(req(tampered), goodEnv)).ok === false, "tampered payload denied");
ok((await checkAdmin(req("garbage"), goodEnv)).ok === false, "garbage denied");
ok((await checkAdmin(req("a.b.c"), goodEnv)).ok === false, "a.b.c denied");
for (const missingKey of ["ACCESS_TEAM_DOMAIN", "ACCESS_AUD", "ADMIN_EMAILS"]) {
  const e = { ...goodEnv, [missingKey]: "" };
  ok((await checkAdmin(req(await token()), e)).reason === "off", `missing ${missingKey} → off`);
}
ok((await checkAdmin(req(await token()), {})).reason === "off", "no secrets → off");
// The test keys must NOT work on the real website address.
fetchCalls = 0;
ok((await checkAdmin(req(await token(), { url: "https://fresheyejo.com/api/admin/me" }), goodEnv)).ok === false, "test keys ignored on real domain");
ok(fetchCalls === 1, "real domain asks Cloudflare for keys", fetchCalls);
await checkAdmin(req(await token(), { url: "https://fresheyejo.com/api/admin/me" }), goodEnv);
ok(fetchCalls === 1, "unknown key refetch at most once a minute", fetchCalls);
globalThis.fetch = realFetch;
ok(teamOrigin("fresheye") === "https://fresheye.cloudflareaccess.com", "team name");
ok(teamOrigin("fresheye.cloudflareaccess.com") === "https://fresheye.cloudflareaccess.com", "team host");
ok(teamOrigin("https://fresheye.cloudflareaccess.com/") === "https://fresheye.cloudflareaccess.com", "team URL");
ok(teamOrigin("http://fresheye.cloudflareaccess.com") === null && teamOrigin("") === null, "bad team values");

// ---------- 8. The whole Worker with NO secrets: admin is refused for everyone ----------
const worker = (await import("../worker/index.js")).default;
const offEnv = { ASSETS: { fetch: async () => new Response("admin file", { status: 200 }) } };
const offPage = await worker.fetch(new Request("http://127.0.0.1:8787/admin/", { headers: { "Cf-Access-Jwt-Assertion": await token() } }), offEnv, {});
const offPageText = await offPage.text();
ok(offPage.status === 503 && /switched on yet/.test(offPageText) && !offPageText.includes("admin file"), "admin page off → 503 plain page", offPage.status);
ok(offPage.headers.get("X-Frame-Options") === "DENY" && offPage.headers.get("Cross-Origin-Opener-Policy") === "same-origin", "security headers on the off page");
const offApi = await worker.fetch(new Request("http://127.0.0.1:8787/api/admin/state"), offEnv, {});
const offJson = await offApi.json();
ok(offApi.status === 503 && offJson.ok === false && offJson.adminOff === true, "admin API off → 503 JSON", offJson);
const noOrigin = await worker.fetch(new Request("http://127.0.0.1:8787/api/reviews", { method: "POST", body: "x" }), offEnv, {});
ok(noOrigin.status === 403, "POST without Origin → 403", noOrigin.status);
const noDb = await worker.fetch(new Request("http://127.0.0.1:8787/api/site"), offEnv, {});
const noDbJson = await noDb.json();
ok(noDb.status === 200 && noDbJson.source === "defaults" && noDbJson.reviewForm.enabled === false, "/api/site without D1 → defaults", noDbJson.source);
const brokenDb = { ...offEnv, DB: { prepare() { throw new Error("D1 is down"); } } };
const quiet = console.error;
console.error = () => {};
const broken = await worker.fetch(new Request("http://127.0.0.1:8787/api/admin/state", { headers: { "Cf-Access-Jwt-Assertion": await token({ email: "admin@example.com" }) } }), { ...brokenDb, ...goodEnv }, {});
console.error = quiet;
const brokenText = await broken.text();
ok(broken.status === 500 && !brokenText.includes("D1 is down") && !brokenText.includes("at "), "unexpected errors are friendly (no details)", brokenText);

console.log(`\nUnit checks: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
