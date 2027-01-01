#!/usr/bin/env node
// End-to-end test of the Worker against the LOCAL test server (never the real website).
// Easiest: bash tools/test-local.sh   (starts a fresh local server, runs this, stops it)
// Or, with `npx wrangler dev --local --ip 127.0.0.1 --port 8787` already running:
//   node tools/test-api.mjs
// It needs a FRESH local database (test-local.sh uses a new temporary one every time).
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const BASE = process.env.BASE || "http://127.0.0.1:8787";
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(BASE)) {
  console.error("This test only runs against the local test server (http://127.0.0.1:…).");
  process.exit(2);
}
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const tokenTool = join(root, "tools", "make-test-token.mjs");
const makeToken = (...args) => execFileSync(process.execPath, [tokenTool, ...args], { encoding: "utf8" }).trim();

let passed = 0;
let failed = 0;
const warnings = [];
function check(cond, name, extra) {
  if (cond) {
    passed++;
    if (process.env.VERBOSE) console.log(`ok   ${name}`);
  } else {
    failed++;
    console.log(`FAIL ${name}${extra !== undefined ? ` → ${typeof extra === "string" ? extra.slice(0, 400) : JSON.stringify(extra).slice(0, 400)}` : ""}`);
  }
}

const ADMIN = makeToken();
const WRONG_EMAIL = makeToken("--email", "intruder@example.com");
const EXPIRED = makeToken("--expired");
const WRONG_AUD = makeToken("--aud", "some-other-app");
const BAD_SIG = (() => {
  const [h, p, s] = ADMIN.split(".");
  const flipped = (s[5] === "A" ? "B" : "A");
  return `${h}.${p}.${s.slice(0, 5)}${flipped}${s.slice(6)}`;
})();
const FORGED = (() => {
  // Same signature, payload changed to another email: must fail.
  const [h, p, s] = makeToken("--email", "intruder@example.com").split(".");
  const payload = JSON.parse(Buffer.from(p, "base64url").toString());
  payload.email = "admin@example.com";
  return `${h}.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.${s}`;
})();

async function req(method, path, { token, body, json, origin = BASE, headers = {}, cookie } = {}) {
  const h = { ...headers };
  if (token) {
    if (cookie) h.Cookie = `CF_Authorization=${token}`;
    else h["Cf-Access-Jwt-Assertion"] = token;
  }
  if (origin && method !== "GET" && method !== "HEAD") h.Origin = origin;
  let payload = body;
  if (json !== undefined) {
    payload = JSON.stringify(json);
    h["Content-Type"] = "application/json";
  }
  const res = await fetch(BASE + path, { method, headers: h, body: payload, redirect: "manual" });
  const type = res.headers.get("Content-Type") || "";
  let data = null;
  let text = null;
  let bytes = null;
  if (type.includes("json")) {
    text = await res.text();
    try { data = JSON.parse(text); } catch { data = null; }
  } else if (type.startsWith("text/") || type.includes("xml")) {
    text = await res.text();
  } else {
    bytes = new Uint8Array(await res.arrayBuffer());
  }
  return { status: res.status, headers: res.headers, data, text, bytes };
}
const admin = (method, path, opts = {}) => req(method, path, { token: ADMIN, ...opts });

const SEC_HEADERS = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-frame-options": "DENY",
  "strict-transport-security": "max-age=31536000",
  "permissions-policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  "cross-origin-opener-policy": "same-origin",
};
function checkSecurityHeaders(res, where) {
  for (const [name, value] of Object.entries(SEC_HEADERS)) {
    check(res.headers.get(name) === value, `${where}: ${name}`, res.headers.get(name));
  }
}

// ---------- Test files ----------
const latin = (s) => [...Buffer.from(s, "latin1")];
function seg(marker, payload) {
  const len = payload.length + 2;
  return [0xff, marker, len >> 8, len & 255, ...payload];
}
function makeJpeg(secret = "GPS-SECRET") {
  return new Uint8Array([
    0xff, 0xd8,
    ...seg(0xe0, latin("JFIF\0\x01\x01\0\0\x01\0\x01\0\0")),
    ...seg(0xe1, latin(`Exif\0\0${secret}`)),
    ...seg(0xfe, latin(`COMMENT-${secret}`)),
    ...seg(0xdb, new Array(65).fill(1)),
    ...seg(0xda, [1, 1, 0, 0, 63, 0]),
    ...new Array(200).fill(0x22),
    0xff, 0xd9,
  ]);
}
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...latin("\0\0\0\x0dIHDR"), ...new Array(100).fill(7)]);
const MP4 = new Uint8Array([...latin("\0\0\0\x18ftypisom\0\0\x02\0isomiso2"), ...latin("\0\0\x08\x08mdat"), ...new Array(2048).fill(9)]);
const FAKE_JPG = new Uint8Array(latin("This is just text pretending to be a photo.jpg"));
const upload = (kind, bytes) => admin("POST", `/api/admin/upload?kind=${kind}`, { body: bytes, headers: { "Content-Type": "application/octet-stream" } });

async function main() {
  // ---------- Server is up ----------
  let first;
  try {
    first = await req("GET", "/robots.txt");
  } catch {
    console.error(`No local server at ${BASE}. Start it with: bash tools/test-local.sh`);
    process.exit(2);
  }
  check(first.status === 200 && /Disallow: \/admin\n/.test(first.text) && /Disallow: \/api\/admin/.test(first.text), "robots.txt", first.text);
  checkSecurityHeaders(first, "robots.txt");

  // ---------- Private files are never published (.assetsignore) ----------
  for (const path of [
    "/.dev.vars", "/wrangler.jsonc", "/worker/index.js", "/worker/auth.js", "/tools/make-test-token.mjs",
    "/tools/.keys/test-access-private.pem", "/CONTRACTS.md", "/BRIEF.md", "/PROGRESS.md", "/README.md",
    "/.git/config", "/.git/HEAD", "/.gitignore", "/.assetsignore", "/.npmrc", "/project/secrets/cloudflare.env",
    "/myImages/IMG_0168.jpg", "/.claude/settings.local.json", "/.wrangler/", "/_headers",
  ]) {
    const r = await fetch(BASE + path, { redirect: "manual" });
    await r.arrayBuffer();
    check(r.status === 404, `private file not served: ${path}`, r.status);
  }

  // ---------- Sign-in: both directions ----------
  const me = await admin("GET", "/api/admin/me");
  check(me.status === 200 && me.data.email === "admin@example.com", "admin token accepted", me.data);
  const meCookie = await req("GET", "/api/admin/me", { token: ADMIN, cookie: true });
  check(meCookie.status === 200, "admin token accepted from the CF_Authorization cookie", meCookie.status);
  for (const [name, token] of [["no token", null], ["wrong email", WRONG_EMAIL], ["expired", EXPIRED], ["wrong aud", WRONG_AUD], ["bad signature", BAD_SIG], ["forged payload", FORGED], ["garbage", "abc.def.ghi"]]) {
    const r = await req("GET", "/api/admin/state", { token });
    check(r.status === 401 && r.data && r.data.ok === false && r.data.signIn === true, `admin API denies: ${name}`, { status: r.status, data: r.data });
  }
  const adminNoToken = await req("GET", "/admin/");
  check(adminNoToken.status === 401 && !/admin\.js/.test(adminNoToken.text || ""), "/admin/ with no token refused", adminNoToken.status);
  checkSecurityHeaders(adminNoToken, "/admin/ refused");
  const adminWrong = await req("GET", "/admin/", { token: WRONG_EMAIL });
  check(adminWrong.status === 403, "/admin/ with wrong email refused", adminWrong.status);
  const adminFileNoToken = await req("GET", "/admin/admin.js");
  check(adminFileNoToken.status === 401, "/admin/admin.js with no token refused", adminFileNoToken.status);
  const adminRedirect = await admin("GET", "/admin");
  check(adminRedirect.status === 301 && adminRedirect.headers.get("Location") === "/admin/", "/admin → 301 /admin/", adminRedirect.status);
  const adminPage = await admin("GET", "/admin/");
  if (adminPage.status === 200) {
    check(/script-src 'self';/.test(adminPage.headers.get("Content-Security-Policy") || "") && adminPage.headers.get("Cache-Control") === "no-store, no-transform", "admin page CSP + no-store", Object.fromEntries(adminPage.headers));
  } else {
    warnings.push(`/admin/ returned ${adminPage.status} (admin/index.html not written yet?)`);
  }
  const crossSite = await admin("GET", "/api/admin/state", { headers: { "Sec-Fetch-Site": "cross-site" } });
  check(crossSite.status === 403, "admin API refuses cross-site reads", crossSite.status);

  // ---------- Same-origin rule for changes ----------
  const noOrigin = await admin("POST", "/api/admin/import", { json: { overwrite: false }, origin: null });
  check(noOrigin.status === 403, "POST without Origin → 403", noOrigin.status);
  const evilOrigin = await admin("POST", "/api/admin/import", { json: { overwrite: false }, origin: "https://evil.example" });
  check(evilOrigin.status === 403, "POST from another site → 403", evilOrigin.status);
  const sfs = await admin("POST", "/api/admin/import", { json: { overwrite: false }, headers: { "Sec-Fetch-Site": "same-site" } });
  check(sfs.status === 403, "POST with Sec-Fetch-Site same-site → 403", sfs.status);

  // ---------- Before the first import ----------
  const st0 = await admin("GET", "/api/admin/state");
  check(st0.status === 200 && st0.data.initialised === false, "fresh database is not initialised (run with a FRESH local state)", st0.data && st0.data.initialised);
  if (st0.data && st0.data.initialised) {
    console.log("The local database already has content. Run bash tools/test-local.sh (fresh database each time).");
    process.exit(1);
  }
  const site0 = await req("GET", "/api/site");
  check(site0.status === 200 && site0.data.source === "defaults" && site0.data.reviewForm.enabled === false, "/api/site uses defaults before import", site0.data && site0.data.source);
  const earlyEdit = await admin("PUT", "/api/admin/settings/features", { json: { value: { hidePrices: true } } });
  check(earlyEdit.status === 409 && earlyEdit.data.needsImport === true, "edits before import → 409 needsImport", earlyEdit.data);
  const page0 = await req("GET", "/");
  const hasIndex = page0.status === 200;
  if (hasIndex) {
    check(page0.text.includes('src="data/config.js"') && !page0.text.includes("window.FRESHEYE_DATA"), "page before import keeps the DATA block");
  } else {
    check(page0.status === 503, "no index.html → friendly 503", page0.status);
    warnings.push("index.html doesn't exist yet: page checks were skipped (re-run when Agent D's files are in).");
  }
  checkSecurityHeaders(page0, "page");

  // ---------- Import ----------
  const imp = await admin("POST", "/api/admin/import", { json: { overwrite: false } });
  check(imp.status === 200 && imp.data.counts.games > 0, "import copies data/*.js", imp.data);
  const imp2 = await admin("POST", "/api/admin/import", { json: { overwrite: false } });
  check(imp2.status === 409, "second import without overwrite → 409", imp2.status);
  const imp3 = await admin("POST", "/api/admin/import", { json: { overwrite: true } });
  check(imp3.status === 200, "import with overwrite", imp3.status);

  const st = await admin("GET", "/api/admin/state");
  check(st.status === 200 && st.data.initialised === true && st.data.reviewFormReady === true, "state after import", { i: st.data.initialised, r: st.data.reviewFormReady });
  for (const key of ["defaults", "saved", "settings", "games", "packages", "reviews", "submissions"]) {
    check(st.data[key] !== undefined, `state has ${key}`);
  }
  const games = st.data.games;
  const site1 = await req("GET", "/api/site");
  check(site1.data.source === "d1" && site1.headers.get("Access-Control-Allow-Origin") === "*" && site1.headers.get("Cache-Control") === "public, max-age=60", "/api/site from D1 with CORS + cache", { s: site1.data.source });
  check(site1.data.v === 1 && site1.data.origin === BASE && Array.isArray(site1.data.games) && typeof site1.data.games[0].position === "number", "/api/site shape");

  // ---------- Edit a game ----------
  const g0 = { ...games[0] };
  g0.name = { ...g0.name, en: `${g0.name.en} EDITED` };
  const put = await admin("PUT", `/api/admin/games/${g0.id}`, { json: { item: g0 } });
  check(put.status === 200 && put.data.item.name.en.endsWith("EDITED"), "edit game", put.data);
  const site2 = await req("GET", "/api/site");
  check(site2.data.games.find((g) => g.id === g0.id).name.en.endsWith("EDITED"), "GET /api/site shows the edited game");
  const badPut = await admin("PUT", `/api/admin/games/${g0.id}`, { json: { item: { ...g0, category: "space" } } });
  check(badPut.status === 400 && /Category/.test(badPut.data.error), "invalid game → 400 friendly error", badPut.data);
  const idChange = await admin("PUT", `/api/admin/games/${g0.id}`, { json: { item: { ...g0, id: "new-id" } } });
  check(idChange.status === 400, "id can't change", idChange.status);
  const missingGame = await admin("PUT", "/api/admin/games/does-not-exist", { json: { item: g0 } });
  check(missingGame.status === 400 || missingGame.status === 404, "update unknown game refused", missingGame.status);

  // Hide a game: not on the public site, still in admin state.
  const hidden = await admin("PUT", `/api/admin/games/${games[1].id}`, { json: { item: { ...games[1], visible: false } } });
  check(hidden.status === 200 && hidden.data.item.visible === false, "hide game");
  const site3 = await req("GET", "/api/site");
  check(!site3.data.games.some((g) => g.id === games[1].id), "hidden game not public");

  // ---------- Create ----------
  const created = await admin("POST", "/api/admin/games", { json: { item: { name: { en: "Test Game", ar: "" }, category: "arcade", prices: [] } } });
  check(created.status === 200 && created.data.item.id === "test-game", "create game (id from name)", created.data);
  const created2 = await admin("POST", "/api/admin/games", { json: { item: { name: { en: "Test Game", ar: "" }, category: "arcade" } } });
  check(created2.status === 200 && created2.data.item.id === "test-game-2", "second game with same name gets -2", created2.data && created2.data.item);
  const dup = await admin("POST", "/api/admin/games", { json: { item: { id: "test-game", name: { en: "X" }, category: "arcade" } } });
  check(dup.status === 409, "create with existing id → 409", dup.status);

  // ---------- Reorder ----------
  const st2 = await admin("GET", "/api/admin/state");
  const ids = st2.data.games.map((g) => g.id).reverse();
  const reo = await admin("POST", "/api/admin/games/reorder", { json: { ids } });
  check(reo.status === 200, "reorder", reo.data);
  const st3 = await admin("GET", "/api/admin/state");
  check(JSON.stringify(st3.data.games.map((g) => g.id)) === JSON.stringify(ids), "new order saved");
  const reoBad = await admin("POST", "/api/admin/games/reorder", { json: { ids: ids.slice(1) } });
  check(reoBad.status === 409, "reorder with a missing id → 409", reoBad.status);

  // ---------- Settings ----------
  const ann = { on: true, text: { en: "Open on Eid!", ar: "مفتوحين بالعيد!" }, link: "#hours" };
  const sp = await admin("PUT", "/api/admin/settings/announcement", { json: { value: ann } });
  check(sp.status === 200 && sp.data.value.on === true && sp.data.settings.announcement.text.en === "Open on Eid!", "settings put", sp.data);
  const site4 = await req("GET", "/api/site");
  check(site4.data.settings.announcement.on === true && site4.data.settings.announcement.link === "#hours", "GET /api/site shows the setting");
  const partialBrand = await admin("PUT", "/api/admin/settings/brand", { json: { value: { tagline: { en: "New tagline", ar: "" } } } });
  check(partialBrand.status === 200 && partialBrand.data.settings.brand.logo === st.data.defaults.brand.logo && partialBrand.data.settings.brand.tagline.en === "New tagline", "objects merge over defaults");
  const contact = await admin("PUT", "/api/admin/settings/contact", { json: { value: { whatsapp: "079 907 0409", phone: "0799070409" } } });
  check(contact.status === 200 && contact.data.value.whatsapp === "962799070409" && contact.data.value.phone === "+962799070409", "WhatsApp 07… → 9627…", contact.data.value);
  check(contact.data.settings.contact.tiktok === st.data.defaults.contact.tiktok, "TikTok name comes from the defaults when not saved", contact.data.settings.contact);
  const social = await admin("PUT", "/api/admin/settings/contact", { json: { value: { whatsapp: "962799070409", tiktok: "@fresheye_jo", facebook: "https://www.facebook.com/fresheye.test" } } });
  check(social.status === 200 && social.data.value.tiktok === "fresheye_jo" && social.data.value.facebook === "https://www.facebook.com/fresheye.test", "TikTok + Facebook saved", social.data.value);
  const badFb = await admin("PUT", "/api/admin/settings/contact", { json: { value: { whatsapp: "962799070409", facebook: "https://evil.example/x" } } });
  check(badFb.status === 400, "Facebook link that isn't facebook.com → 400", badFb.status);
  const badLink = await admin("PUT", "/api/admin/settings/announcement", { json: { value: { link: "javascript:alert(1)" } } });
  check(badLink.status === 400, "bad link → 400", badLink.status);
  const badKey = await admin("PUT", "/api/admin/settings/hacker", { json: { value: {} } });
  check(badKey.status === 404, "unknown settings key → 404", badKey.status);
  const badText = await admin("PUT", "/api/admin/settings/texts", { json: { value: { "<script>": { en: "x" } } } });
  check(badText.status === 400, "bad text key → 400", badText.status);
  const del = await admin("DELETE", "/api/admin/settings/announcement");
  check(del.status === 200 && del.data.settings.announcement.on === st.data.defaults.announcement.on, "settings delete resets to default");
  const huge = await admin("PUT", "/api/admin/settings/texts", { body: JSON.stringify({ value: { "x.y": { en: "a".repeat(2.1 * 1024 * 1024) } } }), headers: { "Content-Type": "application/json" } });
  check(huge.status === 413, "JSON over 2 MB → 413", huge.status);
  const notJson = await admin("PUT", "/api/admin/settings/texts", { body: "{nope", headers: { "Content-Type": "application/json" } });
  check(notJson.status === 400 && notJson.data.ok === false, "broken JSON → 400", notJson.status);

  // ---------- Uploads ----------
  const upJpg = await upload("image", makeJpeg());
  check(upJpg.status === 200 && /^media\/[0-9a-f-]{36}\.jpg$/.test(upJpg.data.key) && upJpg.data.type === "image", "upload JPG", upJpg.data);
  const upPng = await upload("image", PNG);
  check(upPng.status === 200 && upPng.data.key.endsWith(".png"), "upload PNG", upPng.data);
  const upMp4 = await upload("video", MP4);
  check(upMp4.status === 200 && upMp4.data.key.endsWith(".mp4") && upMp4.data.type === "video", "upload MP4", upMp4.data);
  const upFake = await upload("image", FAKE_JPG);
  check(upFake.status === 415, "fake .jpg (text) rejected 415", upFake.status);
  const upWrongKind = await upload("video", PNG);
  check(upWrongKind.status === 415, "PNG as video rejected 415", upWrongKind.status);
  const upBig = await upload("image", new Uint8Array(10 * 1024 * 1024 + 10).fill(0xff));
  check(upBig.status === 413, "photo over 10 MB → 413", upBig.status);
  const upNoAuth = await req("POST", "/api/admin/upload?kind=image", { body: makeJpeg() });
  check(upNoAuth.status === 401, "upload without sign-in → 401", upNoAuth.status);

  // ---------- Serving media ----------
  const mp4Url = `/${upMp4.data.key}`;
  const full = await req("GET", mp4Url);
  check(full.status === 200 && full.bytes.length === MP4.length && full.headers.get("Accept-Ranges") === "bytes", "media full download", full.status);
  check(full.headers.get("Cache-Control") === "public, max-age=31536000, immutable" && full.headers.get("Content-Type") === "video/mp4", "media cache + type");
  checkSecurityHeaders(full, "media");
  const part = await req("GET", mp4Url, { headers: { Range: "bytes=0-3" } });
  check(part.status === 206 && part.headers.get("Content-Range") === `bytes 0-3/${MP4.length}` && part.bytes.length === 4, "Range → 206", { s: part.status, cr: part.headers.get("Content-Range") });
  const tail = await req("GET", mp4Url, { headers: { Range: "bytes=-10" } });
  check(tail.status === 206 && tail.bytes.length === 10, "suffix Range → 206", tail.status);
  const open = await req("GET", mp4Url, { headers: { Range: "bytes=100-" } });
  check(open.status === 206 && open.bytes.length === MP4.length - 100, "open Range → 206", open.status);
  const beyond = await req("GET", mp4Url, { headers: { Range: "bytes=999999-" } });
  check(beyond.status === 416 && beyond.headers.get("Content-Range") === `bytes */${MP4.length}`, "Range past the end → 416", beyond.status);
  const etag = full.headers.get("ETag");
  const cached = await req("GET", mp4Url, { headers: { "If-None-Match": etag } });
  check(cached.status === 304, "If-None-Match → 304", cached.status);
  const travers = await req("GET", "/media/..%2Fpending%2Fx.jpg");
  check(travers.status === 404, "media path tricks → 404", travers.status);
  const missingMedia = await req("GET", "/media/123e4567-e89b-42d3-a456-426614174000.jpg");
  check(missingMedia.status === 404, "unknown media → 404", missingMedia.status);

  // ---------- Media clean-up when items change ----------
  const tg = (await admin("GET", "/api/admin/games/test-game")).data.item;
  const withMedia = {
    ...tg,
    heroImage: upJpg.data.key,
    media: [
      { type: "image", src: upJpg.data.key, thumb: null, poster: null, w: 10, h: 10, alt: null },
      { type: "image", src: upPng.data.key, thumb: null, poster: null, w: null, h: null, alt: null },
      { type: "video", src: upMp4.data.key, thumb: null, poster: upPng.data.key, w: null, h: null, alt: null },
    ],
  };
  const putMedia = await admin("PUT", "/api/admin/games/test-game", { json: { item: withMedia } });
  check(putMedia.status === 200 && putMedia.data.item.media.length === 3, "attach media to a game", putMedia.data);
  const badRef = await admin("PUT", "/api/admin/games/test-game", { json: { item: { ...withMedia, media: [{ type: "image", src: "../../etc/passwd" }] } } });
  check(badRef.status === 400, "bad media path → 400", badRef.status);
  // The PNG is also used by the scroll hero's last level, so it must survive.
  const hero = await admin("PUT", "/api/admin/settings/hero", { json: { value: { games: [...st.data.settings.hero.games, "test-game"], final: { image: upPng.data.key } } } });
  check(hero.status === 200 && hero.data.settings.hero.final.title.en === st.data.defaults.hero.final.title.en, "hero settings (partial merge)", hero.data);
  // Remove the video from the game → the MP4 file is deleted (nothing else uses it).
  const lessMedia = { ...withMedia, media: withMedia.media.slice(0, 2) };
  await admin("PUT", "/api/admin/games/test-game", { json: { item: lessMedia } });
  check((await req("GET", mp4Url)).status === 404, "removed video file deleted from storage");
  // Delete the game → its JPG is deleted, the PNG stays (used by settings).
  const delGame = await admin("DELETE", "/api/admin/games/test-game");
  check(delGame.status === 200 && delGame.data.deleted === true, "delete game", delGame.data);
  check((await req("GET", `/${upJpg.data.key}`)).status === 404, "deleting a game deletes its media");
  check((await req("GET", `/${upPng.data.key}`)).status === 200, "media still used elsewhere is kept");
  const st4 = await admin("GET", "/api/admin/state");
  check(!st4.data.settings.hero.games.includes("test-game"), "deleted game removed from hero.games");
  await admin("DELETE", "/api/admin/settings/hero");
  check((await req("GET", `/${upPng.data.key}`)).status === 404, "resetting a setting deletes media nobody uses");

  // ---------- Birthday photos (setting "partyGallery"; default from data/config.js) ----------
  {
    await import("../data/config.js");
    const DEF = globalThis.FRESHEYE_DEFAULTS.partyGallery;
    const s0 = await req("GET", "/api/site");
    check(s0.status === 200 && JSON.stringify(s0.data.settings.partyGallery) === JSON.stringify(DEF) && DEF.media.length === 5, "partyGallery default in /api/site", s0.data && s0.data.settings.partyGallery);
    const up1 = await upload("image", makeJpeg("PARTY-1"));
    const value = { media: [{ type: "image", src: up1.data.key, thumb: null, poster: null, w: 1600, h: 1200, alt: null }, DEF.media[1]] };
    const anon = await req("PUT", "/api/admin/settings/partyGallery", { json: { value } });
    check(anon.status === 401, "partyGallery: anonymous PUT refused", anon.status);
    const cross = await admin("PUT", "/api/admin/settings/partyGallery", { json: { value }, origin: "https://evil.example" });
    check(cross.status === 403, "partyGallery: PUT from another site refused", cross.status);
    const put = await admin("PUT", "/api/admin/settings/partyGallery", { json: { value } });
    check(put.status === 200 && put.data.value.media.length === 2 && put.data.value.media[0].src === up1.data.key, "partyGallery saved (new main photo first)", put.data);
    const s1 = await req("GET", "/api/site");
    check(s1.data.settings.partyGallery.media[0].src === up1.data.key, "/api/site shows the saved birthday photos");
    const bad = await admin("PUT", "/api/admin/settings/partyGallery", { json: { value: { media: [{ type: "image", src: "javascript:alert(1)" }] } } });
    check(bad.status === 400, "partyGallery: bad file path → 400", bad.status);
    const reset = await admin("DELETE", "/api/admin/settings/partyGallery");
    check(reset.status === 200 && reset.data.settings.partyGallery.media.length === 5, "partyGallery reset to the starting photos", reset.status);
  }

  // ---------- Review screenshots (setting "reviewShots": new key; default from data/config.js) ----------
  await import("../data/config.js");
  const DEFAULT_SHOTS = globalThis.FRESHEYE_DEFAULTS.reviewShots;
  const siteNoShots = await req("GET", "/api/site");
  check(siteNoShots.status === 200 && siteNoShots.data.source === "d1" && JSON.stringify(siteNoShots.data.settings.reviewShots) === JSON.stringify(DEFAULT_SHOTS),
    "reviewShots default in /api/site with nothing saved", siteNoShots.data && siteNoShots.data.settings.reviewShots);
  const shotMain = await upload("image", PNG);
  const shotSmall = await upload("image", makeJpeg("SHOT-SMALL"));
  const shotOther = await upload("image", makeJpeg("SHOT-OTHER"));
  check([shotMain, shotSmall, shotOther].every((u) => u.status === 200), "upload screenshot files");
  const shotsValue = {
    images: [
      { type: "image", src: shotMain.data.key, thumb: shotSmall.data.key, poster: null, w: 1170, h: 2532, alt: { en: "Google review", ar: "تقييم جوجل" } },
      { type: "image", src: shotOther.data.key, thumb: shotOther.data.key, poster: null, w: 900, h: 1600, alt: null },
    ],
  };
  const anonShots = await req("PUT", "/api/admin/settings/reviewShots", { json: { value: shotsValue } });
  check(anonShots.status === 401 && anonShots.data && anonShots.data.signIn === true, "reviewShots: anonymous PUT refused", anonShots.status);
  const wrongShots = await req("PUT", "/api/admin/settings/reviewShots", { token: WRONG_EMAIL, json: { value: shotsValue } });
  check(wrongShots.status === 401, "reviewShots: wrong email refused", wrongShots.status);
  const crossShots = await admin("PUT", "/api/admin/settings/reviewShots", { json: { value: shotsValue }, origin: "https://evil.example" });
  check(crossShots.status === 403, "reviewShots: PUT from another site refused", crossShots.status);
  const anonDelShots = await req("DELETE", "/api/admin/settings/reviewShots");
  check(anonDelShots.status === 401, "reviewShots: anonymous DELETE refused", anonDelShots.status);
  check((await admin("GET", "/api/admin/state")).data.saved.reviewShots === undefined, "refused changes saved nothing");
  const putShots = await admin("PUT", "/api/admin/settings/reviewShots", { json: { value: shotsValue } });
  check(putShots.status === 200 && putShots.data.value.images.length === 2 && putShots.data.settings.reviewShots.images[0].alt.en === "Google review",
    "reviewShots saved", putShots.data);
  const siteShots = await req("GET", "/api/site");
  const siteList = siteShots.data.settings.reviewShots.images;
  check(siteList.length === 2 && siteList[0].src === shotMain.data.key && siteList[0].thumb === shotSmall.data.key && siteList[1].alt === null && siteList[0].w === 1170,
    "reviewShots in /api/site, in order", siteList);
  const pageShots = await req("GET", "/");
  check(!hasIndex || (pageShots.text.includes(shotMain.data.key) && pageShots.text.includes(shotSmall.data.key)), "reviewShots in the page data");
  check((await req("GET", `/${shotMain.data.key}`)).status === 200 && (await req("GET", `/${shotSmall.data.key}`)).status === 200, "screenshot files are public");
  const badShots = [
    [{ images: [{ type: "video", src: upMp4.data.key, thumb: null, poster: shotSmall.data.key }] }, "a video"],
    [{ images: [{ type: "image", src: "pending/123e4567-e89b-42d3-a456-426614174000.jpg" }] }, "a waiting photo"],
    [{ images: [{ type: "image", src: "https://evil.example/x.png" }] }, "another website's picture"],
    [{ images: new Array(31).fill(shotsValue.images[1]) }, "31 screenshots"],
  ];
  for (const [value, what] of badShots) {
    const r = await admin("PUT", "/api/admin/settings/reviewShots", { json: { value } });
    check(r.status === 400 && r.data.ok === false && typeof r.data.error === "string", `reviewShots refuses ${what}`, r.status);
  }
  check((await req("GET", `/${shotMain.data.key}`)).status === 200, "refused saves delete nothing");
  // A file used by a screenshot AND somewhere else: resetting the other place keeps it.
  await admin("PUT", "/api/admin/settings/hero", { json: { value: { final: { image: shotOther.data.key } } } });
  await admin("DELETE", "/api/admin/settings/hero");
  check((await req("GET", `/${shotOther.data.key}`)).status === 200, "a file still used by a screenshot is never deleted");
  // Remove the first screenshot → both its files are deleted; the other one stays.
  const lessShots = await admin("PUT", "/api/admin/settings/reviewShots", { json: { value: { images: [shotsValue.images[1]] } } });
  check(lessShots.status === 200 && lessShots.data.settings.reviewShots.images.length === 1, "remove a screenshot", lessShots.status);
  check((await req("GET", `/${shotMain.data.key}`)).status === 404 && (await req("GET", `/${shotSmall.data.key}`)).status === 404, "removed screenshot's files deleted from storage");
  check((await req("GET", `/${shotOther.data.key}`)).status === 200, "the other screenshot stays");
  check((await req("GET", "/api/site")).data.settings.reviewShots.images.length === 1, "/api/site shows the change");
  // Changing only the title keeps the pictures' files (the list is replaced by what was sent).
  const titleOnly = await admin("PUT", "/api/admin/settings/reviewShots", { json: { value: { title: { en: "From our guests", ar: "" }, images: [shotsValue.images[1]] } } });
  check(titleOnly.status === 200 && titleOnly.data.settings.reviewShots.title.en === "From our guests" && (await req("GET", `/${shotOther.data.key}`)).status === 200, "title change keeps the files");
  // Reset (DELETE) → back to the empty list and the last file is deleted.
  const resetShots = await admin("DELETE", "/api/admin/settings/reviewShots");
  check(resetShots.status === 200 && JSON.stringify(resetShots.data.settings.reviewShots) === JSON.stringify(DEFAULT_SHOTS), "reset reviewShots → back to the default list", resetShots.data);
  check((await req("GET", `/${shotOther.data.key}`)).status === 404, "resetting reviewShots deletes its files");

  // ---------- Packages and reviews (admin) ----------
  const pk = await admin("POST", "/api/admin/packages", { json: { item: { name: { en: "Package Test", ar: "" }, price: 15, includes: [{ en: "Fun", ar: "" }] } } });
  check(pk.status === 200 && pk.data.item.id === "package-test", "create package", pk.data);
  const manual = await admin("POST", "/api/admin/reviews", { json: { item: { name: "Sara M.", stars: 5, text: "Amazing!", source: "google", date: "2026-05-01" } } });
  check(manual.status === 200 && /^r-[a-z0-9]{10}$/.test(manual.data.item.id) && manual.data.item.lang === "en", "add review manually", manual.data);
  const badReview = await admin("POST", "/api/admin/reviews", { json: { item: { stars: 9, text: "x" } } });
  check(badReview.status === 400, "invalid review → 400", badReview.status);

  // ---------- Visitor reviews ----------
  const form = (fields, photo) => {
    const fd = new FormData();
    for (const [k, v] of Object.entries(fields)) fd.append(k, v);
    if (photo) fd.append("photo", new Blob([photo], { type: "image/jpeg" }), "me.jpg");
    return fd;
  };
  const TOKEN = "XXXX.DUMMY.TOKEN.XXXX";
  const noTs = await req("POST", "/api/reviews", { body: form({ stars: "5", text: "Great!" }) });
  check(noTs.status === 403, "review without Turnstile token → 403", noTs.status);
  const noOriginReview = await req("POST", "/api/reviews", { body: form({ stars: "5", text: "Great!", "cf-turnstile-response": TOKEN }), origin: null });
  check(noOriginReview.status === 403, "review without Origin → 403", noOriginReview.status);
  const badStars = await req("POST", "/api/reviews", { body: form({ stars: "7", text: "Great!", "cf-turnstile-response": TOKEN }) });
  check(badStars.status === 400, "review with 7 stars → 400", badStars.status);
  const notJpeg = await req("POST", "/api/reviews", { body: form({ stars: "5", text: "Great!", "cf-turnstile-response": TOKEN }, PNG) });
  check(notJpeg.status === 415, "review photo must be JPEG → 415", notJpeg.status);
  const r1 = await req("POST", "/api/reviews", { body: form({ stars: "5", text: "Best place in Amman!", name: "Omar", gameId: games[0].id, "cf-turnstile-response": TOKEN }, makeJpeg()) });
  check(r1.status === 200 && r1.data.ok === true, "review with photo → pending", r1.data);
  if (r1.status === 503) warnings.push("Turnstile check failed: is this computer online? (siteverify needs the internet)");
  const r2 = await req("POST", "/api/reviews", { body: form({ stars: "4", text: "Call me on 079 123 4567", "cf-turnstile-response": TOKEN }) });
  check(r2.status === 200, "review 2", r2.data);
  const r3 = await req("POST", "/api/reviews", { body: form({ stars: "3", text: "Visit www.example.com", "cf-turnstile-response": TOKEN }) });
  check(r3.status === 200, "review 3", r3.data);
  const r4 = await req("POST", "/api/reviews", { body: form({ stars: "5", text: "Fourth one today", "cf-turnstile-response": TOKEN }) });
  check(r4.status === 429 && r4.data.tooMany === true, "4th review the same day → 429", r4.data);

  const st5 = await admin("GET", "/api/admin/state");
  const subs = st5.data.submissions;
  check(subs.length === 3, "3 submissions waiting", subs.length);
  const withPhoto = subs.find((s) => s.data.photo);
  const withPhone = subs.find((s) => s.data.text.includes("079"));
  const withLink = subs.find((s) => s.data.text.includes("www."));
  check(withPhoto && /^pending\/[0-9a-f-]{36}\.jpg$/.test(withPhoto.data.photo) && withPhoto.data.gameId === games[0].id, "submission has pending photo", withPhoto);
  check(withPhone && withPhone.flags.includes("phone"), "phone number flagged", withPhone && withPhone.flags);
  check(withLink && withLink.flags.includes("link"), "link flagged", withLink && withLink.flags);
  const pendingName = withPhoto.data.photo.slice("pending/".length);
  const pend = await admin("GET", `/api/admin/pending/${pendingName}`);
  check(pend.status === 200 && pend.bytes[0] === 0xff && pend.bytes[1] === 0xd8, "admin can see the pending photo", pend.status);
  check(!Buffer.from(pend.bytes).toString("latin1").includes("SECRET"), "EXIF/comments stripped on the server");
  check((await req("GET", `/api/admin/pending/${pendingName}`)).status === 401, "pending photo needs sign-in");
  check((await req("GET", `/pending/${pendingName}`)).status === 404, "pending photo not public (/pending/)");
  check((await req("GET", `/media/${pendingName}`)).status === 404, "pending photo not public (/media/) before publishing");

  const pub = await admin("POST", `/api/admin/submissions/${withPhoto.id}/publish`, { json: { edits: { name: "Omar K." } } });
  check(pub.status === 200 && pub.data.item.name === "Omar K." && pub.data.item.photo === `media/${pendingName}` && pub.data.item.source === "site", "publish review", pub.data);
  check((await req("GET", `/media/${pendingName}`)).status === 200, "published photo is public");
  check((await admin("GET", `/api/admin/pending/${pendingName}`)).status === 404, "pending copy removed");
  const pubNoPhoto = await admin("POST", `/api/admin/submissions/${withLink.id}/publish`, { json: { edits: { text: "Edited by the owner", removePhoto: true } } });
  check(pubNoPhoto.status === 200 && pubNoPhoto.data.item.text === "Edited by the owner", "publish with edits", pubNoPhoto.data);
  const delSub = await admin("DELETE", `/api/admin/submissions/${withPhone.id}`);
  check(delSub.status === 200, "delete submission", delSub.status);
  const st6 = await admin("GET", "/api/admin/state");
  check(st6.data.submissions.length === 0, "queue empty");
  const site5 = await req("GET", "/api/site");
  check(site5.data.reviews.some((r) => r.name === "Omar K.") && site5.data.reviewForm.enabled === true && site5.data.reviewForm.siteKey === "1x00000000000000000000AA", "published review + form on in /api/site", site5.data.reviewForm);
  // Deleting the review deletes its photo.
  const pubId = pub.data.item.id;
  await admin("DELETE", `/api/admin/reviews/${pubId}`);
  check((await req("GET", `/media/${pendingName}`)).status === 404, "deleting a review deletes its photo");

  // Form switched off → 503.
  await admin("PUT", "/api/admin/settings/features", { json: { value: { reviewForm: false } } });
  const off = await req("POST", "/api/reviews", { body: form({ stars: "5", text: "Hello there", "cf-turnstile-response": TOKEN }) });
  check(off.status === 503, "review form off → 503", off.status);
  const siteOff = await req("GET", "/api/site");
  check(siteOff.data.reviewForm.enabled === false && siteOff.data.reviewForm.siteKey === null, "/api/site says form off");
  await admin("DELETE", "/api/admin/settings/features");

  // ---------- Backup ----------
  const backup = await admin("GET", "/api/admin/backup");
  check(backup.status === 200 && /^attachment; filename="fresheye-backup-\d{4}-\d{2}-\d{2}\.json"$/.test(backup.headers.get("Content-Disposition")), "backup download", backup.headers.get("Content-Disposition"));
  check(backup.data && backup.data.version === 1 && Array.isArray(backup.data.games) && backup.data.settings && backup.data.exportedAt, "backup content");

  // ---------- Page, sitemap, 404s ----------
  const sitemap = await req("GET", "/sitemap.xml");
  check(sitemap.status === 200 && sitemap.text.includes(`<loc>${BASE}/g/${games[0].id}</loc>`) && sitemap.text.includes("/party/") && sitemap.text.includes(`<loc>${BASE}/games</loc>`), "sitemap.xml", sitemap.status);
  const api404 = await req("GET", "/api/nothing");
  check(api404.status === 404 && api404.data.ok === false, "unknown /api address → 404 JSON");
  const adminApi404 = await admin("GET", "/api/admin/nothing");
  check(adminApi404.status === 404, "unknown admin API → 404", adminApi404.status);
  const wrongMethod = await req("DELETE", "/api/site");
  check(wrongMethod.status === 405, "wrong method → 405", wrongMethod.status);
  const staticFile = await req("GET", "/favicon.svg");
  if (staticFile.status === 200) {
    checkSecurityHeaders(staticFile, "static file (_headers)");
    check(/default-src 'self'; script-src 'self';/.test(staticFile.headers.get("Content-Security-Policy") || ""), "static file CSP from _headers");
  }

  if (hasIndex) {
    // Give the first scroll hero game a photo: the page should preload exactly that file.
    const heroState = await admin("GET", "/api/admin/state");
    const firstHeroId = heroState.data.settings.hero.games.find((id) => heroState.data.games.some((g) => g.id === id && g.visible));
    const heroUp = await upload("image", makeJpeg("HERO"));
    if (firstHeroId) {
      const hg = heroState.data.games.find((g) => g.id === firstHeroId);
      await admin("PUT", `/api/admin/games/${hg.id}`, {
        json: { item: { ...hg, heroImage: null, media: [{ type: "image", src: heroUp.data.key, thumb: null, poster: null, w: null, h: null, alt: null }, ...hg.media] } },
      });
    }
    const home = await req("GET", "/");
    if (firstHeroId) {
      check(home.text.includes(`<link rel="preload" as="image" href="/${heroUp.data.key}" fetchpriority="high">`), "page: preloads the first hero photo");
    }
    const csp = home.headers.get("Content-Security-Policy") || "";
    const nonce = (/'nonce-([^']+)'/.exec(csp) || [])[1];
    const scripts = home.text.match(/<script\b[^>]*>/g) || [];
    check(home.status === 200 && /<meta name="viewport"[^>]*>\s*<base href="\/">/.test(home.text) && home.text.indexOf("<base") < home.text.indexOf("<link"), "page: <base> right after the viewport line, before any link");
    check(/<noscript>[\s\S]*href="https:\/\/wa\.me\/\d+"[\s\S]*<\/noscript>/.test(home.text), "page: no-JS contact links filled in");
    check(!!nonce && scripts.length > 0 && scripts.every((s) => s.includes(`nonce="${nonce}"`)), "page: every <script> has the nonce", scripts);
    check(home.text.includes("window.FRESHEYE_DATA = {") && !/<!-- FE:DATA:START -->[\s\S]*data\/config\.js[\s\S]*<!-- FE:DATA:END -->/.test(home.text), "page: DATA block replaced");
    check(csp.includes("https://challenges.cloudflare.com") && home.headers.get("Cache-Control") === "no-cache, no-transform", "page: CSP allows Turnstile when the form is on", csp);
    check(/<meta property="og:image" content="http:\/\/127\.0\.0\.1:8787\/images\/brand\//.test(home.text) && home.text.includes('<link rel="canonical"'), "page: meta + og:image");
    const gamePage = await req("GET", `/g/${games[0].id}`);
    check(gamePage.status === 200 && gamePage.text.includes(`<title>${games[0].name.en} EDITED · `) && gamePage.text.includes(`href="${BASE}/g/${games[0].id}"`), "/g/<id> uses the game's name + canonical");
    const unknownGame = await req("GET", "/g/no-such-game");
    check(unknownGame.status === 200 && unknownGame.text.includes(`href="${BASE}/"`), "/g/<unknown> → page with default meta, 200");
    const partyPage = await req("GET", "/party/package-1");
    check(partyPage.status === 200 && partyPage.text.includes("<title>Package 1 · "), "/party/<id> meta");
    const gamesPage = await req("GET", "/games");
    check(gamesPage.status === 200 && gamesPage.text.includes('<html data-fe-page="games"') && gamesPage.text.includes(`<link rel="canonical" href="${BASE}/games"`) &&
      !gamesPage.text.includes('<link rel="preload" as="image"') && gamesPage.text.includes("window.FRESHEYE_DATA"), "/games → the All games page (marked, canonical, no hero preload)");
    const gamesSlash = await req("GET", "/games/");
    check(gamesSlash.status === 200 && gamesSlash.text.includes('data-fe-page="games"'), "/games/ → the All games page");
    check(/<noscript>[\s\S]*href="https:\/\/www\.tiktok\.com\/@fresheye_jo"[\s\S]*href="https:\/\/www\.facebook\.com\/fresheye\.test"[\s\S]*<\/noscript>/.test(gamesPage.text), "page: no-JS TikTok and Facebook links");
    const idx = await req("GET", "/index.html");
    check(idx.status === 200 && idx.text.includes("window.FRESHEYE_DATA"), "/index.html → page");
    // Script-breaking text in content must not break out of the data <script>.
    await admin("PUT", "/api/admin/settings/announcement", { json: { value: { on: true, text: { en: "</script><script>alert(1)</script>", ar: "" } } } });
    const evil = await req("GET", "/");
    check(!evil.text.includes("</script><script>alert(1)"), "page: data can't break out of <script>");
    await admin("DELETE", "/api/admin/settings/announcement");
  }

  console.log(`\nEnd-to-end: ${passed} passed, ${failed} failed`);
  for (const w of warnings) console.log(`note: ${w}`);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error("Test crashed:", err);
  process.exit(1);
});
