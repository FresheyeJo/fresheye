// Small shared helpers: JSON answers, friendly errors, security headers, reading request bodies.

// An error whose message is safe to show to the visitor.
export class HttpError extends Error {
  constructor(status, message, extra) {
    super(message);
    this.status = status;
    this.expose = true;
    this.extra = extra || null;
  }
}

// Headers added to EVERY answer the Worker sends.
export const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "DENY",
  "Strict-Transport-Security": "max-age=31536000",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  "Cross-Origin-Opener-Policy": "same-origin",
};

// Content Security Policy for the admin page (no inline scripts or styles).
export const ADMIN_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; " +
  "media-src 'self' blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; " +
  "form-action 'self'; object-src 'none'";

// Copies a response and adds the security headers (asset responses can't be changed in place).
export function withSecurityHeaders(response, isHead) {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) headers.set(name, value);
  // "no-transform" stops Cloudflare from adding its own scripts (such as its visitor analytics)
  // to our pages: the site promises no tracking and no analytics.
  if (/^text\/html/i.test(headers.get("Content-Type") || "")) {
    const cc = headers.get("Cache-Control");
    if (!/no-transform/i.test(cc || "")) headers.set("Cache-Control", cc ? `${cc}, no-transform` : "no-transform");
  }
  const noBody = isHead || response.status === 204 || response.status === 304;
  return new Response(noBody ? null : response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

// A JSON answer: { ok: true, ...data }.
export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify({ ok: true, ...data }), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...headers,
    },
  });
}

// A JSON error answer: { ok: false, error: "friendly sentence", ... }.
export function jsonError(status, error, extra = {}, headers = {}) {
  return new Response(JSON.stringify({ ok: false, error, ...extra }), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...headers,
    },
  });
}

// Escapes text so it is safe inside HTML text and attribute values.
export function escapeHtml(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// A fresh random value for the Content Security Policy "nonce".
export function makeNonce() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

// A tiny plain HTML page (used for "admin isn't switched on yet", sign-in and error pages).
export function plainPage(status, title, message, extraHeaders = {}) {
  const nonce = makeNonce();
  const html =
    '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta name="robots" content="noindex">' +
    `<title>${escapeHtml(title)}</title>` +
    `<style nonce="${nonce}">body{font:16px/1.5 system-ui,sans-serif;background:#07060D;color:#fff;` +
    "margin:0;display:grid;place-items:center;min-height:100vh;padding:1rem}" +
    "main{max-width:32rem;text-align:center}h1{font-size:1.5rem;color:#7FE0FF}a{color:#F28CF3}</style>" +
    `</head><body><main><h1>${escapeHtml(title)}</h1><p>${escapeHtml(message)}</p>` +
    '<p><a href="/">Go to the website</a></p></main></body></html>';
  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Security-Policy":
        `default-src 'none'; style-src 'nonce-${nonce}'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`,
      "X-Robots-Tag": "noindex",
      ...extraHeaders,
    },
  });
}

// Reads a JSON request body, refusing anything bigger than maxBytes (default 2 MB).
export async function readJson(request, maxBytes = 2 * 1024 * 1024) {
  const declared = request.headers.get("Content-Length");
  if (declared && Number(declared) > maxBytes) {
    throw new HttpError(413, "That's too much data to save at once.");
  }
  if (!request.body) throw new HttpError(400, "The request was empty.");
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      try { await reader.cancel(); } catch { /* ignore */ }
      throw new HttpError(413, "That's too much data to save at once.");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) { bytes.set(c, offset); offset += c.byteLength; }
  let text;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new HttpError(400, "The request wasn't readable text.");
  }
  if (!text.trim()) throw new HttpError(400, "The request was empty.");
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, "The request wasn't valid JSON.");
  }
}

// Today's date (YYYY-MM-DD) in Amman, Jordan.
export function ammanDate(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Amman",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

// Is this request coming to the local test server on this computer?
export function isLocalHost(url) {
  const host = url.hostname;
  return host === "127.0.0.1" || host === "localhost";
}
