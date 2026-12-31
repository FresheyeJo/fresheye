// Photos and videos stored in R2: uploading, serving (with video seeking) and cleaning up.
import { HttpError, jsonError } from "./http.js";
import { UPLOADED_RE } from "./validate.js";

const MB = 1024 * 1024;
export const IMAGE_LIMIT = 10 * MB;
export const VIDEO_LIMIT = 60 * MB;

const CONTENT_TYPES = { jpg: "image/jpeg", png: "image/png", webp: "image/webp", mp4: "video/mp4" };
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";
const PUBLIC_NAME_RE = new RegExp(`^${UUID}\\.(jpg|png|webp|mp4)$`);
const PENDING_NAME_RE = new RegExp(`^${UUID}\\.jpg$`);

// MP4-family "brands" that are really still photos (HEIC/AVIF), not video.
// iPhone .mov files (brand "qt  ") are accepted: with H.264 they play like MP4. The admin page refuses HEVC.
const NOT_MP4_BRANDS = new Set(["heic", "heix", "hevc", "hevx", "heim", "heis", "mif1", "msf1", "avif", "avis"]);

function ascii(bytes, start, length) {
  let s = "";
  for (let i = start; i < start + length && i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return s;
}

// Looks at the first bytes of a file to find out what it really is (never trusts the name).
export function sniff(bytes) {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpg";
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) return "png";
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP") return "webp";
  if (bytes.length >= 12 && ascii(bytes, 4, 4) === "ftyp") {
    const brand = ascii(bytes, 8, 4);
    if (NOT_MP4_BRANDS.has(brand)) return null;
    return "mp4";
  }
  return null;
}

// POST /api/admin/upload?kind=image|video  (raw file in the body)
export async function handleUpload(request, env, url) {
  if (!env.MEDIA) throw new HttpError(503, "Photo storage isn't connected yet.");
  const kind = url.searchParams.get("kind");
  if (kind !== "image" && kind !== "video") throw new HttpError(400, "Please say whether this is a photo or a video.");
  const limit = kind === "image" ? IMAGE_LIMIT : VIDEO_LIMIT;
  const tooBig = kind === "image" ? "Photos can be at most 10 MB." : "Videos can be at most 60 MB.";
  const declared = request.headers.get("Content-Length");
  if (!declared) throw new HttpError(411, "The upload didn't say how big the file is. Please try again.");
  if (!/^\d+$/.test(declared) || Number(declared) > limit) throw new HttpError(413, tooBig);
  const buffer = await request.arrayBuffer();
  if (buffer.byteLength === 0) throw new HttpError(400, "The file is empty.");
  if (buffer.byteLength > limit) throw new HttpError(413, tooBig);
  const bytes = new Uint8Array(buffer);
  const ext = sniff(bytes);
  const okForKind = kind === "image" ? ["jpg", "png", "webp"].includes(ext) : ext === "mp4";
  if (!okForKind) {
    throw new HttpError(
      415,
      kind === "image" ? "That file type isn't supported. Please use a JPG, PNG or WebP photo." : "That video type isn't supported. Please use an MP4 video.",
    );
  }
  const key = `media/${crypto.randomUUID()}.${ext}`;
  await env.MEDIA.put(key, buffer, {
    httpMetadata: { contentType: CONTENT_TYPES[ext], cacheControl: "public, max-age=31536000, immutable" },
  });
  return { key, type: kind, contentType: CONTENT_TYPES[ext], size: buffer.byteLength };
}

// Reads "Range: bytes=…". Returns null (whole file), or { start, end } inside the file, or "bad".
function parseRange(header, size) {
  if (!header) return null;
  const m = /^\s*bytes\s*=\s*(\d*)\s*-\s*(\d*)\s*$/i.exec(header);
  if (!m) return null; // several ranges or odd formats: send the whole file
  if (m[1] === "" && m[2] === "") return null;
  if (m[1] === "") {
    const suffix = Number(m[2]);
    if (suffix === 0 || size === 0) return "bad";
    return { start: Math.max(0, size - suffix), end: size - 1 };
  }
  const start = Number(m[1]);
  if (start >= size) return "bad";
  let end = m[2] === "" ? size - 1 : Number(m[2]);
  if (end < start) return null;
  if (end >= size) end = size - 1;
  return { start, end };
}

function mediaHeaders(obj, ext, cacheControl) {
  const headers = new Headers();
  headers.set("Content-Type", (obj.httpMetadata && obj.httpMetadata.contentType) || CONTENT_TYPES[ext] || "application/octet-stream");
  headers.set("Cache-Control", cacheControl);
  headers.set("Accept-Ranges", "bytes");
  headers.set("ETag", obj.httpEtag);
  headers.set("Content-Security-Policy", "default-src 'none'; img-src 'self'; media-src 'self'");
  headers.set("Cross-Origin-Resource-Policy", "same-site");
  return headers;
}

function etagMatches(request, etag) {
  const inm = request.headers.get("If-None-Match");
  if (!inm || !etag) return false;
  return inm.split(",").some((t) => t.trim().replace(/^W\//, "") === etag || t.trim() === "*");
}

// Sends one stored file, supporting Range requests (needed for videos on iPhone).
async function serveObject(request, env, key, ext, cacheControl) {
  if (!env.MEDIA) return new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  const rangeHeader = request.headers.get("Range");
  if (!rangeHeader) {
    const obj = await env.MEDIA.get(key);
    if (!obj) return new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
    const headers = mediaHeaders(obj, ext, cacheControl);
    if (etagMatches(request, obj.httpEtag)) {
      if (obj.body) obj.body.cancel();
      return new Response(null, { status: 304, headers });
    }
    headers.set("Content-Length", String(obj.size));
    return new Response(obj.body, { status: 200, headers });
  }
  const head = await env.MEDIA.head(key);
  if (!head) return new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
  const range = parseRange(rangeHeader, head.size);
  if (range === "bad") {
    const headers = mediaHeaders(head, ext, cacheControl);
    headers.set("Content-Range", `bytes */${head.size}`);
    return new Response(null, { status: 416, headers });
  }
  if (range === null) {
    const obj = await env.MEDIA.get(key);
    if (!obj) return new Response("Not found", { status: 404 });
    const headers = mediaHeaders(obj, ext, cacheControl);
    headers.set("Content-Length", String(obj.size));
    return new Response(obj.body, { status: 200, headers });
  }
  const length = range.end - range.start + 1;
  const obj = await env.MEDIA.get(key, { range: { offset: range.start, length } });
  if (!obj) return new Response("Not found", { status: 404 });
  const headers = mediaHeaders(obj, ext, cacheControl);
  headers.set("Content-Range", `bytes ${range.start}-${range.end}/${obj.size}`);
  headers.set("Content-Length", String(length));
  return new Response(obj.body, { status: 206, headers });
}

// GET /media/<uuid>.<ext>  (public)
export async function servePublicMedia(request, env, name) {
  if (!PUBLIC_NAME_RE.test(name)) {
    return new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
  const ext = name.slice(name.lastIndexOf(".") + 1);
  return serveObject(request, env, `media/${name}`, ext, "public, max-age=31536000, immutable");
}

// GET /api/admin/pending/<uuid>.jpg  (admin only; photos waiting for approval)
export async function servePendingMedia(request, env, name) {
  if (!PENDING_NAME_RE.test(name)) return jsonError(404, "That photo doesn't exist.");
  return serveObject(request, env, `pending/${name}`, "jpg", "private, no-store");
}

// ---------- Cleaning up files nobody uses any more ----------
// Finds every "media/…" path inside any value (item, settings, …).
export function collectMediaRefs(value, out = new Set()) {
  if (typeof value === "string") {
    if (UPLOADED_RE.test(value)) out.add(value);
  } else if (Array.isArray(value)) {
    for (const v of value) collectMediaRefs(v, out);
  } else if (value && typeof value === "object") {
    for (const v of Object.values(value)) collectMediaRefs(v, out);
  }
  return out;
}

// Deletes candidate files from R2 if no game, package, review or setting still uses them.
// Call AFTER the database change is saved. Errors are logged, never shown.
export async function deleteUnusedMedia(env, db, candidates) {
  try {
    const keys = [...candidates].filter((k) => UPLOADED_RE.test(k));
    if (!keys.length || !env.MEDIA) return [];
    const [games, packages, reviews, settings] = await db.batch([
      db.prepare("SELECT data FROM games"),
      db.prepare("SELECT data FROM packages"),
      db.prepare("SELECT data FROM reviews"),
      db.prepare("SELECT value AS data FROM settings"),
    ]);
    const used = new Set();
    for (const res of [games, packages, reviews, settings]) {
      for (const row of res.results || []) {
        // Cheap text search first, so we only parse rows that mention a candidate.
        if (keys.some((k) => row.data.includes(k))) {
          try {
            collectMediaRefs(JSON.parse(row.data), used);
          } catch { /* ignore broken rows */ }
        }
      }
    }
    const unused = keys.filter((k) => !used.has(k));
    if (unused.length) await env.MEDIA.delete(unused);
    return unused;
  } catch (err) {
    console.error("Media cleanup failed", String(err && err.message));
    return [];
  }
}
