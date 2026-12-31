// Fresheye website Worker: the "front door" for every request that isn't a plain file.
// It builds the public page, answers the website's /api calls, serves uploaded photos and videos,
// and protects the admin page (only the owner, signed in through Cloudflare Access).
import { ADMIN_CSP, HttpError, ammanDate, json, jsonError, plainPage, readJson, withSecurityHeaders } from "./http.js";
import { checkAdmin } from "./auth.js";
import {
  KINDS, bundled, deleteItem, deleteSetting, getItem, getSaved, importContent, insertItem, isInitialised,
  itemExists, listSubmissions, loadAll, mergeSettings, putSetting, reorderItems, requireDb, updateItem,
} from "./db.js";
import { collectMediaRefs, deleteUnusedMedia, handleUpload, servePendingMedia, servePublicMedia } from "./media.js";
import { InputError, SETTING_KEYS, SLUG_RE, randomId, slugify, validateItem, validateSetting } from "./validate.js";
import { defaultSiteData, loadSiteData, publicOrigin, renderPage, renderRobots, renderSitemap, routeFor } from "./html.js";
import { deleteSubmission, handleReviewPost, publishSubmission, turnstileReady } from "./reviews.js";

const READ_METHODS = new Set(["GET", "HEAD"]);
const REVIEW_ID_RE = /^r-[a-z0-9-]{8,58}$/;
const SUBMISSION_ID_RE = /^s-[a-z0-9]{12}$/;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    let response;
    try {
      // www.fresheyejo.com → fresheyejo.com (one address for the whole site).
      if (url.hostname.startsWith("www.")) {
        const target = "https://" + url.hostname.slice(4) + url.pathname + url.search;
        response = new Response(null, { status: 301, headers: { Location: target, "Cache-Control": "public, max-age=86400" } });
        return withSecurityHeaders(response, request.method === "HEAD");
      }
      response = await route(request, env, ctx, url);
    } catch (err) {
      response = errorResponse(err, url);
    }
    return withSecurityHeaders(response, request.method === "HEAD");
  },
};

// Friendly errors only; details go to the Worker logs (never to the visitor).
function errorResponse(err, url) {
  const isApi = url.pathname.startsWith("/api/");
  if (err && err.expose && Number.isInteger(err.status)) {
    return isApi ? jsonError(err.status, err.message, err.extra || {}) : plainPage(err.status, "Sorry", err.message);
  }
  console.error("Unexpected error", url.pathname, err && err.stack ? err.stack : String(err));
  return isApi
    ? jsonError(500, "Something went wrong on our side. Please try again.")
    : plainPage(500, "Something went wrong", "Please try again in a minute.");
}

function methodNotAllowed(allow, isApi = true) {
  const headers = { Allow: allow };
  return isApi
    ? jsonError(405, "That isn't allowed here.", {}, headers)
    : plainPage(405, "Sorry", "That isn't allowed here.", headers);
}

// Changes (POST/PUT/DELETE) must come from pages on this same website.
function sameOriginProblem(request, url) {
  const origin = request.headers.get("Origin");
  if (!origin || origin !== url.origin) return "This change must be made from the website itself.";
  const site = request.headers.get("Sec-Fetch-Site");
  if (site && site !== "same-origin") return "This change must be made from the website itself.";
  return null;
}

async function route(request, env, ctx, url) {
  const method = request.method;
  const path = url.pathname;

  if (!READ_METHODS.has(method) && method !== "OPTIONS") {
    const problem = sameOriginProblem(request, url);
    if (problem) return jsonError(403, problem);
  }

  // The public page (and the /g/<id> and /party/<id> links).
  const page = routeFor(path);
  if (page) {
    if (!READ_METHODS.has(method)) return methodNotAllowed("GET, HEAD", false);
    return renderPage(request, env, page);
  }

  if (path === "/api/site") {
    if (method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, HEAD", "Access-Control-Max-Age": "86400" },
      });
    }
    if (!READ_METHODS.has(method)) return methodNotAllowed("GET, HEAD");
    return siteJson(env, url);
  }

  if (path === "/api/reviews") {
    if (method !== "POST") return methodNotAllowed("POST");
    await handleReviewPost(request, env);
    return json({});
  }

  if (path.startsWith("/media/")) {
    if (!READ_METHODS.has(method)) return methodNotAllowed("GET, HEAD", false);
    return servePublicMedia(request, env, path.slice("/media/".length));
  }

  if (path === "/sitemap.xml") {
    if (!READ_METHODS.has(method)) return methodNotAllowed("GET, HEAD", false);
    return renderSitemap(request, env);
  }
  if (path === "/robots.txt") {
    if (!READ_METHODS.has(method)) return methodNotAllowed("GET, HEAD", false);
    return renderRobots(request);
  }

  if (path === "/admin" || path.startsWith("/admin/")) return adminPage(request, env, url);
  if (path === "/api/admin" || path.startsWith("/api/admin/")) return adminApi(request, env, ctx, url);
  if (path.startsWith("/api/")) return jsonError(404, "There's nothing at this address.");

  // Anything else: a normal file (or the 404 page).
  return env.ASSETS.fetch(request);
}

// GET /api/site — the same content the page gets in window.FRESHEYE_DATA.
async function siteJson(env, url) {
  const origin = publicOrigin(url);
  const headers = { "Cache-Control": "public, max-age=60", "Access-Control-Allow-Origin": "*" };
  let data = null;
  try {
    data = await loadSiteData(env, origin);
  } catch (err) {
    console.error("/api/site: D1 failed", String(err && (err.stack || err.message)));
    headers["Cache-Control"] = "no-store";
  }
  return json(data || defaultSiteData(origin), 200, headers);
}

// ---------- Admin page (static files in /admin/) ----------
async function adminPage(request, env, url) {
  if (!READ_METHODS.has(request.method)) return methodNotAllowed("GET, HEAD", false);
  const auth = await checkAdmin(request, env);
  if (!auth.ok) {
    if (auth.reason === "off") {
      return plainPage(503, "Admin isn't switched on yet",
        "The admin page will work once Cloudflare Access and the owner's email are set up. See the README, step C and D.");
    }
    if (auth.reason === "email") {
      return plainPage(403, "This email isn't allowed",
        "You're signed in with an email that can't use the admin page. Please sign out and sign in with the owner's email.");
    }
    return plainPage(401, "Please sign in", "Please open fresheyejo.com/admin again to sign in.");
  }
  if (url.pathname === "/admin") {
    return new Response(null, { status: 301, headers: { Location: `/admin/${url.search}`, "Cache-Control": "no-store" } });
  }
  const assetUrl = new URL(url.pathname, url);
  const res = await env.ASSETS.fetch(new Request(assetUrl, { method: request.method === "HEAD" ? "HEAD" : "GET" }));
  const headers = new Headers(res.headers);
  headers.set("Content-Security-Policy", ADMIN_CSP);
  headers.set("Cache-Control", "no-store");
  headers.set("X-Robots-Tag", "noindex, nofollow");
  headers.delete("ETag");
  headers.delete("Last-Modified");
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

// ---------- Admin API ----------
function isPlainObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

async function readJsonOrEmpty(request) {
  const len = request.headers.get("Content-Length");
  if (len === "0") return {};
  try {
    return await readJson(request);
  } catch (err) {
    if (err && err.status === 400 && /empty/.test(err.message)) return {};
    throw err;
  }
}

function validItemId(kind, id) {
  return kind === "reviews" ? REVIEW_ID_RE.test(id) : SLUG_RE.test(id) && id.length <= 60;
}

// Item changes need the starting content copied into D1 first.
async function requireInitialised(db) {
  if (!(await isInitialised(db))) {
    throw new HttpError(409, "Please press “Copy my current website content” first.", { needsImport: true });
  }
}

async function adminApi(request, env, ctx, url) {
  // Admin data is only for pages on this website (blocks other sites from even reading it).
  const site = request.headers.get("Sec-Fetch-Site");
  if (site && site !== "same-origin" && site !== "none") {
    return jsonError(403, "This must be opened from the admin page.");
  }
  const auth = await checkAdmin(request, env);
  if (!auth.ok) {
    if (auth.reason === "off") return jsonError(503, "The admin page isn't switched on yet.", { adminOff: true });
    if (auth.reason === "email") {
      return jsonError(401, "This email isn't allowed to use the admin page. Please sign in with the owner's email.", { signIn: true });
    }
    return jsonError(401, "Please sign in again.", { signIn: true });
  }

  const method = request.method;
  const parts = url.pathname.replace(/^\/api\/admin\/?/, "").split("/").filter(Boolean);
  const [first, second, third] = parts;
  const isGet = READ_METHODS.has(method);

  if (first === "me" && parts.length === 1) {
    if (!isGet) return methodNotAllowed("GET");
    return json({ email: auth.email });
  }

  if (first === "state" && parts.length === 1) {
    if (!isGet) return methodNotAllowed("GET");
    const db = await requireDb(env);
    const all = await loadAll(db);
    const submissions = await listSubmissions(db);
    return json({
      initialised: all.initialised,
      defaults: bundled().defaults,
      saved: all.saved,
      settings: mergeSettings(all.saved),
      games: all.games,
      packages: all.packages,
      reviews: all.reviews,
      submissions,
      reviewFormReady: turnstileReady(env),
    });
  }

  if (first === "upload" && parts.length === 1) {
    if (method !== "POST") return methodNotAllowed("POST");
    return json(await handleUpload(request, env, url));
  }

  if (first === "import" && parts.length === 1) {
    if (method !== "POST") return methodNotAllowed("POST");
    const body = await readJsonOrEmpty(request);
    return json(await importBundled(env, isPlainObject(body) && body.overwrite === true));
  }

  if (first === "backup" && parts.length === 1) {
    if (!isGet) return methodNotAllowed("GET");
    const db = await requireDb(env);
    const all = await loadAll(db);
    const backup = {
      ok: true,
      version: 1,
      exportedAt: new Date().toISOString(),
      settings: all.saved,
      games: all.games,
      packages: all.packages,
      reviews: all.reviews,
    };
    return new Response(JSON.stringify(backup, null, 2), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        // The file name is built only from today's date (never from the request).
        "Content-Disposition": `attachment; filename="fresheye-backup-${ammanDate()}.json"`,
        "Cache-Control": "no-store",
      },
    });
  }

  if (first === "pending" && parts.length === 2) {
    if (!isGet) return methodNotAllowed("GET");
    return servePendingMedia(request, env, second);
  }

  if (first === "settings" && parts.length === 2) {
    return settingsRoute(request, env, method, second);
  }

  if (first === "submissions" && (parts.length === 2 || (parts.length === 3 && third === "publish"))) {
    if (!SUBMISSION_ID_RE.test(second)) return jsonError(404, "That review isn't waiting any more. Please reload the page.");
    const db = await requireDb(env);
    if (parts.length === 3) {
      if (method !== "POST") return methodNotAllowed("POST");
      await requireInitialised(db);
      const body = await readJsonOrEmpty(request);
      const item = await publishSubmission(env, db, second, isPlainObject(body) ? body.edits : undefined);
      return json({ item });
    }
    if (method !== "DELETE") return methodNotAllowed("DELETE");
    await deleteSubmission(env, db, second);
    return json({});
  }

  if (KINDS.includes(first)) {
    const kind = first;
    if (parts.length === 1) {
      if (method !== "POST") return methodNotAllowed("POST");
      return json({ item: await createItem(request, env, kind) });
    }
    if (parts.length === 2 && second === "reorder" && method === "POST") {
      const db = await requireDb(env);
      await requireInitialised(db);
      const body = await readJson(request);
      await reorderItems(db, kind, isPlainObject(body) ? body.ids : null);
      return json({});
    }
    if (parts.length === 2) {
      const id = second;
      if (!validItemId(kind, id)) return jsonError(404, "That item doesn't exist.");
      if (isGet) {
        const db = await requireDb(env);
        const item = await getItem(db, kind, id);
        return item ? json({ item }) : jsonError(404, "That item doesn't exist.");
      }
      if (method === "PUT") return json({ item: await updateExisting(request, env, kind, id) });
      if (method === "DELETE") return json(await deleteExisting(env, kind, id));
      return methodNotAllowed("GET, PUT, DELETE");
    }
  }

  return jsonError(404, "There's nothing at this address.");
}

async function settingsRoute(request, env, method, key) {
  if (!SETTING_KEYS.includes(key)) return jsonError(404, "There's no setting with that name.");
  const db = await requireDb(env);
  await requireInitialised(db);
  const before = await getSaved(db);
  if (method === "PUT") {
    const body = await readJson(request);
    if (!isPlainObject(body) || body.value === undefined) throw new InputError("Nothing to save.");
    const value = validateSetting(key, body.value, bundled().defaults);
    await putSetting(db, key, value);
    const saved = { ...before, [key]: value };
    const removed = difference(collectMediaRefs(before[key]), collectMediaRefs(value));
    await deleteUnusedMedia(env, db, removed);
    return json({ value, settings: mergeSettings(saved) });
  }
  if (method === "DELETE") {
    await deleteSetting(db, key);
    const saved = { ...before };
    delete saved[key];
    await deleteUnusedMedia(env, db, collectMediaRefs(before[key]));
    return json({ settings: mergeSettings(saved) });
  }
  return methodNotAllowed("PUT, DELETE");
}

function difference(a, b) {
  return new Set([...a].filter((x) => !b.has(x)));
}

function itemFromBody(body) {
  const item = isPlainObject(body) ? body.item : null;
  if (!isPlainObject(item)) throw new InputError("Nothing to save.");
  return item;
}

async function createItem(request, env, kind) {
  const db = await requireDb(env);
  await requireInitialised(db);
  const input = itemFromBody(await readJson(request));
  const item = validateItem(kind, input, { today: ammanDate() });
  if (item.id) {
    if (await itemExists(db, kind, item.id)) {
      throw new HttpError(409, "Something with that web name already exists. Please choose another one.");
    }
  } else if (kind === "reviews") {
    item.id = `r-${randomId(10)}`;
  } else {
    // Make a web name from the English name: "VR Racing" → "vr-racing" (adds -2, -3 … if taken).
    const base = slugify(item.name.en) || `${kind === "games" ? "game" : "package"}-${randomId(6)}`;
    let id = base;
    for (let n = 2; await itemExists(db, kind, id); n++) id = `${base.slice(0, 55).replace(/-+$/, "")}-${n}`;
    item.id = id;
  }
  return insertItem(db, kind, item);
}

async function updateExisting(request, env, kind, id) {
  const db = await requireDb(env);
  await requireInitialised(db);
  const input = itemFromBody(await readJson(request));
  if (input.id !== undefined && input.id !== null && String(input.id).trim().toLowerCase() !== id) {
    throw new InputError("The web name (id) can't be changed.");
  }
  const existing = await getItem(db, kind, id);
  if (!existing) throw new HttpError(404, "That item doesn't exist any more. Please reload the page.");
  const withDate = kind === "reviews" && (input.date === undefined || input.date === null || input.date === "")
    ? { ...input, date: existing.date }
    : input;
  const item = validateItem(kind, withDate, { id, today: ammanDate() });
  const saved = await updateItem(db, kind, item);
  await deleteUnusedMedia(env, db, difference(collectMediaRefs(existing), collectMediaRefs(saved)));
  return saved;
}

async function deleteExisting(env, kind, id) {
  const db = await requireDb(env);
  await requireInitialised(db);
  const existing = await getItem(db, kind, id);
  if (!existing) return { deleted: false };
  await deleteItem(db, kind, id);
  if (kind === "games") {
    // Also take the game out of the scroll hero.
    const saved = await getSaved(db);
    const merged = mergeSettings(saved);
    const heroGames = merged.hero && Array.isArray(merged.hero.games) ? merged.hero.games : [];
    if (heroGames.includes(id)) {
      const hero = { ...(isPlainObject(saved.hero) ? saved.hero : {}), games: heroGames.filter((g) => g !== id) };
      await putSetting(db, "hero", hero);
    }
  }
  await deleteUnusedMedia(env, db, collectMediaRefs(existing));
  return { deleted: true };
}

// POST /api/admin/import — copies data/*.js into D1 ("Copy my current website content").
async function importBundled(env, overwrite) {
  const db = await requireDb(env);
  if ((await isInitialised(db)) && !overwrite) {
    throw new HttpError(409, "Your website content is already in the database.", { initialised: true });
  }
  const b = bundled();
  const today = ammanDate();
  const items = {};
  for (const kind of KINDS) {
    const used = new Set();
    items[kind] = b[kind].map((raw, i) => {
      let item;
      try {
        item = validateItem(kind, raw, { today });
      } catch (err) {
        const label = raw && raw.id ? `"${String(raw.id).slice(0, 60)}"` : `number ${i + 1}`;
        throw new HttpError(500, `The starting content has a problem (${kind} ${label}): ${err.message}`);
      }
      if (!item.id) item.id = kind === "reviews" ? `r-${randomId(10)}` : slugify(item.name.en) || `${kind}-${randomId(6)}`;
      if (used.has(item.id)) throw new HttpError(500, `The starting content uses the id "${item.id}" twice (${kind}).`);
      used.add(item.id);
      return item;
    });
  }
  await importContent(db, items, { clearSettings: overwrite });
  return { counts: { games: items.games.length, packages: items.packages.length, reviews: items.reviews.length } };
}
