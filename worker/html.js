// Builds the public page: takes index.html and fills in the page title, link previews
// (Open Graph / Twitter), the site content from the database, and the security "nonce".
import { escapeHtml, isLocalHost, makeNonce, plainPage } from "./http.js";
import { bundled, ensureSchema, loadAll, mergeSettings, sortReviews } from "./db.js";
import { reviewFormState } from "./reviews.js";
import { STATIC_RE, UPLOADED_RE } from "./validate.js";

const MAX_REVIEWS = 60;
const ROOT_FILE_RE = /^(favicon\.svg|favicon-32\.png|favicon\.ico|apple-touch-icon\.png)$/;

// The address of the website, always https except on this computer.
export function publicOrigin(url) {
  return isLocalHost(url) ? url.origin : `https://${url.host}`;
}

function isSafeRef(ref) {
  return typeof ref === "string" && (UPLOADED_RE.test(ref) || STATIC_RE.test(ref) || ROOT_FILE_RE.test(ref)) &&
    !ref.includes("..") && !ref.includes("//");
}

function absolute(origin, ref) {
  return isSafeRef(ref) ? `${origin}/${ref}` : null;
}

function en(l10n) {
  if (!l10n || typeof l10n !== "object") return typeof l10n === "string" ? l10n : "";
  return (l10n.en || l10n.ar || "").trim();
}

function shorten(text, max) {
  const s = String(text || "").replace(/\s+/g, " ").trim();
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
}

// ---------- Site content (same shape as GET /api/site, CONTRACTS §5) ----------
// From D1. Returns null when D1 isn't connected or the content hasn't been copied in yet.
export async function loadSiteData(env, origin) {
  if (!env.DB) return null;
  await ensureSchema(env.DB);
  const all = await loadAll(env.DB);
  if (!all.initialised) return null;
  const settings = mergeSettings(all.saved);
  return {
    v: 1,
    source: "d1",
    settings,
    games: all.games.filter((g) => g.visible),
    packages: all.packages.filter((p) => p.visible),
    reviews: all.reviews.filter((r) => r.visible).slice(0, MAX_REVIEWS),
    reviewForm: reviewFormState(env, settings),
    origin,
  };
}

// The starting content from data/*.js (used when D1 isn't ready).
export function defaultSiteData(origin) {
  const b = bundled();
  const withPos = (list) => list.filter((x) => x && x.visible !== false).map((x, i) => ({ ...x, position: i }));
  return {
    v: 1,
    source: "defaults",
    settings: structuredClone(b.defaults),
    games: withPos(b.games),
    packages: withPos(b.packages),
    reviews: sortReviews(withPos(b.reviews)).slice(0, MAX_REVIEWS),
    reviewForm: { enabled: false, siteKey: null },
    origin,
  };
}

// JSON that is safe inside a <script> tag.
export function safeJson(value) {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function firstImage(item) {
  for (const m of (item && Array.isArray(item.media) ? item.media : [])) {
    if (m && m.type === "image" && isSafeRef(m.src)) return m;
  }
  return null;
}

// ---------- Title, description and link-preview tags for each address ----------
export function pageMeta(view, route, origin) {
  const s = view.settings || {};
  const brand = s.brand || {};
  const seo = s.seo || {};
  const brandName = en(brand.name) || "Fresheye";
  const meta = {
    title: en(seo.title) || en(brand.fullName) || brandName,
    description: en(seo.description) || en(brand.tagline),
    url: `${origin}/`,
    image: absolute(origin, brand.ogImage),
    imageW: brand.ogImage ? 1200 : null,
    imageH: brand.ogImage ? 630 : null,
    imageAlt: en(brand.fullName) || brandName,
    siteName: en(brand.fullName) || brandName,
    favicon: isSafeRef(brand.favicon) ? brand.favicon : null,
  };
  if (route.kind === "game") {
    const g = (view.games || []).find((x) => x.id === route.id);
    if (g) {
      meta.title = `${en(g.name)} · ${brandName}`;
      meta.description = en(g.short) || meta.description;
      meta.url = `${origin}/g/${g.id}`;
      meta.imageAlt = en(g.name);
      const photo = firstImage(g);
      if (photo) Object.assign(meta, { image: absolute(origin, photo.src), imageW: photo.w || null, imageH: photo.h || null });
    }
  } else if (route.kind === "games") {
    const texts = s.texts || {};
    const names = (view.games || []).map((g) => en(g.name)).filter(Boolean);
    meta.title = `${en(texts["allgames.title"]) || "All games"} · ${brandName}`;
    meta.description = names.length ? `${names.join(", ")}. ${en(texts["allgames.subtitle"]) || ""}`.trim() : meta.description;
    meta.url = `${origin}/games`;
  } else if (route.kind === "party") {
    const p = (view.packages || []).find((x) => x.id === route.id);
    if (p) {
      meta.title = `${en(p.name)} · ${brandName}`;
      const includes = (Array.isArray(p.includes) ? p.includes : []).map(en).filter(Boolean).join(" · ");
      meta.description = en(p.description) || includes || meta.description;
      meta.url = `${origin}/party/${p.id}`;
      meta.imageAlt = en(p.name);
      const photo = firstImage(p);
      if (photo) Object.assign(meta, { image: absolute(origin, photo.src), imageW: photo.w || null, imageH: photo.h || null });
    }
  }
  meta.title = shorten(meta.title, 90);
  meta.description = shorten(meta.description, 200);
  return meta;
}

function metaHtml(m) {
  const a = escapeHtml;
  const lines = [
    `<title>${a(m.title)}</title>`,
    `<meta name="description" content="${a(m.description)}">`,
    `<link rel="canonical" href="${a(m.url)}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="${a(m.siteName)}">`,
    `<meta property="og:title" content="${a(m.title)}">`,
    `<meta property="og:description" content="${a(m.description)}">`,
    `<meta property="og:url" content="${a(m.url)}">`,
    `<meta property="og:locale" content="en_US">`,
    `<meta property="og:locale:alternate" content="ar_JO">`,
    `<meta name="twitter:card" content="${m.image ? "summary_large_image" : "summary"}">`,
    `<meta name="twitter:title" content="${a(m.title)}">`,
    `<meta name="twitter:description" content="${a(m.description)}">`,
  ];
  if (m.image) {
    lines.push(`<meta property="og:image" content="${a(m.image)}">`);
    if (m.imageW && m.imageH) {
      lines.push(`<meta property="og:image:width" content="${a(m.imageW)}">`);
      lines.push(`<meta property="og:image:height" content="${a(m.imageH)}">`);
    }
    lines.push(`<meta property="og:image:alt" content="${a(m.imageAlt)}">`);
    lines.push(`<meta name="twitter:image" content="${a(m.image)}">`);
  }
  if (m.favicon) {
    const type = m.favicon.endsWith(".svg") ? "image/svg+xml" : m.favicon.endsWith(".png") ? "image/png" : "image/x-icon";
    lines.push(`<link rel="icon" href="/${a(m.favicon)}" type="${type}">`);
    // Older browsers can't show SVG icons: give them the 32 px PNG of the default icon.
    if (m.favicon === "favicon.svg") lines.push(`<link rel="icon" href="/favicon-32.png" sizes="32x32" type="image/png">`);
  }
  // Icon used when someone adds the site to their phone's home screen.
  lines.push(`<link rel="apple-touch-icon" href="/apple-touch-icon.png">`);
  return lines.join("\n  ");
}

const isPhotoRef = (ref) => isSafeRef(ref) && !/\.mp4$/.test(ref);

// The photo the scroll hero shows for a game (same choice as gameMedia() in js/app.js):
// heroImage (or that video's cover picture), else the first photo, else the first video's cover.
function heroPhoto(g) {
  const media = Array.isArray(g.media) ? g.media : [];
  const asImage = (ref, pool) => {
    if (!isPhotoRef(ref)) return null;
    return pool.find((m) => m && m.type === "image" && m.src === ref) || { src: ref };
  };
  if (g.heroImage) {
    const video = media.find((m) => m && m.type === "video" && m.src === g.heroImage);
    const pick = video ? asImage(video.poster, []) : asImage(g.heroImage, media);
    if (pick) return pick;
  }
  const photo = media.find((m) => m && m.type === "image" && isPhotoRef(m.src));
  if (photo) return photo;
  const video = media.find((m) => m && m.type === "video" && isPhotoRef(m.poster));
  return video ? { src: video.poster } : null;
}

const HERO_FIRST_SIZES = "(min-width: 760px) 34vw, 60vw";
const isNum = (n) => typeof n === "number" && Number.isFinite(n);

// The same srcset the page gives a photo (js/app.js FE.img): the small copy (long side 1280 px)
// and the full photo, each labelled with its real width.
function srcsetFor(m) {
  if (!m.thumb || !isPhotoRef(m.thumb) || m.src.endsWith(".svg")) return "";
  const known = isNum(m.w) && isNum(m.h) && m.w > 0 && m.h > 0;
  const tw = known ? Math.round(m.w * Math.min(1, 1280 / Math.max(m.w, m.h))) : 720;
  const w = isNum(m.w) && m.w > 0 ? Math.round(m.w) : 1600;
  return tw < w ? `/${m.thumb} ${tw}w, /${m.src} ${w}w` : `/${m.src} ${w}w`;
}

// The first photo of the scroll hero, so the browser can start loading it early.
// It must ask for exactly what the hero's first <img> asks for (same srcset and sizes).
function heroPreload(view) {
  // Same order as the hero: its own list first, then every other game (the hero shows them all)
  const heroIds = (view.settings && view.settings.hero && Array.isArray(view.settings.hero.games)) ? view.settings.hero.games : [];
  const ids = heroIds.concat((view.games || []).map((g) => g && g.id));
  for (const id of ids) {
    const g = (view.games || []).find((x) => x.id === id);
    if (!g || g.visible === false) continue;
    const m = heroPhoto(g);
    if (!m) return "";
    const set = srcsetFor(m);
    return set
      ? `<link rel="preload" as="image" href="/${escapeHtml(m.src)}" imagesrcset="${escapeHtml(set)}" imagesizes="${HERO_FIRST_SIZES}" fetchpriority="high">`
      : `<link rel="preload" as="image" href="/${escapeHtml(m.src)}" fetchpriority="high">`;
  }
  return "";
}

// Replaces what's between <!-- NAME:START --> and <!-- NAME:END --> (markers are kept).
// Uses plain slicing (not String.replace) so "$" in the content can't cause surprises.
function replaceBlock(html, name, content) {
  const start = `<!-- ${name}:START -->`;
  const end = `<!-- ${name}:END -->`;
  const i = html.indexOf(start);
  const j = i < 0 ? -1 : html.indexOf(end, i + start.length);
  if (i < 0 || j < 0) {
    console.error(`index.html is missing the ${name} markers`);
    return html;
  }
  return `${html.slice(0, i + start.length)}\n  ${content}\n  ${html.slice(j)}`;
}

// Contact links for visitors without JavaScript, from the saved contact details.
function noJsContact(settings) {
  const a = escapeHtml;
  const c = (settings && settings.contact) || {};
  const addr = c.address || {};
  const lines = [];
  if (addr.en || addr.ar) {
    lines.push(`<p>${a(addr.en || "")}${addr.en && addr.ar ? " · " : ""}${addr.ar ? `<span lang="ar" dir="rtl">${a(addr.ar)}</span>` : ""}</p>`);
  }
  if (/^\+?\d{6,15}$/.test(c.phone || "")) lines.push(`<p><a href="tel:${a(c.phone)}" dir="ltr">${a(c.phoneDisplay || c.phone)}</a></p>`);
  if (/^\d{6,15}$/.test(c.whatsapp || "")) lines.push(`<p><a href="https://wa.me/${a(c.whatsapp)}">WhatsApp · <span lang="ar">واتساب</span></a></p>`);
  if (/^[A-Za-z0-9._]{1,30}$/.test(c.instagram || "")) lines.push(`<p><a href="https://ig.me/m/${a(c.instagram)}">Instagram · <span lang="ar">إنستغرام</span></a></p>`);
  if (/^[A-Za-z0-9._]{1,30}$/.test(c.tiktok || "")) lines.push(`<p><a href="https://www.tiktok.com/@${a(c.tiktok)}">TikTok · <span lang="ar">تيك توك</span></a></p>`);
  if (/^https:\/\/(www\.|m\.|web\.)?(facebook\.com|fb\.com)\/[^\s"'<>]+$/i.test(c.facebook || "")) lines.push(`<p><a href="${a(c.facebook)}">Facebook · <span lang="ar">فيسبوك</span></a></p>`);
  return lines.join("\n        ");
}

// Puts content right after the viewport line (falls back to right after <head>). The hero photo
// preload must come after the viewport line, or phones think the screen is 980 px wide and
// download the big photo too.
function insertAfterHead(html, content) {
  const vp = /<meta\s+name="viewport"[^>]*>/i.exec(html);
  if (vp) {
    const at = vp.index + vp[0].length;
    return `${html.slice(0, at)}\n  ${content}${html.slice(at)}`;
  }
  const m = /<head\b[^>]*>/i.exec(html);
  if (!m) return html;
  const at = m.index + m[0].length;
  return `${html.slice(0, at)}\n  ${content}${html.slice(at)}`;
}

export function publicCsp(nonce, turnstile, local) {
  const ts = "https://challenges.cloudflare.com";
  const parts = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}'${turnstile ? ` ${ts}` : ""}`,
    `frame-src ${turnstile ? ts : "'none'"}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src https://fonts.gstatic.com",
    "img-src 'self' data: blob:",
    "media-src 'self'",
    "connect-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ];
  // Not on this computer's http:// test server, where it would break loading files.
  if (!local) parts.push("upgrade-insecure-requests");
  return parts.join("; ");
}

// Turns the address into what the page should show: home, a game, or a party package.
function readId(segment) {
  try {
    return decodeURIComponent(segment).trim().toLowerCase();
  } catch {
    return "";
  }
}

export function routeFor(pathname) {
  let m = /^\/g\/([^/]+)\/?$/.exec(pathname);
  if (m) return { kind: "game", id: readId(m[1]) };
  m = /^\/party\/([^/]+)\/?$/.exec(pathname);
  if (m) return { kind: "party", id: readId(m[1]) };
  if (pathname === "/" || pathname === "/index.html") return { kind: "home" };
  if (pathname === "/games" || pathname === "/games/") return { kind: "games" };
  return null;
}

// GET /, /index.html, /g/<id>, /party/<id>, /games (all games: the same page template, marked data-fe-page="games")
export async function renderPage(request, env, route) {
  const url = new URL(request.url);
  const origin = publicOrigin(url);
  const local = isLocalHost(url);

  // 1. The page template (index.html from the static files).
  let template = null;
  try {
    const res = await env.ASSETS.fetch(new Request(new URL("/", url), { method: "GET" }));
    if (res.status === 200) template = await res.text();
    else if (res.body) await res.body.cancel();
  } catch (err) {
    console.error("Couldn't load index.html", String(err && err.message));
  }
  if (!template || !/<head\b/i.test(template)) {
    return plainPage(503, "Fresheye", "The website is being updated. Please try again in a minute.", { "Retry-After": "60" });
  }

  // 2. The content: from D1 when it's ready, otherwise the page keeps using data/*.js.
  let data = null;
  try {
    data = await loadSiteData(env, origin);
  } catch (err) {
    console.error("Couldn't load content from D1", String(err && (err.stack || err.message)));
  }
  const view = data || defaultSiteData(origin);
  const nonce = makeNonce();

  // 3. Fill in the template.
  let html = template.replace(/<script\b/gi, `<script nonce="${nonce}"`);
  html = replaceBlock(html, "FE:META", metaHtml(pageMeta(view, route, origin)));
  html = replaceBlock(html, "FE:NOJS", noJsContact(view.settings));
  if (data) {
    html = replaceBlock(html, "FE:DATA", `<script nonce="${nonce}">window.FRESHEYE_DATA = ${safeJson(data)};</script>`);
  }
  // The games page doesn't show the scroll hero, so it doesn't preload its photo
  const preload = route.kind === "games" ? "" : heroPreload(view);
  html = insertAfterHead(html, `<base href="/">${preload ? `\n  ${preload}` : ""}`);
  if (route.kind === "games") html = html.replace(/<html\b/i, '<html data-fe-page="games"');

  const turnstile = !!(data && data.reviewForm && data.reviewForm.enabled);
  return new Response(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-cache",
      "Content-Security-Policy": publicCsp(nonce, turnstile, local),
    },
  });
}

// ---------- sitemap.xml and robots.txt ----------
function xml(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

export async function renderSitemap(request, env) {
  const url = new URL(request.url);
  const origin = publicOrigin(url);
  let data = null;
  try {
    data = await loadSiteData(env, origin);
  } catch (err) {
    console.error("sitemap: D1 failed", String(err && err.message));
  }
  const view = data || defaultSiteData(origin);
  const urls = [`${origin}/`, `${origin}/games`];
  for (const g of view.games || []) if (g && typeof g.id === "string") urls.push(`${origin}/g/${encodeURIComponent(g.id)}`);
  for (const p of view.packages || []) if (p && typeof p.id === "string") urls.push(`${origin}/party/${encodeURIComponent(p.id)}`);
  const body =
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    urls.map((u) => `  <url><loc>${xml(u)}</loc></url>`).join("\n") +
    "\n</urlset>\n";
  return new Response(body, {
    headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" },
  });
}

export function renderRobots(request) {
  const origin = publicOrigin(new URL(request.url));
  const body = `User-agent: *\nDisallow: /admin\nDisallow: /api/admin\n\nSitemap: ${origin}/sitemap.xml\n`;
  return new Response(body, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" },
  });
}
