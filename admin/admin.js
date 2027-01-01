/* Fresheye admin page. Only the owner can open it (Cloudflare Access checks the sign-in first).
   Plain JavaScript, no libraries. The page is built with h() and textContent, never innerHTML,
   so text typed by anyone can never turn into code.

   1. Settings and small helpers      6. Lists you can reorder (drag or arrow buttons)
   2. Talking to the website (API)    7. Photos and videos
   3. Messages and dialogs            8. The tabs: Games, Packages, Reviews, Hours, Site & texts
   4. Unsaved changes                 9. Start-up */
(function () {
  "use strict";

  /* ================= 1. Settings and small helpers ================= */

  const PLACEHOLDER = "/images/placeholder.svg";
  const LANGS = ["en", "ar"];
  const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  const DAY_NAMES = { sun: "Sunday", mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday" };
  const CATEGORIES = [["vr", "VR"], ["laser-tag", "Laser Tag"], ["interactive", "Interactive"], ["arcade", "Arcade"]];
  const GAME_BADGES = [["new", "New"], ["popular", "Most popular"], ["closed", "Temporarily closed"], ["soon", "Coming soon"]];
  const PACKAGE_BADGES = [["popular", "Most popular"], ["new", "New"]];
  const SOURCES = [["google", "Google"], ["instagram", "Instagram"], ["site", "This website"]];
  const TRUST_ICONS = [["shield", "Shield (safety)"], ["parking", "Parking sign"], ["star", "Star"], ["cake", "Birthday cake"], ["vr", "VR headset"], ["bolt", "Lightning bolt"]];
  const SECTION_LINKS = [["#hero", "Games (the scroll hero)"], ["#parties", "Birthday parties"], ["#planner", "Party planner"], ["#hours", "Opening hours"], ["#reviews", "Reviews"], ["#book", "How to book"], ["#faq", "Questions (FAQ)"], ["#contact", "Contact"]];
  const PRICE_MODES = [["single", "One price"], ["options", "Several options"], ["range", "From – to"], ["ask", "No price (\"Ask us\")"]];
  const MAX_VIDEO = 60 * 1024 * 1024;
  const MAX_PHOTO_FILE = 60 * 1024 * 1024;
  const UP = "\u2191", DOWN = "\u2193", LEFT = "\u25C0\uFE0E", RIGHT = "\u25B6\uFE0E", CROSS = "\u2715";

  // Everything loaded from the website lives here.
  const S = {
    initialised: false, defaults: {}, saved: {}, settings: {},
    games: [], packages: [], reviews: [], submissions: [], reviewFormReady: false,
  };
  const V = {}; // parts of the page that need repainting when data changes

  const $ = (sel, root) => (root || document).querySelector(sel);

  // h("button", {class: "btn", text: "Save", on: {click: fn}}, [children]) builds one element.
  function h(tag, attrs, children) {
    const el = document.createElement(tag);
    let value, ref;
    if (attrs) {
      for (const k of Object.keys(attrs)) {
        const v = attrs[k];
        if (v === null || v === undefined || v === false) continue;
        if (k === "class") el.className = Array.isArray(v) ? v.filter(Boolean).join(" ") : v;
        else if (k === "text") el.textContent = String(v);
        else if (k === "on") { for (const ev of Object.keys(v)) el.addEventListener(ev, v[ev]); }
        else if (k === "value") value = v;
        else if (k === "ref") ref = v;
        else if (k === "checked") el.checked = true;
        else if (k === "disabled") el.disabled = true;
        else if (k === "hidden") el.hidden = true;
        else if (k === "href" || k === "src") { const u = safeUrl(v); if (u) el.setAttribute(k, u); }
        else if (k === "style" || k.slice(0, 2) === "on") continue; // never: blocked by the security rules
        else el.setAttribute(k, v === true ? "" : String(v));
      }
    }
    addKids(el, children);
    if (value !== undefined) el.value = value;
    // Screen readers hear that a link opens a new tab (the ↗ sign shows it on screen).
    if (tag === "a" && el.target === "_blank" && !el.hasAttribute("aria-label") && el.textContent.trim() && !/new tab/i.test(el.textContent)) el.setAttribute("aria-label", el.textContent.trim() + " (opens in a new tab)");
    if (ref) ref(el);
    return el;
  }
  function addKids(el, kids) {
    if (kids === null || kids === undefined || kids === false) return;
    if (Array.isArray(kids)) { for (const k of kids) addKids(el, k); return; }
    el.appendChild(kids instanceof Node ? kids : document.createTextNode(String(kids)));
  }
  // Only same-site paths, https links, and in-page pictures are ever put into href/src.
  function safeUrl(u) {
    u = String(u == null ? "" : u).trim();
    if (/[\u0000-\u0020\u007f\\]/.test(u)) return "";
    if (/^\/(?!\/)/.test(u) || u.charAt(0) === "#" || /^https:\/\/[^\s]+$/i.test(u) || /^blob:/.test(u) || /^data:image\/(png|jpeg|webp);/.test(u)) return u;
    return "";
  }

  const clone = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const arr = (x) => (Array.isArray(x) ? x : []);
  const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
  function L(x) { return (x && (x.en || x.ar)) || ""; }
  function l10n(x) { return { en: x && typeof x.en === "string" ? x.en : "", ar: x && typeof x.ar === "string" ? x.ar : "" }; }
  function debounce(fn, ms) { let t; return function () { clearTimeout(t); const a = arguments; t = setTimeout(() => fn.apply(null, a), ms); }; }
  let uidN = 0;
  const nextId = (p) => (p || "f") + "-" + (++uidN);
  function excerpt(s, n) { s = String(s || "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1) + "…" : s; }
  function guessLang(text) {
    const s = String(text || "");
    const ar = (s.match(/[\u0600-\u06FF]/g) || []).length, la = (s.match(/[A-Za-z]/g) || []).length;
    return ar > la ? "ar" : "en";
  }
  function slugify(s) {
    return String(s || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50).replace(/-+$/, "");
  }
  function uniqueId(base, taken) { base = base || "item"; let id = base, n = 2; while (taken.has(id)) id = base + "-" + n++; taken.add(id); return id; }
  function toWestern(s) { return String(s == null ? "" : s).replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x6F0)); }

  // Phone numbers. The website keeps them as digits with Jordan's 962 (962799070409, the same rule as
  // the Worker). "079 907 0409", "+962 79…" and "00962…" are all fine to type. "" = doesn't look right.
  function normWhatsapp(v) {
    let s = toWestern(v).replace(/[^\d+]/g, "");
    if (s.charAt(0) === "+") s = s.slice(1);
    else if (s.slice(0, 2) === "00") s = s.slice(2);
    else if (s.slice(0, 2) === "07") s = "962" + s.slice(1);
    else if (/^7\d{8}$/.test(s)) s = "962" + s;
    s = s.replace(/\D/g, "");
    return /^\d{8,15}$/.test(s) ? s : "";
  }
  // Shows a number the way people in Jordan write it: 962799070409 → "079 907 0409".
  function localPhone(v) {
    const d = normWhatsapp(v);
    if (!d) return String(v == null ? "" : v).trim();
    if (/^9627\d{8}$/.test(d)) { const s = "0" + d.slice(3); return s.slice(0, 3) + " " + s.slice(3, 6) + " " + s.slice(6); }
    if (/^962[2-6]\d{7}$/.test(d)) { const s = "0" + d.slice(3); return s.slice(0, 2) + " " + s.slice(2, 5) + " " + s.slice(5); }
    return "+" + d;
  }

  // Prices: "4" → 4, "0.5" → 0.5, "" → null (= "Ask us"), anything else → NaN (shown as a mistake).
  function parseAmount(s) {
    s = toWestern(s).trim().replace("\u066B", ".").replace(",", ".");
    if (s === "") return null;
    if (!/^\d{1,4}(\.\d{1,2})?$/.test(s)) return NaN;
    const n = Number(s);
    return n <= 1000 ? n : NaN;
  }
  const fmtAmount = (n) => (n === null || n === undefined || Number.isNaN(n) ? "" : String(Math.round(n * 100) / 100));
  const badAmount = (n) => n !== null && n !== undefined && !(typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1000);
  function priceSummary(prices) {
    prices = arr(prices);
    if (!prices.length) return "Ask us (no price)";
    return prices.map((p) => {
      const lab = L(p.label);
      const amt = p.amount == null ? "Ask us" : p.max != null ? fmtAmount(p.amount) + "–" + fmtAmount(p.max) + " JOD" : fmtAmount(p.amount) + " JOD";
      return lab ? lab + ": " + amt : amt;
    }).join(" · ");
  }

  // Times are "HH:MM" in Amman time. "24:00" = midnight, "26:00" = 2 AM the next morning.
  function toMin(t) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(t || ""));
    if (!m || +m[2] > 59 || +m[1] > 47) return null;
    return +m[1] * 60 + +m[2];
  }
  function fromMin(n) { return String(Math.floor(n / 60)).padStart(2, "0") + ":" + String(n % 60).padStart(2, "0"); }
  function clock(mins) {
    const mm = ((mins % 1440) + 1440) % 1440;
    const hh = Math.floor(mm / 60), mi = mm % 60;
    let h12 = hh % 12; if (h12 === 0) h12 = 12;
    return h12 + ":" + String(mi).padStart(2, "0") + " " + (hh < 12 ? "AM" : "PM");
  }
  function fmtTime(t) {
    const m = toMin(t);
    if (m === null) return String(t || "");
    if (m === 1440) return "12:00 AM (midnight)";
    return clock(m) + (m > 1440 ? " (next morning)" : "");
  }
  const fmtRange = (r) => fmtTime(r.open) + " – " + fmtTime(r.close);

  // Today's date and time in Amman, whatever time zone this phone or computer uses.
  function ammanNow() {
    const f = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Amman", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    const p = {};
    for (const x of f.formatToParts(new Date())) p[x.type] = x.value;
    return { date: p.year + "-" + p.month + "-" + p.day, minutes: (Number(p.hour) % 24) * 60 + Number(p.minute) };
  }
  function addDays(dateStr, n) { const d = new Date(dateStr + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function dayKeyOf(dateStr) { return DAYS[new Date(dateStr + "T12:00:00Z").getUTCDay()]; }
  function fmtDate(dateStr, opts) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || ""))) return String(dateStr || "");
    return new Intl.DateTimeFormat("en-GB", Object.assign({ timeZone: "UTC", weekday: "short", day: "numeric", month: "short", year: "numeric" }, opts || {})).format(new Date(dateStr + "T12:00:00Z"));
  }
  function fmtWhen(x) {
    const d = new Date(x);
    if (Number.isNaN(d.getTime())) return "";
    return new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Amman", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }).format(d);
  }

  // Media paths (CONTRACTS §3). Anything else shows the placeholder picture.
  const RE_UPLOAD = /^media\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp|mp4)$/;
  const RE_STATIC = /^(images|videos)\/[a-z0-9][a-z0-9._/-]{0,150}\.(jpg|png|webp|svg|mp4)$/;
  const RE_ROOT = /^[a-z0-9][a-z0-9._-]{0,60}\.(svg|png|ico|jpg)$/;
  const RE_PENDING = /^pending\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$/;
  function mediaUrl(ref) {
    if (typeof ref !== "string" || ref.indexOf("..") >= 0 || ref.indexOf("//") >= 0) return PLACEHOLDER;
    if (RE_UPLOAD.test(ref) || RE_STATIC.test(ref) || RE_ROOT.test(ref)) return "/" + ref;
    if (RE_PENDING.test(ref)) return "/api/admin/" + ref;
    return PLACEHOLDER;
  }
  // The small picture for a photo or video (used for lists).
  function mediaPicRef(m) { return m ? (m.type === "video" ? m.poster || m.thumb : m.thumb || m.src) : null; }
  function cardPicRef(media) {
    media = arr(media);
    const img = media.find((m) => m.type === "image");
    return mediaPicRef(img || media[0]);
  }
  function pic(ref, alt, cls) {
    const img = h("img", { class: cls || "pic", alt: alt || "", loading: "lazy", decoding: "async" });
    img.addEventListener("error", () => { if (!img.dataset.failed) { img.dataset.failed = "1"; img.src = PLACEHOLDER; } });
    img.src = mediaUrl(ref);
    return img;
  }

  /* ================= 2. Talking to the website (API) ================= */

  const EXPIRED_MSG = "Your sign-in has expired. Please sign in again.";
  class ApiError extends Error {
    constructor(message, extra) { super(message); this.name = "ApiError"; if (extra) Object.assign(this, extra); }
  }
  function friendlyStatus(s) {
    if (s === 403) return "The website refused this change. Please reload the page and try again.";
    if (s === 404) return "That item wasn't found. It may have been deleted. Please reload the page.";
    if (s === 409) return "This already exists or was changed. Please reload the page and try again.";
    if (s === 413) return "This is too big to save. Try fewer or smaller items.";
    if (s === 415) return "This kind of file can't be used. Please choose a JPG or PNG photo, or an MP4 video.";
    if (s === 429) return "Too many tries. Please wait a minute and try again.";
    if (s === 503) return "The website isn't ready for this yet. Please try again later.";
    if (s >= 500) return "The website had a problem (error " + s + "). Please try again in a moment.";
    return "Something went wrong (error " + s + "). Please try again.";
  }
  // Every call: same-site cookies only, and redirects are NOT followed. Cloudflare Access answers an
  // expired sign-in with a redirect, which we notice and turn into the "Sign in again" banner.
  async function api(method, path, body) {
    const opts = { method, credentials: "same-origin", redirect: "manual", cache: "no-store", headers: { Accept: "application/json" } };
    if (body !== undefined) { opts.headers["Content-Type"] = "application/json"; opts.body = JSON.stringify(body); }
    let res;
    try {
      res = await fetch(path, opts);
    } catch (e) {
      if (await sessionLooksExpired()) { showExpired(); throw new ApiError(EXPIRED_MSG, { expired: true }); }
      throw new ApiError("Couldn't reach the website. Check your internet connection and try again.", { network: true });
    }
    if (res.type === "opaqueredirect" || res.status === 401 || (res.status >= 300 && res.status < 400)) {
      let data = null;
      try { data = await res.json(); } catch (e) { /* not JSON */ }
      showExpired(data && data.error);
      throw new ApiError((data && data.error) || EXPIRED_MSG, { expired: true });
    }
    let data = null;
    try { data = await res.json(); } catch (e) { data = null; }
    if (data && data.signIn) { showExpired(data.error); throw new ApiError(data.error || EXPIRED_MSG, { expired: true }); }
    if (!res.ok || !data || data.ok === false) {
      // The database was never filled (or was emptied): show the "Copy my current website content" card again.
      if (data && data.needsImport && S.initialised) { S.initialised = false; setTimeout(renderApp, 0); }
      throw new ApiError((data && data.error) || friendlyStatus(res.status), { status: res.status, data, adminOff: !!(data && data.adminOff) });
    }
    hideExpired();
    return data;
  }
  async function sessionLooksExpired() {
    try {
      const r = await fetch("/api/admin/me", { credentials: "same-origin", redirect: "manual", cache: "no-store" });
      return r.type === "opaqueredirect" || r.status === 401 || (r.status >= 300 && r.status < 400);
    } catch (e) {
      return false; // no internet at all
    }
  }

  // Raw file upload with a progress bar. Returns {key, type, size}.
  function uploadBlob(blob, kind, contentType, onProgress) {
    return new Promise((resolve, reject) => {
      const url = "/api/admin/upload?kind=" + (kind === "video" ? "video" : "image");
      const xhr = new XMLHttpRequest();
      xhr.open("POST", url);
      xhr.setRequestHeader("Content-Type", contentType);
      xhr.setRequestHeader("Accept", "application/json");
      xhr.upload.addEventListener("progress", (e) => { if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total); });
      xhr.addEventListener("load", () => {
        let data = null;
        try { data = JSON.parse(xhr.responseText); } catch (e) { data = null; }
        let redirected = false;
        try { redirected = !!xhr.responseURL && new URL(xhr.responseURL).pathname !== "/api/admin/upload"; } catch (e) { redirected = true; }
        if (xhr.status === 401 || redirected || (data && data.signIn)) { showExpired(data && data.error); reject(new ApiError(EXPIRED_MSG, { expired: true })); return; }
        if (xhr.status >= 200 && xhr.status < 300 && data && data.ok !== false && data.key) { hideExpired(); resolve(data); return; }
        reject(new ApiError((data && data.error) || friendlyStatus(xhr.status), { status: xhr.status }));
      });
      xhr.addEventListener("error", async () => {
        if (await sessionLooksExpired()) { showExpired(); reject(new ApiError(EXPIRED_MSG, { expired: true })); }
        else reject(new ApiError("The upload stopped. Check your internet connection and try again."));
      });
      xhr.addEventListener("abort", () => reject(new ApiError("The upload was stopped.")));
      xhr.send(blob);
    });
  }
  // The server answers with "media/<uuid>.jpg"; that path is what we store.
  function keyRef(data) { const k = String((data && data.key) || "").replace(/^\/+/, ""); return k.indexOf("media/") === 0 ? k : "media/" + k; }

  async function loadState() {
    const st = await api("GET", "/api/admin/state");
    S.initialised = !!st.initialised;
    S.defaults = isObj(st.defaults) ? (isObj(st.defaults.settings) && !st.defaults.texts ? st.defaults.settings : st.defaults) : {};
    S.saved = isObj(st.saved) ? st.saved : {};
    S.settings = isObj(st.settings) ? st.settings : clone(S.defaults);
    S.games = arr(st.games);
    S.packages = arr(st.packages);
    S.reviews = arr(st.reviews);
    S.submissions = arr(st.submissions);
    S.reviewFormReady = !!st.reviewFormReady;
    normaliseSettings();
    return st;
  }
  // Loads fresh data from the website, but only replaces the parts asked for.
  async function refreshParts(parts) {
    const st = await api("GET", "/api/admin/state");
    for (const p of parts) {
      if (p === "settings") { if (isObj(st.settings)) S.settings = st.settings; if (isObj(st.saved)) S.saved = st.saved; }
      else if (p === "reviewFormReady") S.reviewFormReady = !!st.reviewFormReady;
      else S[p] = arr(st[p]);
    }
    normaliseSettings();
  }
  function normaliseSettings() {
    const s = isObj(S.settings) ? S.settings : (S.settings = {});
    for (const k of Object.keys(S.defaults || {})) if (s[k] === undefined) s[k] = clone(S.defaults[k]);
    s.features = Object.assign({ hidePrices: false, reviewForm: true, showReviews: true }, isObj(s.features) ? s.features : {});
    if (!isObj(s.hero)) s.hero = { games: [], final: {} };
    if (!Array.isArray(s.hero.games)) s.hero.games = [];
    if (!isObj(s.hero.final)) s.hero.final = {};
    if (!isObj(s.texts)) s.texts = {};
  }
  function applySettings(r, key) {
    if (r && isObj(r.settings)) S.settings = r.settings;
    else if (r && key && r.value !== undefined) S.settings[key] = r.value;
    if (key) { if (r && r.value !== undefined) S.saved[key] = r.value; else delete S.saved[key]; }
    normaliseSettings();
    paintPriceNotes();
  }
  function replaceItem(kind, item) {
    const list = S[kind];
    const i = list.findIndex((x) => x.id === item.id);
    if (i >= 0) list[i] = item; else list.push(item);
  }
  // The copy of an item we send back (the website keeps the order itself).
  function itemForSave(item) { const c = clone(item); delete c.position; return c; }
  const heroIds = () => arr(S.settings.hero && S.settings.hero.games);
  function gameName(id) { const g = S.games.find((x) => x.id === id); return g ? L(g.name) || id : id; }

  /* ================= 3. Messages and dialogs ================= */

  // A short message at the top. action (optional): {label, run} adds a button, for example "Undo".
  // Errors go into #alerts (read out at once by screen readers), everything else into #toasts.
  function toast(text, type, action) {
    const box = $(type === "error" ? "#alerts" : "#toasts") || $("#toasts");
    if (!box) return;
    // The red "Sign in again" bar already says this; don't repeat it in a message over the header.
    const banner = $("#banner");
    if (type === "error" && banner && !banner.hidden && (text === EXPIRED_MSG || /sign in again/i.test(String(text)))) return;
    // The same message again (for example "New order saved." after each move) replaces the old one.
    document.querySelectorAll(".toast").forEach((old) => { if (old.dataset.text === String(text)) old.remove(); });
    const t = h("div", { class: ["toast", "toast-" + (type || "info")], "data-text": String(text) }, [
      h("span", { class: "toast-text", text }),
      action ? h("button", { type: "button", class: "btn btn-small toast-act", text: action.label, on: { click: () => { t.remove(); action.run(); } } }) : null,
      h("button", { type: "button", class: "toast-x", "aria-label": "Close this message", text: CROSS, on: { click: () => t.remove() } }),
    ]);
    box.appendChild(t);
    setTimeout(() => t.remove(), type === "error" ? 12000 : action ? 9000 : 4000);
    const all = document.querySelectorAll(".toast");
    for (let i = 0; i < all.length - 3; i++) all[i].remove();
  }

  // ask({title, text, ok, cancel, danger}) → Promise<true|false>, using a proper pop-up window.
  function ask(o) {
    return new Promise((resolve) => {
      const texts = Array.isArray(o.text) ? o.text : o.text ? [o.text] : [];
      if (typeof HTMLDialogElement !== "function") { resolve(window.confirm([o.title].concat(texts).join("\n\n"))); return; }
      const titleId = nextId("dlg");
      const d = h("dialog", { class: "dialog", "aria-labelledby": titleId });
      let done = false;
      const close = (v) => { if (done) return; done = true; try { d.close(); } catch (e) { /* already closed */ } d.remove(); resolve(v); };
      const cancelBtn = h("button", { type: "button", class: "btn", text: o.cancel || "Cancel", on: { click: () => close(false) } });
      const okBtn = h("button", { type: "button", class: ["btn", o.danger ? "btn-danger" : "btn-primary"], text: o.ok || "OK", on: { click: () => close(true) } });
      addKids(d, [
        h("h2", { id: titleId, class: "dialog-title", text: o.title }),
        texts.map((t) => h("p", { class: "dialog-text", text: t })),
        h("div", { class: "dialog-actions" }, o.alert ? [okBtn] : [cancelBtn, okBtn]),
      ]);
      d.addEventListener("cancel", (e) => { e.preventDefault(); close(false); });
      document.body.appendChild(d);
      d.showModal();
      (o.danger || o.alert ? cancelBtn.isConnected ? cancelBtn : okBtn : okBtn).focus();
    });
  }

  function showExpired(serverMsg) {
    const b = $("#banner");
    if (!b) return;
    const msg = serverMsg && !/sign in again/i.test(serverMsg) ? serverMsg : "Your sign-in has expired.";
    b.replaceChildren();
    addKids(b, [
      h("p", { class: "banner-text" }, [h("strong", { text: msg }), " Sign in again to keep working."]),
      h("div", { class: "banner-actions" }, [
        h("button", { type: "button", class: "btn btn-primary", text: "Sign in again", on: { click: () => { location.assign("/admin/"); } } }),
        h("a", { class: "btn", href: "/admin/", target: "_blank", rel: "noopener", text: "Sign in in a new tab" }),
      ]),
      Dirty.any() ? h("p", { class: "banner-note", text: "You have unsaved changes. To keep them: sign in in a new tab, come back to this tab, and press Save again." }) : null,
    ]);
    b.hidden = false;
  }
  function hideExpired() { const b = $("#banner"); if (b && !b.hidden) { b.hidden = true; b.replaceChildren(); } }

  /* ================= 4. Unsaved changes ================= */

  // bar = the Save bar of that part, so the "Unsaved" pill at the top can take the owner there.
  const Dirty = {
    map: new Map(),
    turn: 0,
    set(id, label, tab, bar) { this.map.set(id, { label, tab, bar }); this.paint(); },
    clear(id) { if (this.map.delete(id)) this.paint(); },
    reset() { this.map.clear(); this.paint(); },
    any() { return this.map.size > 0; },
    inTab(tab) { for (const v of this.map.values()) if (v.tab === tab) return true; return false; },
    paint() {
      const el = $("#dirty");
      if (el) {
        const labels = Array.from(this.map.values()).map((v) => v.label);
        el.hidden = !labels.length;
        el.replaceChildren();
        if (labels.length) addKids(el, [h("span", { class: "dirty-text", text: "Unsaved: " + labels.join(", ") }), h("span", { class: "dirty-go", text: "Go to Save \u203A" })]);
        el.title = labels.length > 1 ? "Press again to go to the next part with unsaved changes" : "";
      }
      paintTabs();
    },
    // Opens the tab and part with unsaved changes and puts the keyboard on its Save button.
    // With several, each press goes to the next one (the open tab first).
    go() {
      const list = Array.from(this.map.values()).filter((v) => v.bar);
      if (!list.length) return;
      list.sort((a, b) => (b.tab === currentTab) - (a.tab === currentTab));
      const v = list[this.turn++ % list.length];
      showTab(v.tab);
      revealEl(v.bar);
      v.bar.scrollIntoView({ block: "nearest" });
      const saveB = v.bar.querySelector(".btn-save");
      if (saveB) saveB.focus({ preventScroll: true });
      v.bar.classList.remove("flash");
      void v.bar.offsetWidth; // restart the glow
      v.bar.classList.add("flash");
    },
  };
  window.addEventListener("beforeunload", (e) => { if (Dirty.any()) { e.preventDefault(); e.returnValue = ""; } });
  // Parts of a tab that are hidden behind a chip (for example Site & texts → FAQ) know how to show
  // themselves: el.revealMe(). This opens every hidden part around el.
  function revealEl(el) {
    for (let a = el; a && a !== document.body; a = a.parentElement) if (a.hidden && a.revealMe) a.revealMe();
  }

  /* ================= 5. Form building blocks ================= */

  function btn(text, onClick, cls, attrs) {
    const a = Object.assign({ type: "button", text, on: { click: onClick } }, attrs || {});
    a.class = ["btn", cls, attrs && attrs.class];
    return h("button", a);
  }
  function iconBtn(symbol, label, onClick, attrs) {
    const a = Object.assign({ type: "button", "aria-label": label, title: label, on: { click: onClick } }, attrs || {});
    a.class = ["btn", "icon-btn", attrs && attrs.class];
    return h("button", a, symbol);
  }
  function dragHandle(label) {
    return h("span", { class: "handle", "data-drag": "", "aria-hidden": "true", title: label || "Drag to move" });
  }
  function tag(text, cls) { return h("span", { class: ["tag", cls], text }); }
  function stars(n) {
    n = Math.max(0, Math.min(5, Math.round(Number(n) || 0)));
    return h("span", { class: "stars", role: "img", "aria-label": n + " out of 5 stars", text: "★".repeat(n) + "☆".repeat(5 - n) });
  }
  function card(title, intro, body, cls) {
    return h("section", { class: ["card", cls] }, [
      title ? h("h2", { class: "card-title", text: title }) : null,
      intro ? h("p", { class: "card-intro", text: intro }) : null,
      body,
    ]);
  }
  function subTitle(text, hint) {
    return [h("h3", { class: "sub-title", text }), hint ? h("p", { class: "hint", text: hint }) : null];
  }
  function notice(text, kind) { return h("p", { class: ["notice", "notice-" + (kind || "info")], text }); }

  // One text box. o: {value, onInput(value, el), max, multiline, rows, dir, lang, placeholder, type, inputmode, cls}
  function input(o) {
    o = o || {};
    const el = o.multiline ? h("textarea", { class: ["input", o.cls], rows: o.rows || 3 }) : h("input", { class: ["input", o.cls], type: o.type || "text" });
    el.id = nextId("i");
    if (o.max) el.maxLength = o.max;
    if (o.dir) el.dir = o.dir;
    if (o.lang) el.lang = o.lang;
    if (o.placeholder) el.placeholder = o.placeholder;
    if (o.inputmode) el.inputMode = o.inputmode;
    if (o.min !== undefined) el.min = o.min;
    if (o.maxValue !== undefined) el.max = o.maxValue;
    if (o.step !== undefined) el.step = o.step;
    el.setAttribute("autocomplete", "off");
    if (o.spellcheck === false) el.spellcheck = false;
    el.value = o.value == null ? "" : String(o.value);
    if (o.onInput) el.addEventListener("input", () => o.onInput(el.value, el));
    return el;
  }
  // Label + hint + control (the control can be a box that contains the input).
  function field(label, control, o) {
    o = o || {};
    const target = control.matches && control.matches("input,select,textarea") ? control : control.querySelector && control.querySelector("input,select,textarea");
    const hintId = o.hint ? nextId("h") : null;
    if (hintId && target) target.setAttribute("aria-describedby", hintId);
    return h("div", { class: ["field", o.cls] }, [
      h("label", { class: "label", for: target ? target.id : null, text: label }),
      o.hint ? h("p", { class: "hint", id: hintId, text: o.hint }) : null,
      control,
    ]);
  }
  function withCount(el, max) {
    const c = h("span", { class: "count", "aria-hidden": "true" });
    const upd = () => { c.textContent = el.value.length + " / " + max; c.classList.toggle("count-near", el.value.length >= max * 0.9); };
    el.addEventListener("input", upd);
    upd();
    return h("div", { class: "with-count" }, [el, c]);
  }
  function textField(label, value, onValue, o) {
    o = o || {};
    const el = input(Object.assign({}, o, { value, onInput: (v) => onValue(v) }));
    return field(label, o.max ? withCount(el, o.max) : el, { hint: o.hint, cls: o.cls });
  }
  // English + Arabic side by side (stacked on a phone). Writes into obj[key] = {en, ar}.
  function l10nField(label, obj, key, o) {
    o = o || {};
    const v = (obj[key] = l10n(obj[key]));
    const cols = LANGS.map((lang) => {
      const el = input({
        value: v[lang], max: o.max, multiline: o.multiline, rows: o.rows, lang, dir: lang === "ar" ? "rtl" : "ltr",
        placeholder: (o.placeholder && o.placeholder[lang]) || (lang === "ar" ? "Empty = shows the English" : ""),
        onInput: (val) => { v[lang] = val; if (o.onChange) o.onChange(lang, val); },
      });
      return h("div", { class: "l10n-col" }, [
        h("label", { class: "lang-tag", for: el.id, text: lang === "en" ? "English" : "Arabic · عربي" }),
        o.max ? withCount(el, o.max) : el,
      ]);
    });
    return h("fieldset", { class: ["field", "l10n", o.cls] }, [
      h("legend", { class: "label", text: label }),
      o.hint ? h("p", { class: "hint", text: o.hint }) : null,
      h("div", { class: "l10n-row" }, cols),
    ]);
  }
  function select(options, value, onChange, attrs) {
    const s = h("select", Object.assign({ class: "input" }, attrs || {}), options.map(([v, t]) => h("option", { value: v, text: t })));
    s.id = s.id || nextId("s");
    s.value = value == null ? "" : value;
    s.addEventListener("change", () => onChange(s.value));
    return s;
  }
  function checkbox(label, checked, onChange, hint) {
    const id = nextId("c");
    const inp = h("input", { type: "checkbox", id, class: "check", checked: !!checked });
    inp.addEventListener("change", () => onChange(inp.checked, inp));
    return h("div", { class: "check-row" }, [inp, h("label", { for: id, class: "check-label" }, [label, hint ? h("span", { class: "hint", text: hint }) : null])]);
  }
  function switchRow(label, checked, onChange, hint) {
    const id = nextId("sw");
    const inp = h("input", { type: "checkbox", role: "switch", id, class: "switch", checked: !!checked });
    let hintEl = null;
    if (hint) { hintEl = h("p", { class: "hint", id: id + "-h", text: hint }); inp.setAttribute("aria-describedby", id + "-h"); }
    inp.addEventListener("change", () => onChange(inp.checked, inp));
    return h("div", { class: "switch-row" }, [h("div", { class: "switch-line" }, [inp, h("label", { for: id, class: "switch-label", text: label })]), hintEl]);
  }
  function amountInput(value, onValue, placeholder) {
    const el = input({ value: fmtAmount(value), inputmode: "decimal", cls: "input-num", placeholder: placeholder || "" });
    el.addEventListener("input", () => {
      const n = parseAmount(el.value);
      el.setAttribute("aria-invalid", Number.isNaN(n) ? "true" : "false");
      onValue(n);
    });
    return el;
  }
  function wholeInput(value, onValue, min, max) {
    const el = input({ value: value == null ? "" : String(value), type: "number", inputmode: "numeric", cls: "input-num", min, maxValue: max, step: 1 });
    el.addEventListener("input", () => {
      const s = toWestern(el.value).trim();
      const n = /^\d+$/.test(s) ? Number(s) : NaN;
      el.setAttribute("aria-invalid", Number.isNaN(n) || n < min || n > max ? "true" : "false");
      onValue(n);
    });
    return el;
  }
  function dateInput(value, onValue) {
    const el = input({ type: "date", value: value || "", cls: "input-date" });
    el.addEventListener("change", () => onValue(el.value));
    el.addEventListener("input", () => onValue(el.value));
    return el;
  }
  // Five star buttons. Keyboard: Tab reaches the chosen star, the arrow keys change it.
  function starInput(value, onChange) {
    const wrap = h("div", { class: "star-input", role: "radiogroup", "aria-label": "Stars" });
    let cur = value || 5;
    const pickStar = (n, focus) => { cur = Math.max(1, Math.min(5, n)); paint(); onChange(cur); if (focus) btns[cur - 1].focus(); };
    const keys = (e) => {
      const k = e.key;
      const n = k === "ArrowRight" || k === "ArrowUp" ? cur + 1 : k === "ArrowLeft" || k === "ArrowDown" ? cur - 1 : k === "Home" ? 1 : k === "End" ? 5 : 0;
      if (!n) return;
      e.preventDefault();
      pickStar(n, true);
    };
    const btns = [1, 2, 3, 4, 5].map((n) => h("button", {
      type: "button", class: "star-btn", role: "radio", "aria-label": n + (n === 1 ? " star" : " stars"),
      on: { click: () => pickStar(n), keydown: keys },
    }, "★"));
    function paint() { btns.forEach((b, i) => { b.classList.toggle("on", i < cur); b.setAttribute("aria-checked", String(i + 1 === cur)); b.tabIndex = i + 1 === cur ? 0 : -1; }); }
    paint();
    addKids(wrap, btns);
    return wrap;
  }
  // A Save bar: [Save] [Undo changes] + a status text.
  function saveBar(o) {
    const status = h("span", { class: "save-status", role: "status" });
    const saveText = o.saveText || "Save changes";
    const saveB = btn(saveText, () => o.onSave(), "btn-primary btn-save");
    const undoB = o.onUndo ? btn("Undo changes", () => o.onUndo(), "btn-ghost") : null;
    if (undoB) undoB.hidden = true;
    const el = h("div", { class: ["save-bar", o.cls] }, [saveB, undoB, o.extra || null, status]);
    return {
      el,
      dirty(on) {
        el.classList.toggle("is-dirty", on);
        if (undoB) undoB.hidden = !on;
        if (on) { status.textContent = "Unsaved changes"; status.className = "save-status st-dirty"; }
        else if (status.classList.contains("st-dirty")) { status.textContent = ""; status.className = "save-status"; }
      },
      busy(on) { saveB.disabled = on; saveB.textContent = on ? "Saving…" : saveText; },
      saved(text) { status.textContent = text || "Saved ✓"; status.className = "save-status st-ok"; },
      error(text) { status.textContent = text; status.className = "save-status st-err"; },
    };
  }

  // A settings box that saves one top-level settings key with PUT /api/admin/settings/<key>.
  // o: {key, tab, title, intro, build(draft, mark, ctx), validate?, prepare?, beforeSave?, onRebuild?, onSaved?, empty}
  const CANCEL = { cancelled: true };
  function settingsSection(o) {
    const id = "settings:" + o.key;
    let draft = null, dirty = false, busy = false;
    const body = h("div", { class: "card-body" });
    const resetB = o.allowReset === false ? null : btn("Reset to starting content", reset, "btn-ghost btn-small");
    // The Save bar stays at the bottom of the screen while this box is on screen.
    // "Reset" sits just below it (not in the sticky bar), away from Save.
    const bar = saveBar({ onSave: save, onUndo: undo, saveText: o.saveText, cls: "save-sticky" });
    const el = h("section", { class: ["card", o.cls], id: "sec-" + o.key }, [
      h("h2", { class: "card-title", text: o.title }),
      o.intro ? h("p", { class: "card-intro", text: o.intro }) : null,
      body, bar.el,
      resetB ? h("div", { class: "card-foot" }, resetB) : null,
    ]);
    const ctx = { refresh: paintBody, get draft() { return draft; }, mark };
    function mark() { if (dirty) return; dirty = true; Dirty.set(id, o.title, o.tab, bar.el); bar.dirty(true); }
    function current() {
      const v = S.settings[o.key];
      const base = v !== undefined ? v : S.defaults[o.key] !== undefined ? S.defaults[o.key] : o.empty;
      return clone(base === undefined ? (o.empty === undefined ? {} : o.empty) : base);
    }
    function paintBody() { body.replaceChildren(); addKids(body, o.build(draft, mark, ctx)); }
    function rebuild() {
      draft = current();
      dirty = false; Dirty.clear(id); bar.dirty(false);
      if (o.onRebuild) o.onRebuild();
      paintBody();
    }
    async function save() {
      if (busy) return;
      const problem = o.validate ? await o.validate(draft, ctx) : null;
      if (problem === CANCEL) return;
      if (problem) { bar.error(problem); toast(problem, "error"); return; }
      busy = true; bar.busy(true);
      try {
        if (o.beforeSave) await o.beforeSave(draft);
        const value = o.prepare ? o.prepare(clone(draft)) : clone(draft);
        const r = await api("PUT", "/api/admin/settings/" + encodeURIComponent(o.key), { value });
        applySettings(r, o.key);
        rebuild();
        bar.saved();
        toast(o.title + ": saved. The website shows it now.", "ok");
        if (o.onSaved) o.onSaved();
      } catch (e) {
        bar.error(e.message);
        toast(e.message, "error");
      } finally {
        busy = false; bar.busy(false);
      }
    }
    async function undo() {
      if (!dirty) return;
      if (!(await ask({ title: "Undo your changes?", text: "This puts back what was last saved.", ok: "Undo changes" }))) return;
      rebuild();
    }
    async function reset() {
      const ok = await ask({
        title: "Reset \"" + o.title + "\"?",
        text: ["This puts back the starting content that came with the website, for this part only.", "Your own changes here will be lost."],
        ok: "Reset", danger: true,
      });
      if (!ok) return;
      try {
        const r = await api("DELETE", "/api/admin/settings/" + encodeURIComponent(o.key));
        applySettings(r, o.key);
        rebuild();
        toast(o.title + ": back to the starting content.", "ok");
        if (o.onSaved) o.onSaved();
      } catch (e) { toast(e.message, "error"); }
    }
    rebuild();
    return { el, rebuild, mark, isDirty: () => dirty, get draft() { return draft; }, ctx };
  }

  /* ================= 6. Lists you can reorder (drag or arrow buttons) ================= */

  // Lets the owner drag items by their ⠿ handle (mouse, finger or pen). Calls onMove(from, to).
  function sortable(container, onMove) {
    container.addEventListener("pointerdown", (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      const handle = e.target.closest && e.target.closest("[data-drag]");
      if (!handle || !container.contains(handle)) return;
      const item = handle.closest("[data-sort-item]");
      if (!item || item.parentElement !== container) return;
      const items = Array.from(container.children).filter((c) => c.hasAttribute("data-sort-item"));
      if (items.length < 2) return;
      e.preventDefault();
      const from = items.indexOf(item);
      const sx = window.scrollX, sy = window.scrollY;
      const centers = items.map((it) => { const r = it.getBoundingClientRect(); return { x: r.left + r.width / 2 + sx, y: r.top + r.height / 2 + sy }; });
      const start = { x: e.clientX + sx, y: e.clientY + sy };
      let to = from, last = { x: e.clientX, y: e.clientY }, raf = 0;
      try { handle.setPointerCapture(e.pointerId); } catch (err) { /* old browser */ }
      item.classList.add("dragging");
      document.body.classList.add("is-dragging");
      function update() {
        const px = last.x + window.scrollX, py = last.y + window.scrollY;
        item.style.transform = "translate(" + (px - start.x) + "px," + (py - start.y) + "px)";
        let best = from, bestD = Infinity;
        centers.forEach((c, i) => { const d = (c.x - px) * (c.x - px) + (c.y - py) * (c.y - py); if (d < bestD) { bestD = d; best = i; } });
        if (best !== to) {
          if (items[to]) items[to].classList.remove("drop-target");
          to = best;
          if (to !== from) items[to].classList.add("drop-target");
        }
      }
      function tick() {
        raf = 0;
        const edge = 80, y = last.y;
        let dy = 0;
        if (y < edge) dy = -Math.ceil((edge - y) / 5);
        else if (y > window.innerHeight - edge) dy = Math.ceil((y - (window.innerHeight - edge)) / 5);
        if (dy) { window.scrollBy(0, dy); update(); raf = requestAnimationFrame(tick); }
      }
      function onMoveEv(ev) { last = { x: ev.clientX, y: ev.clientY }; update(); if (!raf) raf = requestAnimationFrame(tick); }
      function end(cancelled) {
        handle.removeEventListener("pointermove", onMoveEv);
        handle.removeEventListener("pointerup", onUp);
        handle.removeEventListener("pointercancel", onCancel);
        handle.removeEventListener("lostpointercapture", onCancel);
        if (raf) cancelAnimationFrame(raf);
        item.classList.remove("dragging");
        item.style.transform = "";
        document.body.classList.remove("is-dragging");
        items.forEach((it) => it.classList.remove("drop-target"));
        if (!cancelled && to !== from) onMove(from, to);
      }
      function onUp() { end(false); }
      function onCancel() { end(to === from); }
      handle.addEventListener("pointermove", onMoveEv);
      handle.addEventListener("pointerup", onUp);
      handle.addEventListener("pointercancel", onCancel);
      handle.addEventListener("lostpointercapture", onCancel);
    });
  }
  // After a move with the arrow buttons, keep the keyboard focus on the moved item.
  function focusIn(container, idx, act) {
    const row = container.querySelector('[data-idx="' + idx + '"]');
    if (!row) return;
    const t = (act && row.querySelector('[data-act="' + act + '"]:not(:disabled)')) || row.querySelector("button:not(:disabled)");
    if (t) t.focus();
  }
  function moveIn(list, from, to) { const [x] = list.splice(from, 1); list.splice(to, 0, x); }

  // A list inside a form (FAQ, rules, price options…): add, remove, reorder. Changes are saved with the form.
  // o: {items, renderItem(item, index, repaint), makeItem(), addText, itemName, onChange(), max, emptyText}
  function listEditor(o) {
    const items = o.items;
    const list = h("ol", { class: "list-rows" });
    const addB = btn(o.addText || "+ Add", () => {
      if (o.max && items.length >= o.max) { toast("You can have up to " + o.max + " here.", "error"); return; }
      items.push(o.makeItem());
      o.onChange();
      paint(items.length - 1, "first");
    }, "btn-add");
    function move(from, to, act) {
      if (to < 0 || to >= items.length || from === to) return;
      moveIn(items, from, to);
      o.onChange();
      paint(to, act);
    }
    function paint(focusIdx, act) {
      list.replaceChildren();
      const name = o.itemName || "item";
      items.forEach((it, i) => {
        list.appendChild(h("li", { class: "list-row", "data-sort-item": "", "data-idx": i }, [
          h("div", { class: "row-tools" }, [
            dragHandle(),
            iconBtn(UP, "Move " + name + " " + (i + 1) + " up", () => move(i, i - 1, "up"), { disabled: i === 0, "data-act": "up" }),
            iconBtn(DOWN, "Move " + name + " " + (i + 1) + " down", () => move(i, i + 1, "down"), { disabled: i === items.length - 1, "data-act": "down" }),
            iconBtn(CROSS, "Remove " + name + " " + (i + 1), () => {
              items.splice(i, 1);
              o.onChange();
              paint(Math.min(i, items.length - 1), "remove");
            }, { class: "icon-danger", "data-act": "remove" }),
          ]),
          h("div", { class: "row-body" }, o.renderItem(it, i, () => paint())),
        ]));
      });
      if (!items.length) list.appendChild(h("li", { class: "list-empty", text: o.emptyText || "Nothing here yet." }));
      if (focusIdx !== undefined && focusIdx >= 0) {
        if (act === "first") { const row = list.children[focusIdx]; const t = row && row.querySelector(".row-body input, .row-body textarea, .row-body select"); if (t) t.focus(); }
        else focusIn(list, focusIdx, act);
      }
    }
    sortable(list, (from, to) => move(from, to));
    paint();
    return h("div", { class: "list-ed" }, [list, addB]);
  }

  // The list of games / packages / reviews. Order, hide/show and delete are saved straight away.
  // o: {kind, noun, nameOf, info, thumbOf, onEdit, deleteText, afterDelete, afterChange, emptyText}
  function itemList(o) {
    const ul = h("ul", { class: "items" });
    sortable(ul, (from, to) => reorder(from, to));
    function paint(focusIdx, act) {
      const list = S[o.kind];
      ul.replaceChildren();
      if (!list.length) { ul.appendChild(h("li", { class: "items-empty", text: o.emptyText || "Nothing here yet." })); return; }
      list.forEach((it, i) => ul.appendChild(row(it, i, list.length)));
      if (focusIdx !== undefined) focusIn(ul, focusIdx, act);
    }
    function row(it, i, n) {
      const name = o.nameOf(it);
      const hidden = it.visible === false;
      return h("li", { class: ["item", hidden && "is-hidden"], "data-sort-item": "", "data-idx": i }, [
        dragHandle(),
        o.thumbOf ? thumbFor(o.thumbOf(it)) : null,
        h("div", { class: "item-info" }, o.info(it)),
        h("div", { class: "item-actions" }, [
          btn("Edit", () => o.onEdit(it), "btn-primary btn-small", { "aria-label": "Edit " + name }),
          btn(hidden ? "Show" : "Hide", () => toggleVisible(it, i), "btn-small", { "data-act": "vis", "aria-label": (hidden ? "Show " : "Hide ") + name }),
          iconBtn(UP, "Move " + name + " up", () => reorder(i, i - 1, "up"), { disabled: i === 0, "data-act": "up" }),
          iconBtn(DOWN, "Move " + name + " down", () => reorder(i, i + 1, "down"), { disabled: i === n - 1, "data-act": "down" }),
          btn("Delete", () => del(it), "btn-danger-ghost btn-small", { "aria-label": "Delete " + name }),
        ]),
      ]);
    }
    async function reorder(from, to, act) {
      const list = S[o.kind];
      if (to < 0 || to >= list.length || from === to) return;
      const before = list.slice();
      moveIn(list, from, to);
      paint(to, act);
      try {
        await api("POST", "/api/admin/" + o.kind + "/reorder", { ids: S[o.kind].map((x) => x.id) });
        toast("New order saved.", "ok");
        if (o.afterReorder) o.afterReorder(from, to);
      } catch (e) {
        S[o.kind] = before;
        paint();
        toast(e.message, "error");
      }
    }
    async function toggleVisible(it, i) {
      const item = itemForSave(it);
      item.visible = it.visible === false;
      try {
        const r = await api("PUT", "/api/admin/" + o.kind + "/" + encodeURIComponent(it.id), { item });
        replaceItem(o.kind, r.item || item);
        paint(i, "vis");
        toast(cap(o.nameOf(it)) + (item.visible ? " is now shown on the website." : " is now hidden from the website."), "ok");
        if (o.afterChange) o.afterChange();
      } catch (e) { toast(e.message, "error"); }
    }
    async function del(it) {
      const ok = await ask({ title: "Delete " + o.nameOf(it) + "?", text: [o.deleteText ? o.deleteText(it) : "", "This can't be undone. Tip: use Hide if you might want it back later."].filter(Boolean), ok: "Delete", danger: true });
      if (!ok) return;
      try {
        await api("DELETE", "/api/admin/" + o.kind + "/" + encodeURIComponent(it.id));
        S[o.kind] = S[o.kind].filter((x) => x.id !== it.id);
        paint();
        toast(cap(o.nameOf(it)) + " was deleted.", "ok");
        if (o.afterDelete) o.afterDelete(it);
        if (o.afterChange) o.afterChange();
      } catch (e) { toast(e.message, "error"); }
    }
    // false = no picture box at all; null = placeholder picture.
    // thumbOf may return a picture ref, false (an empty box) or {letter} (a round first letter, for reviews without a photo).
    function thumbFor(ref) {
      if (ref && typeof ref === "object") return h("span", { class: "item-thumb item-thumb-letter", "aria-hidden": "true", text: ref.letter || "?" });
      return ref === false ? h("span", { class: "item-thumb item-thumb-empty", "aria-hidden": "true" }) : pic(ref, "", "item-thumb");
    }
    return { el: ul, paint };
  }

  // Shows either the list or one item's editor. Leaving an editor with unsaved changes asks first.
  function editorHost(listView, editorView) {
    let ed = null;
    const host = {
      isOpen: () => !!ed,
      async open(make) {
        if (ed && !(await host.leave())) return false;
        ed = make();
        editorView.replaceChildren(ed.el);
        listView.hidden = true;
        editorView.hidden = false;
        window.scrollTo(0, 0);
        if (ed.focus) ed.focus();
        return true;
      },
      swap(make) { if (ed && ed.dispose) ed.dispose(); ed = make(); editorView.replaceChildren(ed.el); },
      async leave(force) {
        if (!ed) return true;
        if (!force && ed.isDirty() && !(await ask({ title: "Leave without saving?", text: "Your changes here will be lost.", ok: "Leave without saving", cancel: "Stay here", danger: true }))) return false;
        if (ed.dispose) ed.dispose();
        ed = null;
        editorView.replaceChildren();
        editorView.hidden = true;
        listView.hidden = false;
        return true;
      },
    };
    return host;
  }
  // Small helper used by the game / package / review editors to track unsaved changes.
  function editorDirty(id, label, tab, bar) {
    let dirty = false;
    return {
      mark() { if (dirty) return; dirty = true; Dirty.set(id, label, tab, bar.el); bar.dirty(true); },
      clean() { dirty = false; Dirty.clear(id); bar.dirty(false); },
      isDirty: () => dirty,
    };
  }

  /* ================= 7. Photos and videos ================= */

  const HEIC_MSG = "This photo is in HEIC format, which this browser can't open. Please choose a JPG or PNG photo. On iPhone you can set Settings → Camera → Formats → \"Most Compatible\", or open this page in Safari, which can read HEIC photos.";
  const NOT_PHOTO_MSG = "This picture couldn't be opened. Please choose a JPG or PNG photo.";
  const HEVC_MSG = "This video is in HEVC (\"High Efficiency\") format, which many phones and browsers can't play. Please use an H.264 (\"Most Compatible\") video. On iPhone: Settings → Camera → Formats → choose \"Most Compatible\", then record the video again. For a video you already have: when you pick it, tap \"Options\" at the top and choose \"Most Compatible\" if you see it, or send the video to yourself on WhatsApp and upload that copy.";
  const NOT_MP4_MSG = "Please choose an MP4 video (H.264). Other video types can't be played on every phone.";
  const CANT_PLAY_MSG = "This video can't be played in this browser, so many visitors couldn't play it either. Please export it as MP4 (H.264, \"Most Compatible\") and try again.";
  const OTHER_CODEC_MSG = "This video uses a format that many phones can't play. Please export it as MP4 with H.264 (\"Most Compatible\") and try again.";

  const isHeic = (f) => /heic|heif/i.test(f.type) || /\.(heic|heif)$/i.test(f.name || "");
  const isSvg = (f) => /svg/i.test(f.type) || /\.svg$/i.test(f.name || "");
  const isVideoFile = (f) => /^video\//i.test(f.type) || /\.(mp4|m4v|mov)$/i.test(f.name || "");
  const isImageFile = (f) => /^image\//i.test(f.type) || /\.(jpe?g|png|webp|gif|heic|heif|svg|avif|bmp)$/i.test(f.name || "");

  // Opens a photo file. Uses createImageBitmap (fast), or an <img> as a fallback (Safari reads HEIC this way).
  async function decodeImage(file) {
    if (window.createImageBitmap && !isSvg(file)) {
      try {
        const bmp = await createImageBitmap(file);
        return { src: bmp, w: bmp.width, h: bmp.height, close: () => { if (bmp.close) bmp.close(); } };
      } catch (e) { /* try the other way */ }
    }
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.decoding = "async";
      await new Promise((resolve, reject) => {
        img.addEventListener("load", resolve, { once: true });
        img.addEventListener("error", reject, { once: true });
        img.src = url;
      });
      let w = img.naturalWidth, hh = img.naturalHeight;
      if (!w || !hh) { if (!isSvg(file)) throw new Error("no size"); w = 1024; hh = 1024; }
      return { src: img, w, h: hh, close: () => URL.revokeObjectURL(url) };
    } catch (e) {
      URL.revokeObjectURL(url);
      throw new ApiError(isHeic(file) ? HEIC_MSG : NOT_PHOTO_MSG);
    }
  }
  // Draws a picture onto a canvas no bigger than max × max. bg fills transparent parts (JPEG has none).
  function drawScaled(source, sw, sh, max, bg, upscale) {
    let scale = max / Math.max(sw, sh);
    if (!upscale) scale = Math.min(1, scale);
    const w = Math.max(1, Math.round(sw * scale)), hh = Math.max(1, Math.round(sh * scale));
    const c = document.createElement("canvas");
    c.width = w; c.height = hh;
    const ctx = c.getContext("2d");
    if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, w, hh); }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source, 0, 0, w, hh);
    return c;
  }
  function canvasBlob(c, type, q) {
    return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new ApiError("The picture couldn't be prepared. Please try another one."))), type, q));
  }
  // Makes the photo smaller (longest side at most 1600 px, JPEG 0.82) plus a smaller copy with the
  // longest side at most 1280 px (JPEG 0.78) for cards and phones. Photos that are already 1280 px
  // or smaller use one file for both. Drawing it again on a canvas also removes the hidden
  // information in the file (EXIF, including GPS location).
  const SMALL_SIDE = 1280;
  async function preparePhoto(file, o) {
    o = o || {};
    const max = o.max || 1600;
    const png = o.format === "png";
    const type = png ? "image/png" : "image/jpeg";
    const bg = png ? null : "#07060D";
    const dec = await decodeImage(file);
    try {
      const big = drawScaled(dec.src, dec.w, dec.h, max, bg, isSvg(file));
      const main = await canvasBlob(big, type, 0.82);
      let thumb = null;
      if (o.thumb !== false && Math.max(big.width, big.height) > SMALL_SIDE) thumb = await canvasBlob(drawScaled(big, big.width, big.height, SMALL_SIDE, bg), type, 0.78);
      return { main, thumb, w: big.width, h: big.height, type };
    } finally { dec.close(); }
  }
  // Photo → uploaded media item {type:"image", src, thumb, w, h, poster:null, alt:null}.
  async function uploadPhoto(file, onProgress, say, o) {
    o = o || {};
    onProgress = onProgress || function () {};
    say = say || function () {};
    if (!isImageFile(file)) throw new ApiError("This file isn't a photo. Please choose a JPG or PNG photo.");
    if (file.size > MAX_PHOTO_FILE) throw new ApiError("This photo file is very big. Please choose a smaller one.");
    say("Making the photo smaller…");
    const p = await preparePhoto(file, o);
    say("Uploading…");
    const main = await uploadBlob(p.main, "image", p.type, (x) => onProgress(p.thumb ? x * 0.85 : x));
    let thumb = null;
    if (p.thumb) thumb = await uploadBlob(p.thumb, "image", p.type, (x) => onProgress(0.85 + x * 0.15));
    onProgress(1);
    const src = keyRef(main);
    return { type: "image", src, thumb: thumb ? keyRef(thumb) : o.thumb === false ? null : src, poster: null, w: p.w, h: p.h, alt: null };
  }

  // ---- Videos: check the format by reading the file's boxes (MP4 is made of "boxes") ----
  async function readBytes(file, start, len) { return new Uint8Array(await file.slice(start, start + len).arrayBuffer()); }
  const u32 = (b, p) => ((b[p] << 24) >>> 0) + (b[p + 1] << 16) + (b[p + 2] << 8) + b[p + 3];
  const ascii = (b, p, n) => { let s = ""; for (let i = 0; i < n; i++) s += String.fromCharCode(b[p + i]); return s; };
  function putAscii(b, p, s) { for (let i = 0; i < s.length; i++) b[p + i] = s.charCodeAt(i); }
  async function topBoxes(file) {
    const out = [];
    let off = 0;
    for (let n = 0; n < 2000 && off + 8 <= file.size; n++) {
      const hd = await readBytes(file, off, 16);
      let size = u32(hd, 0), hdr = 8;
      const type = ascii(hd, 4, 4);
      if (size === 1) { size = u32(hd, 8) * 4294967296 + u32(hd, 12); hdr = 16; }
      else if (size === 0) size = file.size - off;
      if (size < hdr) break;
      out.push({ type, start: off, size, hdr });
      off += size;
    }
    return out;
  }
  const BOX_CONTAINERS = new Set(["moov", "trak", "mdia", "minf", "stbl"]);
  // Finds the codec names (avc1 = H.264, hvc1/hev1 = HEVC…) and the metadata boxes that may hold a GPS location.
  function walkBoxes(b, start, end, parent, codecs, meta) {
    let p = start;
    while (p + 8 <= end) {
      let size = u32(b, p), hdr = 8;
      const type = ascii(b, p + 4, 4);
      if (size === 1) { if (p + 16 > end) break; size = u32(b, p + 8) * 4294967296 + u32(b, p + 12); hdr = 16; }
      else if (size === 0) size = end - p;
      if (size < hdr || p + size > end) break;
      if (type === "stsd" && p + hdr + 8 <= end) {
        const count = u32(b, p + hdr + 4);
        let q = p + hdr + 8;
        for (let i = 0; i < count && i < 16 && q + 8 <= p + size; i++) {
          const es = u32(b, q);
          codecs.add(ascii(b, q + 4, 4));
          if (es < 8) break;
          q += es;
        }
      } else if ((type === "udta" || type === "meta") && (parent === "moov" || parent === "trak")) {
        meta.push({ p, size, hdr });
      } else if (BOX_CONTAINERS.has(type)) {
        walkBoxes(b, p + hdr, p + size, type, codecs, meta);
      }
      p += size;
    }
  }
  // Checks a video and returns a cleaned copy ready to upload:
  // - refuses HEVC and other formats many phones can't play,
  // - iPhone ".MOV" files with H.264 are relabelled as MP4 (the inside is the same format),
  // - metadata boxes (they can contain the GPS location) are blanked out.
  async function prepareVideo(file) {
    if (file.size > MAX_VIDEO) throw new ApiError("This video is bigger than 60 MB. Please make it shorter or smaller (for example 1080p, under 1 minute) and try again.");
    if (file.size < 32) throw new ApiError(NOT_MP4_MSG);
    const head = await readBytes(file, 0, 64);
    if (ascii(head, 4, 4) !== "ftyp") throw new ApiError(NOT_MP4_MSG);
    const top = await topBoxes(file);
    const ftyp = top.find((x) => x.type === "ftyp");
    const moov = top.find((x) => x.type === "moov");
    const codecs = new Set();
    const meta = [];
    let moovBytes = null;
    if (moov && moov.size <= 48 * 1024 * 1024) {
      moovBytes = await readBytes(file, moov.start, moov.size);
      walkBoxes(moovBytes, moov.hdr, moov.size, "moov", codecs, meta);
    }
    const has = (list) => list.some((c) => codecs.has(c));
    if (!has(["avc1", "avc3"])) {
      if (has(["hvc1", "hev1", "dvh1", "dvhe"])) throw new ApiError(HEVC_MSG);
      if (has(["av01", "vp09", "vp08", "mp4v", "ap4h", "ap4x", "apch", "apcn", "apcs", "apco", "mjpa", "jpeg"])) throw new ApiError(OTHER_CODEC_MSG);
      if (moovBytes) throw new ApiError(NOT_MP4_MSG);
    }
    const patches = [];
    if (ftyp && ftyp.size <= 1024) {
      const fb = await readBytes(file, ftyp.start, ftyp.size);
      let changed = false;
      for (let p = ftyp.hdr; p + 4 <= ftyp.size; p += 4) {
        if (p === ftyp.hdr + 4) continue; // minor version number, not a name
        if (ascii(fb, p, 4) === "qt  ") { putAscii(fb, p, p === ftyp.hdr ? "mp42" : "isom"); changed = true; }
      }
      if (changed) patches.push({ at: ftyp.start, bytes: fb });
    }
    if (moovBytes && meta.length) {
      for (const m of meta) { putAscii(moovBytes, m.p + 4, "free"); moovBytes.fill(0, m.p + m.hdr, m.p + m.size); }
      patches.push({ at: moov.start, bytes: moovBytes });
    }
    if (!patches.length) return file;
    patches.sort((a, b) => a.at - b.at);
    const parts = [];
    let pos = 0;
    for (const p of patches) { parts.push(file.slice(pos, p.at), p.bytes); pos = p.at + p.bytes.length; }
    parts.push(file.slice(pos));
    return new Blob(parts, { type: "video/mp4" });
  }
  // Takes a picture from about 1 second into the video, to use as its cover.
  function captureFrame(blob) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob);
      const v = document.createElement("video");
      v.className = "offscreen";
      v.muted = true; v.defaultMuted = true; v.playsInline = true;
      v.setAttribute("muted", ""); v.setAttribute("playsinline", "");
      v.preload = "auto";
      let finished = false;
      const timer = setTimeout(() => finish(new Error("timeout")), 20000);
      function finish(err, val) {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        try { v.pause(); } catch (e) { /* ignore */ }
        v.removeAttribute("src");
        try { v.load(); } catch (e) { /* ignore */ }
        v.remove();
        URL.revokeObjectURL(url);
        if (err) reject(err); else resolve(val);
      }
      function grab() {
        if (finished) return;
        const w = v.videoWidth, hh = v.videoHeight;
        if (!w || !hh) { finish(new ApiError(CANT_PLAY_MSG)); return; }
        try { finish(null, { canvas: drawScaled(v, w, hh, 1600, "#07060D"), w, h: hh }); } catch (e) { finish(e); }
      }
      v.addEventListener("loadedmetadata", () => {
        const d = v.duration;
        const t = Number.isFinite(d) && d > 0 ? Math.min(1, d / 2) : 0.1;
        const p = v.play();
        if (p && p.then) p.then(() => v.pause()).catch(() => { /* fine: seeking still works */ });
        try { v.currentTime = t; } catch (e) { /* ignore */ }
      });
      v.addEventListener("seeked", () => {
        if (v.requestVideoFrameCallback) { v.requestVideoFrameCallback(() => grab()); setTimeout(grab, 1500); }
        else setTimeout(grab, 200);
      });
      v.addEventListener("error", () => finish(new ApiError(CANT_PLAY_MSG)));
      document.body.appendChild(v);
      v.src = url;
    });
  }
  // If the cover picture can't be taken, use a plain dark picture with a play sign.
  function fallbackPoster() {
    const c = document.createElement("canvas");
    c.width = 1280; c.height = 720;
    const ctx = c.getContext("2d");
    const g = ctx.createLinearGradient(0, 0, 1280, 720);
    g.addColorStop(0, "#0E0C18"); g.addColorStop(1, "#1D1936");
    ctx.fillStyle = g; ctx.fillRect(0, 0, 1280, 720);
    ctx.fillStyle = "#00BFFF";
    ctx.beginPath(); ctx.moveTo(580, 280); ctx.lineTo(720, 360); ctx.lineTo(580, 440); ctx.closePath(); ctx.fill();
    return c;
  }
  // Video → uploaded media item {type:"video", src, poster, thumb: poster, w, h}.
  async function uploadVideo(file, onProgress, say) {
    onProgress = onProgress || function () {};
    say = say || function () {};
    say("Checking the video…");
    const blob = await prepareVideo(file);
    say("Making a cover picture…");
    let frame = null;
    try { frame = await captureFrame(blob); } catch (e) { if (e instanceof ApiError) throw e; frame = null; }
    const posterBlob = await canvasBlob(frame ? frame.canvas : fallbackPoster(), "image/jpeg", 0.82);
    say("Uploading the cover picture…");
    const poster = keyRef(await uploadBlob(posterBlob, "image", "image/jpeg", (x) => onProgress(x * 0.04)));
    say("Uploading the video… (this can take a while)");
    const src = keyRef(await uploadBlob(blob, "video", "video/mp4", (x) => onProgress(0.04 + x * 0.96)));
    onProgress(1);
    return { type: "video", src, poster, thumb: poster, w: frame ? frame.w : null, h: frame ? frame.h : null, alt: null };
  }

  function fileInput(accept, multiple) {
    return h("input", { type: "file", accept, multiple: !!multiple, class: "visually-hidden", tabindex: "-1", "aria-hidden": "true" });
  }
  // One line in the upload list: file name, progress bar, what's happening.
  function uploadRow(queue, name) {
    const status = h("span", { class: "uq-status", text: "Waiting…" });
    const prog = h("progress", { class: "progress", max: "1", value: "0" });
    const li = h("li", { class: "uq" }, [h("span", { class: "uq-name", text: name }), status, prog]);
    queue.appendChild(li);
    return {
      progress: (x) => { prog.value = Math.max(0, Math.min(1, x)); },
      say: (t) => { status.textContent = t; },
      done: () => { status.textContent = "Done ✓"; li.classList.add("uq-ok"); prog.value = 1; setTimeout(() => li.remove(), 2500); },
      fail: (msg) => {
        li.classList.add("uq-err");
        prog.remove();
        status.textContent = msg;
        li.appendChild(btn("OK", () => li.remove(), "btn-small"));
      },
    };
  }

  // Photos and videos of one game or package: upload (several at once), remove, reorder.
  // Works on o.items (the editor's list). The first photo is the card photo.
  // o: {items, onChange(what, mediaItem), allowVideo, saveName (the editor's Save button text)}
  // o: {items, saveName, onChange(what, m), allowVideo, mainLabel ("Card photo"), makeMainText ("Make card photo"), emptyText}
  function mediaManager(o) {
    const items = o.items;
    const mainLabel = o.mainLabel || "Card photo";
    const allowVideo = o.allowVideo !== false;
    const saveName = "\"" + (o.saveName || "Save") + "\"";
    let doneOk = 0, doneFail = 0; // counts for the "upload finished" message
    const grid = h("ul", { class: "media-grid" });
    const queue = h("ul", { class: "upload-queue", "aria-live": "polite" });
    const inputEl = fileInput(allowVideo ? "image/*,video/mp4,video/quicktime,.heic,.heif,.mp4,.mov,.m4v" : "image/*,.heic,.heif", true);
    const addB = btn(allowVideo ? "+ Add photos or videos" : "+ Add photos", () => inputEl.click(), "btn-add");
    let busy = 0;
    inputEl.addEventListener("change", () => {
      const files = Array.from(inputEl.files || []);
      inputEl.value = "";
      if (files.length) handleFiles(files);
    });
    const wrap = h("div", { class: "media" }, [
      grid, queue, addB, inputEl,
      h("p", { class: "hint", text: allowVideo
        ? "Photos are made smaller automatically. Videos: MP4, up to 60 MB (about 1 minute). A cover picture is taken from the video automatically."
        : "Photos are made smaller automatically." }),
    ]);
    // Desktop: files can also be dropped onto this box.
    wrap.addEventListener("dragover", (e) => { if (e.dataTransfer && Array.from(e.dataTransfer.types || []).indexOf("Files") >= 0) { e.preventDefault(); wrap.classList.add("drop-on"); } });
    wrap.addEventListener("dragleave", () => wrap.classList.remove("drop-on"));
    wrap.addEventListener("drop", (e) => {
      if (!e.dataTransfer || !e.dataTransfer.files.length) return;
      e.preventDefault();
      wrap.classList.remove("drop-on");
      handleFiles(Array.from(e.dataTransfer.files));
    });

    async function handleFiles(files) {
      if (items.length + files.length > 40) { toast("You can have up to 40 photos and videos here.", "error"); files = files.slice(0, Math.max(0, 40 - items.length)); }
      busy++;
      const rows = files.map((f) => ({ f, r: uploadRow(queue, f.name || "File") }));
      for (const { f, r } of rows) {
        try {
          let m;
          if (isVideoFile(f)) {
            if (!allowVideo) throw new ApiError("Only photos can be used here.");
            m = await uploadVideo(f, r.progress, r.say);
          } else if (isImageFile(f)) {
            m = await uploadPhoto(f, r.progress, r.say);
          } else {
            throw new ApiError("This file isn't a photo or a video.");
          }
          items.push(m);
          paint();
          o.onChange("add", m);
          r.done();
          doneOk++;
        } catch (e) {
          r.fail(e.message || "The upload didn't work. Please try again.");
          doneFail++;
          if (e.expired) {
            const at = rows.findIndex((y) => y.r === r);
            rows.slice(at + 1).forEach((x) => { x.r.fail("Not uploaded: please sign in again first."); doneFail++; });
            break;
          }
        }
      }
      busy--;
      if (!busy) {
        const what = (n) => n + (n === 1 ? " file" : " files");
        if (doneOk) toast(what(doneOk) + " uploaded" + (doneFail ? ", " + what(doneFail) + " didn't work (see the red message)" : "") + ". Press " + saveName + " to keep " + (doneOk === 1 ? "it" : "them") + ".", doneFail ? "error" : "info");
        else if (doneFail) toast("Nothing was uploaded. The red message explains why.", "error");
        doneOk = 0; doneFail = 0;
      }
    }
    function move(from, to, act) {
      if (to < 0 || to >= items.length || from === to) return;
      moveIn(items, from, to);
      paint(to, act);
      o.onChange("move");
    }
    function remove(i) {
      const [m] = items.splice(i, 1);
      paint(Math.min(i, items.length - 1), "remove");
      o.onChange("remove", m);
      const kind = m && m.type === "video" ? "Video" : "Photo";
      toast(kind + " removed. Press " + saveName + " to keep this change.", "info", {
        label: "Undo",
        run: () => {
          if (items.indexOf(m) >= 0) return;
          items.splice(Math.min(i, items.length), 0, m);
          paint(i, "remove");
          o.onChange("add", m);
        },
      });
    }
    async function changeCover(m) {
      const inp = fileInput("image/*,.heic,.heif", false);
      wrap.appendChild(inp);
      inp.addEventListener("change", async () => {
        const f = inp.files && inp.files[0];
        inp.remove();
        if (!f) return;
        const r = uploadRow(queue, "Cover picture");
        try {
          const up = await uploadPhoto(f, r.progress, r.say, { thumb: false });
          m.poster = up.src; m.thumb = up.src;
          paint();
          o.onChange("cover", m);
          r.done();
        } catch (e) { r.fail(e.message); }
      });
      inp.click();
    }
    function paint(focusIdx, act) {
      grid.replaceChildren();
      const firstImg = items.findIndex((m) => m.type === "image");
      items.forEach((m, i) => {
        const n = items.length;
        const kind = m.type === "video" ? "video" : "photo";
        grid.appendChild(h("li", { class: "media-tile", "data-sort-item": "", "data-idx": i }, [
          h("div", { class: "media-pic" }, [
            pic(mediaPicRef(m), "", "media-img"),
            m.type === "video" ? h("span", { class: "media-play", "aria-hidden": "true", text: RIGHT }) : null,
            i === firstImg ? tag(mainLabel, "tag-card") : null,
            m.type === "video" ? tag("Video", "tag-video") : null,
            dragHandle("Drag to move this " + kind),
          ]),
          h("div", { class: "media-tools" }, [
            iconBtn(LEFT, "Move " + kind + " " + (i + 1) + " earlier", () => move(i, i - 1, "left"), { disabled: i === 0, "data-act": "left" }),
            iconBtn(RIGHT, "Move " + kind + " " + (i + 1) + " later", () => move(i, i + 1, "right"), { disabled: i === n - 1, "data-act": "right" }),
            iconBtn(CROSS, "Remove " + kind + " " + (i + 1), () => remove(i), { class: "icon-danger", "data-act": "remove" }),
          ]),
          m.type === "video" ? btn("Change cover", () => changeCover(m), "btn-small btn-ghost btn-block", { "aria-label": "Change the cover picture of video " + (i + 1) }) : null,
          m.type === "image" && i !== firstImg ? btn(o.makeMainText || "Make card photo", () => move(i, 0, "left"), "btn-small btn-ghost btn-block", { "aria-label": "Make photo " + (i + 1) + " the " + mainLabel.toLowerCase() }) : null,
        ]));
      });
      if (!items.length) grid.appendChild(h("li", { class: "media-empty", text: o.emptyText || "No photos yet. The website shows a placeholder picture until you add one." }));
      if (focusIdx !== undefined && focusIdx >= 0) focusIn(grid, focusIdx, act);
    }
    sortable(grid, (from, to) => move(from, to));
    paint();
    return wrap;
  }

  // One picture (logo, poster, review photo…). onChange(ref) gets the new path or null.
  // o: {value, onChange, nullable, defaultValue, format ("jpeg"|"png"), max, emptyText, removeText, wide,
  //     keepText (what to press to keep a change; default "Press Save to keep it.")}
  function imagePicker(o) {
    let cur = o.value || null;
    const keep = o.keepText || "Press Save to keep it.";
    const wrap = h("div", { class: ["picker", o.wide && "picker-wide"] });
    const inputEl = fileInput("image/*,.heic,.heif" + (o.format === "png" ? ",.svg" : ""), false);
    const status = h("p", { class: "picker-status", role: "status" });
    const prog = h("progress", { class: "progress", max: "1", value: "0", hidden: true });
    inputEl.addEventListener("change", async () => {
      const f = inputEl.files && inputEl.files[0];
      inputEl.value = "";
      if (!f) return;
      prog.hidden = false; prog.value = 0;
      try {
        const m = await uploadPhoto(f, (x) => { prog.value = x; }, (t) => { status.textContent = t; }, { format: o.format, max: o.max, thumb: false });
        cur = m.src;
        o.onChange(cur, m);
        status.textContent = "Uploaded. " + keep;
      } catch (e) {
        status.textContent = e.message;
        toast(e.message, "error");
      } finally {
        prog.hidden = true;
        paint();
      }
    });
    function paint() {
      wrap.replaceChildren();
      addKids(wrap, [
        h("div", { class: "picker-preview" }, cur ? pic(cur, "", "picker-img") : h("span", { class: "picker-empty", text: o.emptyText || "No picture" })),
        h("div", { class: "actions" }, [
          btn(cur ? "Replace picture" : "Upload a picture", () => inputEl.click(), "btn-small"),
          o.nullable && cur ? btn(o.removeText || "Remove picture", () => { cur = null; o.onChange(null); status.textContent = "Removed. " + keep; paint(); }, "btn-small btn-danger-ghost") : null,
          o.defaultValue && cur !== o.defaultValue ? btn("Use the starting picture", () => { cur = o.defaultValue; o.onChange(cur); status.textContent = keep; paint(); }, "btn-small btn-ghost") : null,
        ]),
        prog, status, inputEl,
      ]);
    }
    paint();
    return wrap;
  }

  // Choose the scroll hero picture of a game: "card photo" (automatic) or any of its photos, or upload one.
  // o: {media() → list, value, onChange(ref|null)}
  function heroChooser(o) {
    let cur = o.value || null;
    const wrap = h("div", { class: "hero-choose" });
    const inputEl = fileInput("image/*,.heic,.heif", false);
    const status = h("p", { class: "picker-status", role: "status" });
    const prog = h("progress", { class: "progress", max: "1", value: "0", hidden: true });
    inputEl.addEventListener("change", async () => {
      const f = inputEl.files && inputEl.files[0];
      inputEl.value = "";
      if (!f) return;
      prog.hidden = false; prog.value = 0;
      try {
        const m = await uploadPhoto(f, (x) => { prog.value = x; }, (t) => { status.textContent = t; }, { thumb: false });
        cur = m.src;
        o.onChange(cur);
        status.textContent = "Uploaded. Press Save to keep it.";
      } catch (e) { status.textContent = e.message; toast(e.message, "error"); }
      finally { prog.hidden = true; paint(); }
    });
    function options() {
      const media = arr(o.media());
      const list = [{ ref: null, pic: cardPicRef(media), label: "Card photo (automatic)" }];
      media.forEach((m, i) => {
        const ref = m.type === "video" ? m.poster : m.src;
        if (ref && !list.some((x) => x.ref === ref)) list.push({ ref, pic: mediaPicRef(m), label: m.type === "video" ? "Video " + (i + 1) + " cover" : "Photo " + (i + 1) });
      });
      if (cur && !list.some((x) => x.ref === cur)) list.push({ ref: cur, pic: cur, label: "Uploaded picture" });
      return list;
    }
    function paint() {
      wrap.replaceChildren();
      addKids(wrap, [
        h("div", { class: "choose-grid" }, options().map((x) => h("button", {
          type: "button", class: "choose", "aria-pressed": String(x.ref === cur),
          on: { click: () => { cur = x.ref; o.onChange(cur); paint(); } },
        }, [pic(x.pic, "", "choose-img"), h("span", { class: "choose-label", text: x.label })]))),
        h("div", { class: "actions" }, [btn("Upload a different picture", () => inputEl.click(), "btn-small")]),
        prog, status, inputEl,
      ]);
    }
    paint();
    return { el: wrap, repaint: paint, set(v) { cur = v || null; paint(); } };
  }

  /* ================= 8. The tabs ================= */

  const catLabel = (c) => (CATEGORIES.find((x) => x[0] === c) || [c, c || "No category"])[1];
  const badgeLabel = (b) => (GAME_BADGES.find((x) => x[0] === b) || [b, b])[1];
  const sourceLabel = (s) => (SOURCES.find((x) => x[0] === s) || [s, s || "Unknown"])[1];

  function badgesEditor(draft, list, mark) {
    if (!Array.isArray(draft.badges)) draft.badges = [];
    return h("div", { class: "checks" }, list.map(([v, label]) => checkbox(label, draft.badges.indexOf(v) >= 0, (on) => {
      const set = new Set(draft.badges);
      if (on) set.add(v); else set.delete(v);
      draft.badges = list.map((x) => x[0]).filter((x) => set.has(x));
      mark();
    })));
  }
  // "Please check the text" note. It stays until the owner changes the text or confirms it,
  // so saving only a new price doesn't remove it. onOk() runs when "The text is correct" is pressed.
  function draftNotice(onOk) {
    const el = h("div", { class: "notice notice-draft draft-box" }, [
      h("p", { text: "We wrote this text as a starting point. Please read it and change anything that isn't right. This note goes away when you change the text, or press \"The text is correct\" and then save." }),
      btn("The text is correct", () => { onOk(); el.remove(); }, "btn-small"),
    ]);
    return el;
  }
  // What else goes when a game or package is deleted (for the "Delete …?" question).
  function deleteNote(it, isGame) {
    const up = (r) => RE_UPLOAD.test(String(r || ""));
    const media = arr(it && it.media);
    const photos = media.filter((m) => m.type !== "video" && up(m.src)).length;
    const videos = media.filter((m) => m.type === "video" && up(m.src)).length;
    const n = (k, w) => k + " " + w + (k === 1 ? "" : "s");
    const parts = [];
    if (photos || videos) parts.push("The " + [photos && n(photos, "photo"), videos && n(videos, "video")].filter(Boolean).join(" and ") + " you uploaded for it " + (photos + videos === 1 ? "is" : "are") + " deleted too.");
    if (isGame && it && heroIds().indexOf(it.id) >= 0) parts.push("It's also taken out of the scroll hero.");
    return parts.join(" ");
  }
  // Notes that only show while "Hide all prices" is on. cond() (optional) must also be true.
  const priceNotes = new Set();
  function hiddenPricesNote(text, cond) {
    const el = notice(text, "warn");
    el.cond = cond || null;
    priceNotes.add(el);
    paintPriceNote(el);
    return el;
  }
  function paintPriceNote(el) { el.hidden = !(S.settings.features.hidePrices && (!el.cond || el.cond())); }
  function paintPriceNotes() { for (const el of priceNotes) { if (!el.isConnected) priceNotes.delete(el); else paintPriceNote(el); } }
  // A read-only box with a link + Copy button (for Instagram bio and stories).
  function linkBox(label, path) {
    const url = location.origin + path;
    const inp = input({ value: url, cls: "input-link" });
    inp.readOnly = true;
    inp.addEventListener("focus", () => inp.select());
    return field(label, h("div", { class: "link-row" }, [inp, btn("Copy", async () => {
      try { await navigator.clipboard.writeText(url); toast("Link copied.", "ok"); }
      catch (e) { inp.focus(); inp.select(); toast("Select the link and copy it.", "info"); }
    }, "btn-small")]), { hint: "Use this link on Instagram (bio, stories) to open this exact item." });
  }

  // ---------- Price editor (one price, several options, a range, or "Ask us") ----------
  function priceMode(p) {
    if (!p.length) return "ask";
    if (p.length === 1) {
      const x = p[0];
      if (x.max != null) return "range";
      if (!L(x.label)) return x.amount == null ? "ask" : "single";
    }
    return "options";
  }
  function priceEditor(draft, mark) {
    const p = arr(draft.prices);
    let mode = priceMode(p);
    // Keep what was typed for each type, so switching back and forth loses nothing.
    const st = {
      single: mode === "single" ? p[0].amount : null,
      options: mode === "options" ? p.map((x) => ({ label: l10n(x.label), amount: x.amount == null ? null : x.amount, max: null })) : [{ label: l10n(), amount: null, max: null }],
      range: mode === "range" ? { label: l10n(p[0].label), amount: p[0].amount, max: p[0].max } : { label: l10n(), amount: null, max: null },
    };
    const body = h("div", { class: "price-body" });
    const name = nextId("pm");
    function commit() {
      if (mode === "ask") draft.prices = [];
      else if (mode === "single") draft.prices = st.single == null ? [] : [{ label: { en: "", ar: "" }, amount: st.single, max: null }];
      else if (mode === "range") draft.prices = [{ label: l10n(st.range.label), amount: st.range.amount, max: st.range.max }];
      else draft.prices = st.options.map((o) => ({ label: l10n(o.label), amount: o.amount, max: null }));
      mark();
    }
    function paint() {
      body.replaceChildren();
      if (mode === "single") {
        addKids(body, field("Price in JOD", amountInput(st.single, (n) => { st.single = n; commit(); }, "4"), { hint: "For example 4 or 0.5. Leave empty to show \"Ask us\"." }));
      } else if (mode === "range") {
        addKids(body, [
          l10nField("What the price is for (optional)", st.range, "label", { max: 60, onChange: commit, placeholder: { en: "Per play", ar: "للعبة الواحدة" } }),
          h("div", { class: "row-2" }, [
            field("Lowest price (JOD)", amountInput(st.range.amount, (n) => { st.range.amount = n; commit(); }, "0.5")),
            field("Highest price (JOD)", amountInput(st.range.max, (n) => { st.range.max = n; commit(); }, "1")),
          ]),
        ]);
      } else if (mode === "options") {
        addKids(body, listEditor({
          items: st.options, itemName: "option", addText: "+ Add a price option", max: 10,
          makeItem: () => ({ label: l10n(), amount: null, max: null }), onChange: commit,
          renderItem: (o) => [
            l10nField("Option", o, "label", { max: 60, onChange: commit, placeholder: { en: "15 min", ar: "15 دقيقة" } }),
            field("Price in JOD", amountInput(o.amount, (n) => { o.amount = n; commit(); }, "5"), { hint: "Leave empty for \"Ask us\"." }),
          ],
        }));
      } else {
        addKids(body, notice("The website shows \"Ask us\" instead of a price.", "info"));
      }
    }
    const seg = h("div", { class: "seg", role: "radiogroup", "aria-label": "Type of price" }, PRICE_MODES.map(([m, t]) => h("label", { class: "seg-opt" }, [
      h("input", { type: "radio", name, value: m, checked: m === mode, on: { change: () => { mode = m; commit(); paint(); } } }),
      h("span", { text: t }),
    ])));
    paint();
    return h("div", { class: "price-ed" }, [seg, body]);
  }
  function validatePrices(prices) {
    for (let i = 0; i < prices.length; i++) {
      const p = prices[i];
      if (badAmount(p.amount) || badAmount(p.max)) return "A price isn't a valid number. Use numbers like 4 or 0.5 (from 0 to 1000, at most 2 decimals).";
      if (p.max != null && p.amount == null) return "Please type the lowest price.";
      if (p.max != null && p.max <= p.amount) return "The highest price must be more than the lowest price.";
      if (prices.length > 1 && !L(p.label)) return "Each price option needs a name, like \"15 min\".";
    }
    if (prices.length > 10) return "A game can have at most 10 price options.";
    return null;
  }

  // ---------- Games ----------
  function newGame() {
    return { visible: true, category: "vr", name: l10n(), short: l10n(), description: l10n(), prices: [], priceNote: l10n(), badges: [], heroImage: null, media: [] };
  }
  function gameInfo(g) {
    const tags = [];
    if (g.visible === false) tags.push(tag("Hidden", "tag-hidden"));
    if (g.draft) tags.push(tag("Please check the text", "tag-draft"));
    arr(g.badges).forEach((b) => tags.push(tag(badgeLabel(b), "tag-badge")));
    return [
      h("p", { class: "item-name" }, [h("span", { text: (g.name && g.name.en) || L(g.name) || "(no name)" }), g.name && g.name.ar ? h("span", { class: "item-name-ar", lang: "ar", dir: "rtl", text: g.name.ar }) : null]),
      h("p", { class: "item-sub", text: catLabel(g.category) + " · " + priceSummary(g.prices) }),
      tags.length ? h("p", { class: "tags" }, tags) : null,
    ];
  }
  function gameEditor(game, done) {
    const isNew = !game;
    const draft = isNew ? newGame() : itemForSave(game);
    ["name", "short", "description", "priceNote"].forEach((k) => { draft[k] = l10n(draft[k]); });
    if (!Array.isArray(draft.media)) draft.media = [];
    if (!Array.isArray(draft.prices)) draft.prices = [];
    if (draft.heroImage === undefined) draft.heroImage = null;
    let busy = false;
    const saveText = isNew ? "Add this game" : "Save game";
    const bar = saveBar({ onSave: save, saveText, cls: "save-sticky" });
    const d = editorDirty("game:" + (isNew ? "new" : game.id), isNew ? "New game" : "Game: " + L(game.name), "games", bar);
    const mark = d.mark;
    // The "Please check the text" note only goes away when the texts were changed or confirmed.
    let textChecked = false;
    const textMark = () => { textChecked = true; mark(); };
    const heroPick = heroChooser({ media: () => draft.media, value: draft.heroImage, onChange: (ref) => { draft.heroImage = ref; mark(); } });
    const titleEl = h("h2", { class: "editor-title", tabindex: "-1", text: isNew ? "New game" : "Edit: " + L(game.name) });
    const el = h("div", { class: "editor" }, [
      h("div", { class: "editor-top" }, [btn("← Back to all games", () => done.close(), "btn-ghost"), titleEl]),
      draft.draft ? draftNotice(textMark) : null,
      card("Basics", null, [
        switchRow("Show this game on the website", draft.visible !== false, (v) => { draft.visible = v; mark(); }, "Turn off to hide it without deleting it."),
        field("Category", select(CATEGORIES, draft.category || "vr", (v) => { draft.category = v; mark(); }), { hint: "Shown in the game window and on the All games page, where visitors can show only one type." }),
        l10nField("Name", draft, "name", { max: 80, onChange: textMark }),
        l10nField("Short line", draft, "short", { max: 140, onChange: textMark, hint: "One exciting sentence, shown under the game's name in the scroll hero and on the All games page." }),
        l10nField("Description", draft, "description", { max: 1200, multiline: true, rows: 7, onChange: textMark, hint: "Shown when someone opens the game, and in full on the All games page. Each new line starts a new paragraph." }),
      ]),
      card("Price", null, [
        hiddenPricesNote("All prices are hidden on the website right now, so visitors see \"Ask us\" instead of these prices. To show them again: Site & texts → Prices."),
        priceEditor(draft, mark),
        l10nField("Price note (optional)", draft, "priceNote", { max: 80, onChange: textMark, hint: "For example \"per person\". Shown next to the price." }),
      ]),
      card("Labels", "Small labels shown in the game window and on the All games page. \"Temporarily closed\" and \"Coming soon\" also show in the scroll hero and take away the Book button.", badgesEditor(draft, GAME_BADGES, mark)),
      card("Photos and videos", "The first photo is the card photo: the scroll hero shows it, unless you pick another picture below. Drag the dotted handle, or use " + LEFT + " " + RIGHT + ", to change the order, or press \"Make card photo\" under a photo. The game window shows them in this order.",
        mediaManager({ items: draft.media, saveName: saveText, onChange: (what, m) => {
          if (what === "remove" && m && (m.src === draft.heroImage || m.poster === draft.heroImage)) draft.heroImage = null;
          mark();
          heroPick.set(draft.heroImage);
        } })),
      card("Scroll hero", "The big moving part at the top of the website, where visitors see your games. Every game that isn't hidden is one \"level\" there. Change the order in Games → Scroll hero.", [
        h("p", { class: "label", text: "Picture in the scroll hero" }),
        heroPick.el,
      ]),
      !isNew ? card("Link to this game", null, linkBox("Link", "/g/" + game.id)) : notice("A link to this game (for Instagram) is made when you add it.", "info"),
      !isNew ? h("div", { class: "editor-danger" }, [btn("Delete this game", () => done.remove(game), "btn-danger-ghost")]) : null,
      bar.el,
    ]);
    async function save() {
      if (busy) return;
      let problem = null;
      if (!draft.name.en.trim() && !draft.name.ar.trim()) problem = "Please type the game's name.";
      else problem = validatePrices(draft.prices);
      if (problem) { bar.error(problem); toast(problem, "error"); return; }
      busy = true; bar.busy(true);
      const item = clone(draft);
      item.draft = !!draft.draft && !textChecked;
      if (isNew) delete item.id;
      try {
        const r = isNew
          ? await api("POST", "/api/admin/games", { item })
          : await api("PUT", "/api/admin/games/" + encodeURIComponent(game.id), { item });
        const saved = r.item || Object.assign({ id: game && game.id }, item);
        replaceItem("games", saved);
        d.clean();
        toast((L(saved.name) || "The game") + " is saved. The website shows it now.", "ok");
        done.saved(saved);
      } catch (e) {
        bar.error(e.message);
        toast(e.message, "error");
      } finally { busy = false; bar.busy(false); }
    }
    return { el, isDirty: d.isDirty, dispose: d.clean, focus: () => titleEl.focus() };
  }

  function buildGamesTab(panel) {
    const listView = h("div");
    const editorView = h("div", { hidden: true });
    const listArea = h("div", null, [listView, editorView]);
    const heroView = h("div", { hidden: true });
    const host = editorHost(listView, editorView);
    const list = itemList({
      kind: "games", noun: "game",
      nameOf: (g) => L(g.name) || g.id,
      info: gameInfo,
      thumbOf: (g) => cardPicRef(g.media) || g.heroImage,
      onEdit: (g) => openEditor(g),
      deleteText: (g) => deleteNote(g, true),
      afterDelete: async () => {
        try { await refreshParts(["settings"]); if (V.hero) V.hero.reload(); } catch (e) { /* the list is still right */ }
      },
      emptyText: "No games yet. Press \"+ Add a game\".",
    });
    V.games = list;
    addKids(listView, card("Your games", "Every game that isn't hidden is shown in the scroll hero at the top of the website and on the All games page (fresheyejo.com/games), in the same order. The order is set in Scroll hero (button at the top of this tab). Hidden games stay here but aren't shown.", [
      list.el,
      btn("+ Add a game", () => openEditor(null), "btn-add"),
    ]));
    function openEditor(g) {
      const done = {
        close: () => host.leave(),
        saved: (saved) => { list.paint(); if (V.hero) V.hero.repaintList(); host.swap(() => gameEditor(saved, done)); },
        remove: async (gm) => {
          const ok = await ask({ title: "Delete " + (L(gm.name) || gm.id) + "?", text: [deleteNote(gm, true), "This can't be undone. Tip: switch off \"Show this game on the website\" if you might want it back later."].filter(Boolean), ok: "Delete", danger: true });
          if (!ok) return;
          try {
            await api("DELETE", "/api/admin/games/" + encodeURIComponent(gm.id));
            S.games = S.games.filter((x) => x.id !== gm.id);
            await host.leave(true);
            list.paint();
            toast((L(gm.name) || "The game") + " was deleted.", "ok");
            try { await refreshParts(["settings"]); if (V.hero) V.hero.reload(); } catch (e) { /* fine */ }
          } catch (e) { toast(e.message, "error"); }
        },
      };
      return host.open(() => gameEditor(g, done));
    }
    const hero = heroSection();
    V.hero = hero;
    heroView.appendChild(hero.el);
    const nav = subNav([["list", "All games"], ["hero", "Scroll hero"]], (which) => {
      listArea.hidden = which !== "list";
      heroView.hidden = which !== "hero";
    });
    listArea.revealMe = () => nav.pick("list");
    heroView.revealMe = () => nav.pick("hero");
    addKids(panel, [nav.el, listArea, heroView]);
    nav.pick("list");
    list.paint();
  }

  // Chips at the top of a tab to switch between its parts.
  function subNav(items, onPick) {
    const btns = items.map(([id, label]) => h("button", { type: "button", class: "chip", "data-id": id, text: label, on: { click: () => pick(id) } }));
    function pick(id) {
      btns.forEach((b) => b.setAttribute("aria-current", b.getAttribute("data-id") === id ? "true" : "false"));
      onPick(id);
    }
    return { el: h("div", { class: "subnav", role: "group", "aria-label": "Parts of this tab" }, btns), pick };
  }

  // ---------- Scroll hero: which games, their order and picture, and the last level ----------
  function heroSection() {
    let picChanges = {}; // gameId → new hero picture (null = card photo). Saved together with the hero.
    let listCtl = null;
    const sec = settingsSection({
      key: "hero", tab: "games", title: "Scroll hero",
      intro: "The big moving part at the top of the website, where visitors see your games. Each game is one level, in this order. The last level is \"Birthday parties\". New games are added at the end by themselves; hidden games are skipped.",
      empty: { games: [], final: {} },
      onRebuild: () => { picChanges = {}; },
      build: (draft, mark) => {
        draft.games = arr(draft.games);
        draft.final = isObj(draft.final) ? draft.final : {};
        if (draft.final.image === undefined) draft.final.image = null;
        listCtl = heroGamesList(draft, mark);
        return [
          ...subTitle("Games in the scroll hero"),
          listCtl.el,
          ...subTitle("Last level: Birthday parties", "Shown after the last game, with a button that goes to the party section."),
          l10nField("Title", draft.final, "title", { max: 80, onChange: mark }),
          l10nField("Text", draft.final, "text", { max: 300, multiline: true, onChange: mark }),
          l10nField("Button", draft.final, "button", { max: 20, onChange: mark, hint: "Keep it short (up to 20 letters), so it fits on a phone. Empty = the \"Book button in the top bar\" text is used." }),
          group("Picture", imagePicker({
            value: draft.final.image, nullable: true, removeText: "Remove (use the main birthday photo)",
            defaultValue: S.defaults.hero && S.defaults.hero.final ? S.defaults.hero.final.image : null,
            emptyText: "No picture chosen: the main birthday photo is used (Packages & parties → Birthday photos).",
            onChange: (ref) => { draft.final.image = ref; mark(); },
          })),
        ];
      },
      // The pictures belong to each game, so those games are saved first.
      beforeSave: async () => {
        for (const id of Object.keys(picChanges)) {
          const g = S.games.find((x) => x.id === id);
          if (!g) { delete picChanges[id]; continue; }
          const item = itemForSave(g);
          item.heroImage = picChanges[id];
          const r = await api("PUT", "/api/admin/games/" + encodeURIComponent(id), { item });
          replaceItem("games", r.item || item);
          delete picChanges[id];
        }
        if (V.games) V.games.paint();
      },
      onSaved: () => { if (V.games) V.games.paint(); },
    });

    function heroGamesList(draft, mark) {
      const ul = h("ol", { class: "items hero-list" });
      sortable(ul, (from, to) => move(from, to));
      function move(from, to, act) {
        if (to < 0 || to >= draft.games.length || from === to) return;
        moveIn(draft.games, from, to);
        mark();
        paint(to, act);
      }
      function picOf(g) {
        const ref = Object.prototype.hasOwnProperty.call(picChanges, g.id) ? picChanges[g.id] : g.heroImage;
        return ref || cardPicRef(g.media);
      }
      // Every game is in the scroll hero: drop deleted games, add new ones at the end (in the games' order)
      function complete() {
        const keep = draft.games.filter((id, i) => S.games.some((g) => g.id === id) && draft.games.indexOf(id) === i);
        S.games.forEach((g) => { if (keep.indexOf(g.id) < 0) keep.push(g.id); });
        draft.games.splice(0, draft.games.length, ...keep);
      }
      function paint(focusIdx, act) {
        complete();
        ul.replaceChildren();
        let shown = 0; // the website shows at most 19 games in the scroll hero (+ the last level)
        draft.games.forEach((id, i) => {
          const g = S.games.find((x) => x.id === id);
          const tooMany = !!(g && g.visible !== false && ++shown > 19);
          const name = g ? L(g.name) || id : id;
          const chooserBox = h("div", { class: "hero-chooser", hidden: true });
          const changeB = g ? btn("Change picture", () => {
            if (chooserBox.hidden && !chooserBox.firstChild) {
              const cur = Object.prototype.hasOwnProperty.call(picChanges, id) ? picChanges[id] : g.heroImage;
              chooserBox.appendChild(heroChooser({ media: () => g.media, value: cur, onChange: (ref) => { picChanges[id] = ref; mark(); thumb.src = mediaUrl(ref || cardPicRef(g.media)); } }).el);
            }
            chooserBox.hidden = !chooserBox.hidden;
            changeB.setAttribute("aria-expanded", String(!chooserBox.hidden));
          }, "btn-small", { "aria-expanded": "false" }) : null;
          const thumb = pic(g ? picOf(g) : null, "", "item-thumb");
          ul.appendChild(h("li", { class: ["item", "hero-item", g && g.visible === false && "is-hidden"], "data-sort-item": "", "data-idx": i }, [
            dragHandle(),
            h("span", { class: "level-num", "aria-hidden": "true", text: String(i + 1) }),
            thumb,
            h("div", { class: "item-info" }, [
              h("p", { class: "item-name", text: "Level " + (i + 1) + ": " + name }),
              !g ? null : g.visible === false ? h("p", { class: "tags" }, tag("Hidden game: skipped", "tag-hidden")) : tooMany ? h("p", { class: "tags" }, tag("Not shown: the scroll hero has room for 19 games", "tag-hidden")) : null,
            ]),
            h("div", { class: "item-actions" }, [
              changeB,
              iconBtn(UP, "Move " + name + " up", () => move(i, i - 1, "up"), { disabled: i === 0, "data-act": "up" }),
              iconBtn(DOWN, "Move " + name + " down", () => move(i, i + 1, "down"), { disabled: i === draft.games.length - 1, "data-act": "down" }),
            ]),
            chooserBox,
          ]));
        });
        if (!draft.games.length) ul.appendChild(h("li", { class: "items-empty", text: "No games yet. Add one under All games." }));
        if (focusIdx !== undefined && focusIdx >= 0) focusIn(ul, focusIdx, act);
      }
      paint();
      return { el: ul, paint };
    }

    return {
      el: sec.el,
      reload: () => { if (!sec.isDirty()) sec.rebuild(); else if (listCtl) listCtl.paint(); },
      repaintList: () => { if (listCtl) listCtl.paint(); },
    };
  }

  // ---------- Birthday packages ----------
  function newPackage() {
    return { visible: true, name: l10n(), price: null, includes: [], description: l10n(), badges: [], media: [] };
  }
  function packageInfo(p) {
    const tags = [];
    if (p.visible === false) tags.push(tag("Hidden", "tag-hidden"));
    if (p.draft) tags.push(tag("Please check the text", "tag-draft"));
    arr(p.badges).forEach((b) => tags.push(tag((PACKAGE_BADGES.find((x) => x[0] === b) || [b, b])[1], "tag-badge")));
    return [
      h("p", { class: "item-name" }, [h("span", { text: (p.name && p.name.en) || L(p.name) || "(no name)" }), p.name && p.name.ar ? h("span", { class: "item-name-ar", lang: "ar", dir: "rtl", text: p.name.ar }) : null]),
      h("p", { class: "item-sub", text: (p.price == null ? "Ask us (no price)" : fmtAmount(p.price) + " JOD per person") + (arr(p.includes).length ? " · " + arr(p.includes).map(L).join(" + ") : "") }),
      tags.length ? h("p", { class: "tags" }, tags) : null,
    ];
  }
  function packageEditor(pkg, done) {
    const isNew = !pkg;
    const draft = isNew ? newPackage() : itemForSave(pkg);
    draft.name = l10n(draft.name);
    draft.description = l10n(draft.description);
    draft.includes = arr(draft.includes).map(l10n);
    draft.media = arr(draft.media);
    let busy = false;
    const saveText = isNew ? "Add this package" : "Save package";
    const bar = saveBar({ onSave: save, saveText, cls: "save-sticky" });
    const d = editorDirty("package:" + (isNew ? "new" : pkg.id), isNew ? "New package" : "Package: " + L(pkg.name), "packages", bar);
    const mark = d.mark;
    // The "Please check the text" note only goes away when the texts were changed or confirmed.
    let textChecked = false;
    const textMark = () => { textChecked = true; mark(); };
    const titleEl = h("h2", { class: "editor-title", tabindex: "-1", text: isNew ? "New package" : "Edit: " + L(pkg.name) });
    const el = h("div", { class: "editor" }, [
      h("div", { class: "editor-top" }, [btn("← Back to all packages", () => done.close(), "btn-ghost"), titleEl]),
      draft.draft ? draftNotice(textMark) : null,
      card("Basics", null, [
        switchRow("Show this package on the website", draft.visible !== false, (v) => { draft.visible = v; mark(); }),
        l10nField("Name", draft, "name", { max: 80, onChange: textMark, placeholder: { en: "Package 1", ar: "الباقة 1" } }),
        hiddenPricesNote("All prices are hidden on the website right now, so visitors see \"Ask us\" instead of this price. To show prices again: Site & texts → Prices."),
        field("Price per person (JOD)", amountInput(draft.price, (n) => { draft.price = n; mark(); }, "12"), { hint: "Leave empty to show \"Ask us\"." }),
        l10nField("Description (optional)", draft, "description", { max: 1200, multiline: true, rows: 4, onChange: textMark }),
      ]),
      card("What's included", "One line each, for example \"30 min Laser Tag\". Up to 10 lines.", listEditor({
        items: draft.includes, itemName: "line", addText: "+ Add a line", max: 10, makeItem: () => l10n(), onChange: textMark,
        renderItem: (x, i) => l10nField("Line " + (i + 1), draft.includes, i, { max: 120, onChange: textMark }),
      })),
      card("Labels", null, badgesEditor(draft, PACKAGE_BADGES, mark)),
      card("Photos and videos", "The first photo is the card photo.", mediaManager({ items: draft.media, saveName: saveText, onChange: () => mark() })),
      !isNew ? card("Link to this package", null, linkBox("Link", "/party/" + pkg.id)) : null,
      !isNew ? h("div", { class: "editor-danger" }, [btn("Delete this package", () => done.remove(pkg), "btn-danger-ghost")]) : null,
      bar.el,
    ]);
    async function save() {
      if (busy) return;
      let problem = null;
      if (!draft.name.en.trim() && !draft.name.ar.trim()) problem = "Please type the package's name.";
      else if (badAmount(draft.price)) problem = "The price isn't a valid number. Use numbers like 12 or 12.5.";
      if (problem) { bar.error(problem); toast(problem, "error"); return; }
      busy = true; bar.busy(true);
      const item = clone(draft);
      item.includes = item.includes.filter((x) => x.en.trim() || x.ar.trim());
      item.draft = !!draft.draft && !textChecked;
      if (isNew) delete item.id;
      try {
        const r = isNew
          ? await api("POST", "/api/admin/packages", { item })
          : await api("PUT", "/api/admin/packages/" + encodeURIComponent(pkg.id), { item });
        const saved = r.item || Object.assign({ id: pkg && pkg.id }, item);
        replaceItem("packages", saved);
        d.clean();
        toast((L(saved.name) || "The package") + " is saved. The website shows it now.", "ok");
        done.saved(saved);
      } catch (e) { bar.error(e.message); toast(e.message, "error"); }
      finally { busy = false; bar.busy(false); }
    }
    return { el, isDirty: d.isDirty, dispose: d.clean, focus: () => titleEl.focus() };
  }

  function partySection() {
    return settingsSection({
      key: "party", tab: "packages", title: "Extras, rules and party planner",
      intro: "These show in the birthday section and in the party planner (which types the WhatsApp message for the customer).",
      build: (dr, mark) => {
        dr.extras = arr(dr.extras);
        dr.rules = arr(dr.rules);
        dr.kids = isObj(dr.kids) ? dr.kids : { min: 1, max: 60, default: 10 };
        if (dr.poster === undefined) dr.poster = null;
        const endMin = toMin(dr.latestEnd || "18:00");
        const endNow = endMin === null ? "6:00 PM" : endMin % 1440 === 0 ? "midnight" : clock(endMin);
        const hoursNow = fmtAmount(dr.maxHours) || "2";
        const posterNote = hiddenPricesNote("Prices are hidden on the website right now, but the poster is still shown, and the prices printed on it can't be hidden. To hide it too, press \"Remove poster\" and then Save.", () => !!dr.poster);
        const wa = localPhone(S.settings.contact && S.settings.contact.whatsapp);
        return [
          hiddenPricesNote("All prices are hidden on the website right now: the extras show no price and the party planner shows no total. To show prices again: Site & texts → Prices."),
          ...subTitle("Extras", "Things guests can add to a party, with their price."),
          listEditor({
            items: dr.extras, itemName: "extra", addText: "+ Add an extra", max: 20, onChange: mark,
            makeItem: () => ({ id: "", name: l10n(), price: null, per: "party" }),
            renderItem: (x) => [
              l10nField("Name", x, "name", { max: 80, onChange: mark }),
              h("div", { class: "row-2" }, [
                field("Price in JOD", amountInput(x.price, (n) => { x.price = n; mark(); }, "35"), { hint: "Leave empty for \"Ask us\"." }),
                field("Charged", select([["party", "Once per party"], ["kid", "Per kid"]], x.per || "party", (v) => { x.per = v; mark(); })),
              ]),
            ],
          }),
          ...subTitle("Party rules", "Tip: write {time} where the time parties must end by should go (now " + endNow + "), and {hours} for the longest party in hours (now " + hoursNow + "). The website fills them in from the party planner settings below, so the rules stay right when you change those. For example: \"Parties last up to {hours} hours and must end by {time}.\""),
          listEditor({
            items: dr.rules, itemName: "rule", addText: "+ Add a rule", max: 20, onChange: mark, makeItem: () => l10n(),
            renderItem: (x, i) => l10nField("Rule " + (i + 1), dr.rules, i, { max: 300, multiline: true, rows: 2, onChange: mark }),
          }),
          ...subTitle("Party poster", "The \"See the poster\" button opens this picture. Remove it to hide the button. If the poster shows prices, remember to change it when your prices change: \"Hide all prices\" can't hide prices that are part of a picture."),
          posterNote,
          imagePicker({
            value: dr.poster, nullable: true, removeText: "Remove poster (hides the button)",
            defaultValue: S.defaults.party ? S.defaults.party.poster : null,
            emptyText: "No poster: the button is hidden.",
            onChange: (ref) => { dr.poster = ref; mark(); paintPriceNote(posterNote); },
          }),
          ...subTitle("Party planner", "The planner works out an estimated total and types a WhatsApp message to " + (wa || "your WhatsApp number") + " (Site & texts → Contact)."),
          h("div", { class: "row-3" }, [
            field("Fewest kids", wholeInput(dr.kids.min, (n) => { dr.kids.min = n; mark(); }, 1, 500)),
            field("Most kids", wholeInput(dr.kids.max, (n) => { dr.kids.max = n; mark(); }, 1, 500)),
            field("Starting number", wholeInput(dr.kids.default, (n) => { dr.kids.default = n; mark(); }, 1, 500)),
          ]),
          h("div", { class: "row-2" }, [
            field("Parties must end by", timeInput(dr.latestEnd || "18:00", (v) => { dr.latestEnd = v; mark(); }), { hint: "For example 6:00 PM. 00:00 = midnight." }),
            field("Longest party (hours)", amountInput(dr.maxHours, (n) => { dr.maxHours = n; mark(); }, "2"), { hint: "For example 2 or 1.5." }),
          ]),
          h("p", { class: "hint" }, "The planner only offers start times inside your opening hours, so that the party ends by this time. On short days (for example in Ramadan, if you open in the evening) no time may fit: visitors then see that there are no party times that day. If you want parties on those days, change this time for that period."),
        ];
      },
      validate: (dr) => {
        for (let i = 0; i < dr.extras.length; i++) {
          const x = dr.extras[i];
          if (!x.name.en.trim() && !x.name.ar.trim()) return "Extra " + (i + 1) + " needs a name.";
          if (badAmount(x.price)) return "The price of extra " + (i + 1) + " isn't a valid number.";
        }
        const k = dr.kids;
        if (![k.min, k.max, k.default].every((n) => Number.isInteger(n) && n >= 1 && n <= 500)) return "Number of kids: please use whole numbers from 1 to 500.";
        if (k.min > k.max || k.default < k.min || k.default > k.max) return "Number of kids: fewest ≤ starting number ≤ most.";
        if (toMin(dr.latestEnd) === null) return "Please choose the time parties must end by.";
        if (dr.maxHours == null || badAmount(dr.maxHours) || dr.maxHours < 0.5 || dr.maxHours > 24) return "Longest party must be from 0.5 to 24 hours.";
        return null;
      },
      prepare: (dr) => {
        dr.rules = dr.rules.filter((x) => x.en.trim() || x.ar.trim());
        dr.extras.forEach((x) => { if (!x.id) delete x.id; });
        return dr;
      },
    });
  }
  function timeInput(value, onValue) {
    const m = toMin(value);
    const el = input({ type: "time", value: m === null ? "" : fromMin(m % 1440), cls: "input-time" });
    el.addEventListener("change", () => onValue(el.value));
    el.addEventListener("input", () => onValue(el.value));
    return el;
  }

  function partyGallerySection() {
    return settingsSection({
      key: "partyGallery", tab: "packages", title: "Birthday photos", empty: { media: [] },
      intro: "Photos and videos of birthday parties you've had at Fresheye. They show at the top of the birthday section. The main photo shows big when the page opens; visitors tap the small ones to see the others, and tap the big one to see them all full screen. The main photo is also the picture on the last level of the scroll hero, unless you chose another picture there.",
      build: (dr, mark) => {
        dr.media = arr(dr.media).filter(isObj);
        return [
          notice("Only use photos where you have the parents' permission for every child whose face can be recognised. Hidden photo data (like the place it was taken) is removed automatically.", "info"),
          mediaManager({ items: dr.media, saveName: "Save changes", onChange: () => mark(),
            mainLabel: "Main photo", makeMainText: "Make main photo",
            emptyText: "No birthday photos yet. The birthday section shows its packages without photos until you add some." }),
        ];
      },
    });
  }

  function buildPackagesTab(panel) {
    const listView = h("div");
    const editorView = h("div", { hidden: true });
    const listArea = h("div", null, [listView, editorView]);
    const partyView = h("div", { hidden: true });
    const host = editorHost(listView, editorView);
    const list = itemList({
      kind: "packages", noun: "package",
      nameOf: (p) => L(p.name) || p.id,
      info: packageInfo,
      thumbOf: (p) => cardPicRef(p.media),
      onEdit: (p) => openEditor(p),
      deleteText: (pk) => deleteNote(pk, false),
      emptyText: "No packages yet. Press \"+ Add a package\".",
    });
    V.packages = list;
    addKids(listView, card("Birthday packages", "Prices are per person. Drag the dotted handle or use " + UP + " " + DOWN + " to change the order.", [
      list.el,
      btn("+ Add a package", () => openEditor(null), "btn-add"),
    ]));
    function openEditor(p) {
      const done = {
        close: () => host.leave(),
        saved: (saved) => { list.paint(); host.swap(() => packageEditor(saved, done)); },
        remove: async (pk) => {
          const ok = await ask({ title: "Delete " + (L(pk.name) || pk.id) + "?", text: [deleteNote(pk, false), "This can't be undone. Tip: switch off \"Show this package on the website\" instead if you might want it back."].filter(Boolean), ok: "Delete", danger: true });
          if (!ok) return;
          try {
            await api("DELETE", "/api/admin/packages/" + encodeURIComponent(pk.id));
            S.packages = S.packages.filter((x) => x.id !== pk.id);
            await host.leave(true);
            list.paint();
            toast((L(pk.name) || "The package") + " was deleted.", "ok");
          } catch (e) { toast(e.message, "error"); }
        },
      };
      return host.open(() => packageEditor(p, done));
    }
    const party = partySection();
    V.party = party;
    partyView.appendChild(party.el);
    const photosView = h("div", { hidden: true }, partyGallerySection().el);
    const nav = subNav([["list", "Packages"], ["photos", "Birthday photos"], ["party", "Extras, rules & planner"]], (which) => {
      listArea.hidden = which !== "list";
      photosView.hidden = which !== "photos";
      partyView.hidden = which !== "party";
    });
    listArea.revealMe = () => nav.pick("list");
    photosView.revealMe = () => nav.pick("photos");
    partyView.revealMe = () => nav.pick("party");
    addKids(panel, [nav.el, listArea, photosView, partyView]);
    nav.pick("list");
    list.paint();
  }

  // ---------- Reviews ----------
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  function flagText(f) { return f === "phone" ? "it may contain a phone number" : f === "link" ? "it may contain a link" : "it was flagged (" + f + ")"; }
  function gameSelect(value, onChange) {
    return select([["", "No game"]].concat(S.games.map((g) => [g.id, (L(g.name) || g.id) + (g.visible === false ? " (hidden)" : "")])), value || "", (v) => onChange(v || null));
  }
  // Same order as the website: newest date first, then the order chosen here.
  function sortReviewsLocal() {
    S.reviews.forEach((r, i) => { r.position = i; });
    S.reviews.sort((a, b) => {
      const da = a.date || "", db = b.date || "";
      if (da !== db) return da < db ? 1 : -1;
      return a.position - b.position;
    });
  }
  function reviewInfo(r) {
    return [
      h("p", { class: "item-name" }, [stars(r.stars), " ", h("span", { text: r.name || "No name" })]),
      h("p", { class: "item-sub", text: ["From " + sourceLabel(r.source).replace(/^This/, "this"), r.date ? fmtDate(r.date) : "", r.gameId ? gameName(r.gameId) : ""].filter(Boolean).join(" · ") }),
      h("p", { class: "item-text", dir: "auto", lang: r.lang === "ar" ? "ar" : "en", text: excerpt(r.text, 180) }),
      r.visible === false ? h("p", { class: "tags" }, tag("Hidden", "tag-hidden")) : null,
    ];
  }
  // A switch that is saved as soon as it's pressed (no Save button). after() runs once it's saved.
  function featureSwitch(name, label, hint, after) {
    return switchRow(label, !!S.settings.features[name], async (v, inp) => {
      inp.disabled = true;
      const value = Object.assign({}, clone(S.settings.features));
      value[name] = v;
      try {
        const r = await api("PUT", "/api/admin/settings/features", { value });
        applySettings(r, "features");
        toast(label + ": " + (v ? "on" : "off") + ". Saved.", "ok");
        paintPriceNotes();
        if (after) after();
      } catch (e) {
        inp.checked = !v;
        toast(e.message, "error");
      } finally { inp.disabled = false; }
    }, hint);
  }

  function reviewEditor(review, done) {
    const isNew = !review;
    const draft = isNew
      ? { visible: true, name: "", stars: 5, text: "", lang: "en", gameId: null, photo: null, source: "google", date: ammanNow().date }
      : itemForSave(review);
    let langTouched = !isNew;
    let busy = false;
    const bar = saveBar({ onSave: save, saveText: isNew ? "Add this review" : "Save review", cls: "save-sticky" });
    const d = editorDirty("review:" + (isNew ? "new" : review.id), isNew ? "New review" : "Review by " + (review.name || "a guest"), "reviews", bar);
    const mark = d.mark;
    const langSel = select([["en", "English"], ["ar", "Arabic"]], draft.lang === "ar" ? "ar" : "en", (v) => { draft.lang = v; langTouched = true; mark(); });
    const titleEl = h("h2", { class: "editor-title", tabindex: "-1", text: isNew ? "Add a review" : "Edit review" });
    const el = h("div", { class: "editor" }, [
      h("div", { class: "editor-top" }, [btn("← Back to reviews", () => done.close(), "btn-ghost"), titleEl]),
      isNew ? notice("Copy a real review exactly as the customer wrote it (for example from Google or Instagram). Use their first name and maybe an initial, never a full name or phone number.", "info") : null,
      isNew ? notice("Only have a screenshot of a review? Don't add it here. Go back and use \"Review screenshots\" further down this tab: no text needed, and the whole picture is shown.", "info") : null,
      card(null, null, [
        switchRow("Show this review on the website", draft.visible !== false, (v) => { draft.visible = v; mark(); }),
        group("Stars", starInput(draft.stars, (n) => { draft.stars = n; mark(); })),
        textField("Review text", draft.text, (v) => {
          draft.text = v;
          if (!langTouched) { draft.lang = guessLang(v); langSel.value = draft.lang; }
          mark();
        }, { multiline: true, rows: 6, max: 1000, dir: "auto" }),
        textField("Name", draft.name, (v) => { draft.name = v; mark(); }, { max: 40, hint: "For example \"Sara M.\". Leave empty for no name." }),
        h("div", { class: "row-2" }, [
          field("Language of the review", langSel, { hint: "Chosen automatically from the text." }),
          field("Where it's from", select(SOURCES, draft.source || "google", (v) => { draft.source = v; mark(); })),
        ]),
        h("div", { class: "row-2" }, [
          field("Date", dateInput(draft.date, (v) => { draft.date = v; mark(); }), { hint: "The website shows the newest reviews first." }),
          field("Game (optional)", gameSelect(draft.gameId, (v) => { draft.gameId = v; mark(); })),
        ]),
        group("Photo (optional)", imagePicker({ value: draft.photo, nullable: true, emptyText: "No photo", onChange: (ref) => { draft.photo = ref; mark(); } }), "A photo from the visit, shown small next to the review. For a screenshot of a review, use \"Review screenshots\" instead."),
      ]),
      !isNew ? h("div", { class: "editor-danger" }, [btn("Delete this review", () => done.remove(review), "btn-danger-ghost")]) : null,
      bar.el,
    ]);
    async function save() {
      if (busy) return;
      let problem = null;
      if (!String(draft.text || "").trim()) problem = "Please type the review text.";
      else if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.date || "")) problem = "Please choose the date of the review.";
      if (problem) { bar.error(problem); toast(problem, "error"); return; }
      busy = true; bar.busy(true);
      const item = clone(draft);
      item.name = String(item.name || "").trim();
      if (isNew) delete item.id;
      try {
        const r = isNew
          ? await api("POST", "/api/admin/reviews", { item })
          : await api("PUT", "/api/admin/reviews/" + encodeURIComponent(review.id), { item });
        const saved = r.item || Object.assign({ id: review && review.id }, item);
        if (isNew) S.reviews.push(saved); else replaceItem("reviews", saved);
        sortReviewsLocal();
        d.clean();
        toast(isNew ? "Review added. It's on the website now." : "Review saved.", "ok");
        done.saved(saved);
      } catch (e) { bar.error(e.message); toast(e.message, "error"); }
      finally { busy = false; bar.busy(false); }
    }
    return { el, isDirty: d.isDirty, dispose: d.clean, focus: () => titleEl.focus() };
  }

  // Screenshots of reviews (from Google, Instagram, WhatsApp…): upload, order, describe, remove.
  // Works on o.items (the box's list). o: {items, onChange(), max, saveName}
  const MAX_SHOTS = 30;
  function shotsManager(o) {
    const items = o.items;
    const max = o.max || MAX_SHOTS;
    const saveName = "\"" + (o.saveName || "Save changes") + "\"";
    let doneOk = 0, doneFail = 0, busy = 0;
    const list = h("ol", { class: "list-rows shots-list" });
    const queue = h("ul", { class: "upload-queue", "aria-live": "polite" });
    const inputEl = fileInput("image/*,.heic,.heif", true);
    const addB = btn("+ Add screenshots", () => inputEl.click(), "btn-add");
    inputEl.addEventListener("change", () => {
      const files = Array.from(inputEl.files || []);
      inputEl.value = "";
      if (files.length) handleFiles(files);
    });
    const wrap = h("div", { class: "media shots" }, [list, queue, addB, inputEl]);
    // Desktop: pictures can also be dropped onto this box.
    wrap.addEventListener("dragover", (e) => { if (e.dataTransfer && Array.from(e.dataTransfer.types || []).indexOf("Files") >= 0) { e.preventDefault(); wrap.classList.add("drop-on"); } });
    wrap.addEventListener("dragleave", () => wrap.classList.remove("drop-on"));
    wrap.addEventListener("drop", (e) => {
      if (!e.dataTransfer || !e.dataTransfer.files.length) return;
      e.preventDefault();
      wrap.classList.remove("drop-on");
      handleFiles(Array.from(e.dataTransfer.files));
    });
    async function handleFiles(files) {
      if (items.length + files.length > max) {
        toast("You can have up to " + max + " screenshots. Remove some first.", "error");
        files = files.slice(0, Math.max(0, max - items.length));
      }
      if (!files.length) return;
      busy++;
      const rows = files.map((f) => ({ f, r: uploadRow(queue, f.name || "Picture") }));
      for (const { f, r } of rows) {
        try {
          if (isVideoFile(f) || !isImageFile(f)) throw new ApiError("This file isn't a picture. Please choose a screenshot (PNG or JPG).");
          // Same as game photos: made smaller (whole picture, nothing cut off), hidden data removed, plus a small copy.
          const m = await uploadPhoto(f, r.progress, r.say);
          items.push(m);
          paint();
          o.onChange();
          r.done();
          doneOk++;
        } catch (e) {
          r.fail(e.message || "The upload didn't work. Please try again.");
          doneFail++;
          if (e.expired) {
            const at = rows.findIndex((y) => y.r === r);
            rows.slice(at + 1).forEach((x) => { x.r.fail("Not uploaded: please sign in again first."); doneFail++; });
            break;
          }
        }
      }
      busy--;
      if (!busy) {
        const what = (n) => n + (n === 1 ? " screenshot" : " screenshots");
        if (doneOk) toast(what(doneOk) + " uploaded" + (doneFail ? ", " + what(doneFail) + " didn't work (see the red message)" : "") + ". Press " + saveName + " to put " + (doneOk === 1 ? "it" : "them") + " on the website.", doneFail ? "error" : "info");
        else if (doneFail) toast("Nothing was uploaded. The red message explains why.", "error");
        doneOk = 0; doneFail = 0;
      }
    }
    function move(from, to, act) {
      if (to < 0 || to >= items.length || from === to) return;
      moveIn(items, from, to);
      paint(to, act);
      o.onChange();
    }
    function remove(i) {
      const [m] = items.splice(i, 1);
      paint(Math.min(i, items.length - 1), "remove");
      o.onChange();
      toast("Screenshot removed. Press " + saveName + " to keep this change.", "info", {
        label: "Undo",
        run: () => {
          if (items.indexOf(m) >= 0) return;
          items.splice(Math.min(i, items.length), 0, m);
          paint(i, "remove");
          o.onChange();
        },
      });
    }
    function paint(focusIdx, act) {
      list.replaceChildren();
      items.forEach((m, i) => {
        list.appendChild(h("li", { class: "list-row shot-row", "data-sort-item": "", "data-idx": i }, [
          h("div", { class: "row-tools" }, [
            dragHandle("Drag to move this screenshot"),
            iconBtn(UP, "Move screenshot " + (i + 1) + " up", () => move(i, i - 1, "up"), { disabled: i === 0, "data-act": "up" }),
            iconBtn(DOWN, "Move screenshot " + (i + 1) + " down", () => move(i, i + 1, "down"), { disabled: i === items.length - 1, "data-act": "down" }),
            iconBtn(CROSS, "Remove screenshot " + (i + 1), () => remove(i), { class: "icon-danger", "data-act": "remove" }),
          ]),
          h("div", { class: "row-body shot-body" }, [
            h("div", { class: "shot-pic" }, pic(m.thumb || m.src, "Screenshot " + (i + 1), "shot-img")),
            l10nField("Screenshot " + (i + 1) + ": short description (optional)", m, "alt", {
              max: 200, onChange: () => o.onChange(),
              hint: "Read out to blind visitors. For example: \"Google review from Sara\".",
              placeholder: { en: "Review screenshot " + (i + 1), ar: "Empty = shows the English" },
            }),
          ]),
        ]));
      });
      if (!items.length) list.appendChild(h("li", { class: "list-empty", text: "No screenshots yet. The website only shows this part once you add one." }));
      if (focusIdx !== undefined && focusIdx >= 0) focusIn(list, focusIdx, act);
    }
    sortable(list, (from, to) => move(from, to));
    paint();
    return { el: wrap, busy: () => busy > 0 };
  }

  function reviewShotsSection() {
    let mgr = null;
    return settingsSection({
      key: "reviewShots", tab: "reviews", title: "Review screenshots", empty: { images: [] }, allowReset: false,
      intro: "Pictures of reviews people sent you or posted on Google, Instagram or WhatsApp. The website shows each one as a review of its own, mixed in with the written reviews, and visitors can tap one to see it big.",
      build: (dr, mark) => {
        dr.images = arr(dr.images).filter(isObj);
        mgr = shotsManager({ items: dr.images, onChange: mark });
        return [
          notice("Tip: cover or crop out phone numbers and last names before uploading. Only use screenshots of reviews people posted publicly or gave you permission to share.", "info"),
          mgr.el,
          h("p", { class: "hint", text: "Screenshots are made smaller automatically and keep their whole shape (nothing is cut off). You can pick several at once. Up to " + MAX_SHOTS + "." }),
        ];
      },
      validate: () => (mgr && mgr.busy() ? "Please wait until the uploads have finished, then press Save again." : null),
      prepare: (dr) => {
        const value = { images: dr.images.map((m) => Object.assign({}, m, { alt: m.alt && (String(m.alt.en || "").trim() || String(m.alt.ar || "").trim()) ? m.alt : null })) };
        return value;
      },
    });
  }

  function buildReviewsTab(panel) {
    const listView = h("div");
    const editorView = h("div", { hidden: true });
    const host = editorHost(listView, editorView);
    // "Go to Save" for the screenshots box while a review is open: back to the list first.
    listView.revealMe = () => { host.leave(); };

    // Waiting reviews (sent by visitors through the website form)
    const pendingTitle = h("h2", { class: "card-title" });
    const pendingBox = h("div", { class: "subs" });
    function paintPending() {
      const subs = S.submissions;
      pendingTitle.textContent = subs.length ? "Waiting for you (" + subs.length + ")" : "Waiting for you";
      pendingBox.replaceChildren();
      if (!subs.length) pendingBox.appendChild(h("p", { class: "empty", text: "No new reviews are waiting. When a visitor writes a review on the website, it waits here until you publish it." }));
      subs.forEach((s) => pendingBox.appendChild(submissionCard(s)));
      paintTabs();
    }
    V.pending = { paint: paintPending };

    async function afterPublishOrDelete() {
      try { await refreshParts(["reviews", "submissions"]); } catch (e) { /* the local copy is still shown */ }
      paintPending();
      list.paint();
      paintAverage();
    }

    function submissionCard(s) {
      const sd = isObj(s.data) ? s.data : {};
      const flags = arr(s.flags);
      const el = h("article", { class: ["sub-card", flags.length && "sub-flagged"] });
      let busy = false;
      async function publish(edits, btnEl) {
        if (busy) return;
        busy = true;
        if (btnEl) { btnEl.disabled = true; btnEl.textContent = "Publishing…"; }
        try {
          await api("POST", "/api/admin/submissions/" + encodeURIComponent(s.id) + "/publish", edits ? { edits } : {});
          S.submissions = S.submissions.filter((x) => x.id !== s.id);
          toast("Published. The review is on the website now.", "ok");
          await afterPublishOrDelete();
        } catch (e) {
          toast(e.message, "error");
          if (btnEl) { btnEl.disabled = false; btnEl.textContent = edits ? "Publish with these changes" : "Publish"; }
        } finally { busy = false; }
      }
      async function del() {
        const ok = await ask({ title: "Delete this review?", text: "It will not be published" + (sd.photo ? ", and the photo sent with it is deleted" : "") + ". This can't be undone.", ok: "Delete", danger: true });
        if (!ok) return;
        try {
          await api("DELETE", "/api/admin/submissions/" + encodeURIComponent(s.id));
          S.submissions = S.submissions.filter((x) => x.id !== s.id);
          toast("The review was deleted.", "ok");
          await afterPublishOrDelete();
        } catch (e) { toast(e.message, "error"); }
      }
      function view() {
        el.replaceChildren();
        const pubB = btn("Publish", () => publish(null, pubB), "btn-primary");
        addKids(el, [
          h("div", { class: "sub-head" }, [stars(sd.stars), h("span", { class: "sub-date", text: "Sent " + fmtWhen(s.createdAt) })]),
          flags.length ? h("p", { class: "flag" }, [h("strong", { text: "⚠ Check this one: " }), flags.map(flagText).join(" and ") + ". Use \"Edit first\" to remove phone numbers or links before publishing."]) : null,
          h("blockquote", { class: "sub-text", dir: "auto", text: sd.text || "(no text)" }),
          h("p", { class: "sub-meta", text: (sd.name ? "Name: " + sd.name : "No name") + " · " + (sd.gameId ? "Game: " + gameName(sd.gameId) : "No game chosen") }),
          sd.photo ? pic(sd.photo, "Photo sent with this review", "sub-photo") : null,
          h("div", { class: "actions" }, [pubB, btn("Edit first", edit), btn("Delete", del, "btn-danger-ghost")]),
        ]);
      }
      function edit() {
        const e = { name: sd.name || "", text: sd.text || "", stars: sd.stars || 5, gameId: sd.gameId || null, lang: sd.lang || guessLang(sd.text) };
        let photo = { mode: "keep", ref: null };
        let langTouched = false;
        const langSel = select([["en", "English"], ["ar", "Arabic"]], e.lang, (v) => { e.lang = v; langTouched = true; });
        const pubB = btn("Publish with these changes", () => {
          if (!e.text.trim()) { toast("Please keep some review text.", "error"); return; }
          const edits = { name: e.name.trim(), text: e.text, stars: e.stars, gameId: e.gameId, lang: e.lang };
          if (photo.mode === "remove") edits.removePhoto = true;
          else if (photo.mode === "replace") edits.photo = photo.ref;
          publish(edits, pubB);
        }, "btn-primary");
        el.replaceChildren();
        addKids(el, [
          h("h3", { class: "sub-title", text: "Edit before publishing" }),
          flags.length ? h("p", { class: "flag", text: "⚠ " + cap(flags.map(flagText).join(" and ")) + "." }) : null,
          group("Stars", starInput(e.stars, (n) => { e.stars = n; })),
          textField("Review text", e.text, (v) => { e.text = v; if (!langTouched) { e.lang = guessLang(v); langSel.value = e.lang; } }, { multiline: true, rows: 5, max: 1000, dir: "auto" }),
          textField("Name", e.name, (v) => { e.name = v; }, { max: 40, hint: "First name and maybe an initial, like \"Sara M.\". Leave empty for no name." }),
          h("div", { class: "row-2" }, [field("Language", langSel), field("Game", gameSelect(e.gameId, (v) => { e.gameId = v; }))]),
          group("Photo", imagePicker({
            value: sd.photo || null, nullable: true, emptyText: "No photo", removeText: "Don't publish this photo",
            keepText: "Press \"Publish with these changes\" to use this.",
            onChange: (ref) => { photo = ref ? { mode: "replace", ref } : { mode: "remove", ref: null }; },
          }), sd.photo ? "The photo the visitor sent. You can publish the review without it, or with a different photo." : null),
          h("div", { class: "actions" }, [pubB, btn("Cancel", view, "btn-ghost")]),
        ]);
        const first = el.querySelector("textarea");
        if (first) first.focus();
      }
      view();
      return el;
    }

    // Published reviews
    const avgEl = h("p", { class: "card-intro" });
    function paintAverage() {
      const shown = S.reviews.filter((r) => r.visible !== false);
      if (!shown.length) { avgEl.textContent = "No reviews on the website yet."; return; }
      const avg = shown.reduce((a, r) => a + (Number(r.stars) || 0), 0) / shown.length;
      avgEl.textContent = "Average " + (Math.round(avg * 10) / 10) + " out of 5 from " + shown.length + " review" + (shown.length === 1 ? "" : "s") + " on the website. The website shows the newest first.";
    }
    const list = itemList({
      kind: "reviews", noun: "review",
      nameOf: (r) => "review by " + (r.name || "a guest"),
      info: reviewInfo,
      thumbOf: (r) => (r.photo ? r.photo : { letter: Array.from(String(r.name || "?").trim() || "?")[0].toUpperCase() }),
      onEdit: (r) => openEditor(r),
      deleteText: (r) => (r.photo ? "Its photo is deleted too." : ""),
      afterReorder: () => {
        const before = S.reviews.map((r) => r.id).join();
        sortReviewsLocal();
        if (S.reviews.map((r) => r.id).join() !== before) {
          list.paint();
          toast("The website always shows newer reviews first, so only reviews with the same date can swap places. To move a review up, change its date.", "info");
        }
      },
      afterChange: paintAverage,
      emptyText: "No published reviews yet.",
    });
    V.reviews = list;
    function openEditor(r) {
      const done = {
        close: () => host.leave(),
        saved: (saved) => { list.paint(); paintAverage(); host.swap(() => reviewEditor(saved, done)); },
        remove: async (rv) => {
          const ok = await ask({ title: "Delete this review?", text: ["It's taken off the website" + (rv.photo ? " and its photo is deleted" : "") + ".", "This can't be undone. Tip: switch off \"Show this review on the website\" instead if you might want it back."], ok: "Delete", danger: true });
          if (!ok) return;
          try {
            await api("DELETE", "/api/admin/reviews/" + encodeURIComponent(rv.id));
            S.reviews = S.reviews.filter((x) => x.id !== rv.id);
            await host.leave(true);
            list.paint(); paintAverage();
            toast("The review was deleted.", "ok");
          } catch (e) { toast(e.message, "error"); }
        },
      };
      return host.open(() => reviewEditor(r, done));
    }
    const gUrl = S.settings.contact && safeUrl(S.settings.contact.googleReviewsUrl);
    addKids(listView, [
      h("section", { class: "card card-pending" }, [pendingTitle, pendingBox]),
      card("On the website", null, [
        avgEl,
        list.el,
        h("div", { class: "actions" }, [
          btn("+ Add a review (from Google or Instagram)", () => openEditor(null), "btn-add"),
          gUrl && /^https:/.test(gUrl) ? h("a", { class: "btn btn-ghost", href: gUrl, target: "_blank", rel: "noopener", text: "Open your Google reviews" }) : null,
        ]),
      ]),
      reviewShotsSection().el,
      card("Review settings", null, [
        featureSwitch("showReviews", "Show reviews on the website", "Turn off to hide the whole reviews section."),
        featureSwitch("reviewForm", "Let visitors write reviews", "Adds a \"Write a review\" button. New reviews wait above until you publish them."),
        !S.reviewFormReady ? notice("The review form isn't ready yet: its spam protection (Cloudflare Turnstile) hasn't been set up. Until then visitors won't see the \"Write a review\" button, even when this switch is on. The README explains the setup (step G).", "warn") : null,
      ]),
    ]);
    addKids(panel, [listView, editorView]);
    paintPending();
    paintAverage();
    list.paint();
  }

  // ---------- Opening hours ----------
  // Same rule as the website: when special dates overlap, the LAST matching one wins. The list is
  // put in date order when it's saved, so the preview sorts it the same way first.
  function hoursFor(hours, dateStr) {
    const list = arr(hours.special).filter((s) => s && s.date).slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    let sp = null;
    for (const s of list) if (dateStr >= s.date && dateStr <= (s.to || s.date)) sp = s;
    if (sp) return { special: sp, ranges: sp.closed ? [] : sortRanges(arr(sp.ranges)) };
    return { special: null, ranges: sortRanges(arr((hours.weekly || {})[dayKeyOf(dateStr)])) };
  }
  function sortRanges(r) { return r.slice().sort((a, b) => (toMin(a.open) || 0) - (toMin(b.open) || 0)); }
  function openState(hours, now) {
    const yest = hoursFor(hours, addDays(now.date, -1));
    for (const r of yest.ranges) { const c = toMin(r.close); if (c > 1440 && now.minutes < c - 1440) return { open: true, text: "closes at " + clock(c) }; }
    const today = hoursFor(hours, now.date);
    for (const r of today.ranges) {
      const o = toMin(r.open), c = toMin(r.close);
      if (o !== null && c !== null && now.minutes >= o && now.minutes < c) return { open: true, text: "closes at " + fmtTime(r.close) };
    }
    for (const r of today.ranges) { const o = toMin(r.open); if (o !== null && o > now.minutes) return { open: false, text: "opens today at " + clock(o) }; }
    for (let i = 1; i <= 14; i++) {
      const dt = addDays(now.date, i);
      const x = hoursFor(hours, dt);
      if (x.ranges.length) return { open: false, text: "opens " + (i === 1 ? "tomorrow" : DAY_NAMES[dayKeyOf(dt)]) + " at " + clock(toMin(x.ranges[0].open) || 0) };
    }
    return { open: false, text: "no opening hours in the next two weeks" };
  }
  // Live preview of the next 7 days in Amman, using the hours as typed (before saving).
  function hoursPreview(d) {
    const now = ammanNow();
    const st = openState(d, now);
    const rows = [];
    for (let i = 0; i < 7; i++) {
      const date = addDays(now.date, i);
      const x = hoursFor(d, date);
      rows.push(h("li", { class: i === 0 ? "pv-today" : null }, [
        h("span", { class: "pv-day", text: (i === 0 ? "Today · " : i === 1 ? "Tomorrow · " : "") + fmtDate(date, { year: undefined }) }),
        h("span", { class: "pv-hours", text: x.ranges.length ? x.ranges.map(fmtRange).join(", ") : "Closed" }),
        x.special ? tag(L(x.special.label) || "Special date", "tag-special") : null,
      ]));
    }
    return [
      h("h3", { class: "sub-title", text: "Preview (Amman time)" }),
      h("p", { class: "pv-now" }, [h("strong", { class: st.open ? "st-open" : "st-closed", text: st.open ? "Open now" : "Closed now" }), " · " + st.text]),
      h("ul", { class: "pv-list" }, rows),
      h("p", { class: "hint", text: "The preview changes as you type. Press Save to put the hours on the website." }),
    ];
  }
  // One or more "Opens … Closes …" rows. A closing time earlier than the opening time means after midnight.
  function rangesEditor(ranges, onChange) {
    const wrap = h("div", { class: "ranges" });
    function closeNote(r) {
      const c = toMin(r.close);
      if (c === null) return "";
      if (c === 1440) return "Closes at midnight (12:00 AM).";
      if (c > 1440) return "Closes after midnight, at " + clock(c) + " the next morning.";
      return "";
    }
    function row(r, i) {
      const openIn = input({ type: "time", value: toMin(r.open) === null ? "" : fromMin(toMin(r.open) % 1440), cls: "input-time" });
      const closeIn = input({ type: "time", value: toMin(r.close) === null ? "" : fromMin(toMin(r.close) % 1440), cls: "input-time" });
      const note = h("p", { class: "range-note", role: "status" });
      function upd() {
        const o = toMin(openIn.value), c = toMin(closeIn.value);
        if (o === null || c === null) { note.textContent = "Please choose both times."; return; }
        r.open = fromMin(o);
        r.close = fromMin(c <= o ? c + 1440 : c);
        note.textContent = closeNote(r);
        onChange();
      }
      openIn.addEventListener("change", upd);
      closeIn.addEventListener("change", upd);
      openIn.addEventListener("input", upd);
      closeIn.addEventListener("input", upd);
      note.textContent = closeNote(r);
      return h("div", { class: "range" }, [
        h("div", { class: "range-field" }, [h("label", { for: openIn.id, text: "Opens" }), openIn]),
        h("div", { class: "range-field" }, [h("label", { for: closeIn.id, text: "Closes" }), closeIn]),
        btn("Midnight", () => { closeIn.value = "00:00"; upd(); }, "btn-small btn-ghost", { "aria-label": "Close at midnight" }),
        ranges.length > 1 ? iconBtn(CROSS, "Remove this time", () => { ranges.splice(i, 1); onChange(); paint(); }, { class: "icon-danger" }) : null,
        note,
      ]);
    }
    function paint() {
      wrap.replaceChildren();
      ranges.forEach((r, i) => wrap.appendChild(row(r, i)));
      if (ranges.length < 4) {
        wrap.appendChild(btn("+ Add another time (for a break)", () => {
          const last = ranges[ranges.length - 1];
          const start = last ? Math.min(toMin(last.close) || 0, 1439) : 14 * 60;
          ranges.push({ open: fromMin(start % 1440), close: "24:00" });
          onChange();
          paint();
        }, "btn-small btn-ghost"));
      }
    }
    paint();
    return wrap;
  }
  function hoursSection() {
    return settingsSection({
      key: "hours", tab: "hours", title: "Opening hours",
      intro: "All times are Amman time. If a closing time is earlier than the opening time (for example 2:00 PM to 1:00 AM), it means after midnight.",
      empty: { weekly: {}, special: [] },
      build: (dr, mark, ctx) => {
        dr.weekly = isObj(dr.weekly) ? dr.weekly : {};
        DAYS.forEach((k) => { dr.weekly[k] = arr(dr.weekly[k]); });
        dr.special = arr(dr.special);
        const preview = h("div", { class: "preview" });
        const paintPreview = () => { preview.replaceChildren(); addKids(preview, hoursPreview(dr)); };
        const mk = () => { mark(); paintPreview(); };
        const days = h("div", { class: "days" });
        const memory = {};
        function dayRow(k) {
          const box = h("div", { class: "day" });
          if (dr.weekly[k].length) memory[k] = clone(dr.weekly[k]);
          function paint() {
            const open = dr.weekly[k].length > 0;
            box.replaceChildren();
            addKids(box, [
              h("div", { class: "day-head" }, [
                h("h4", { class: "day-name", text: DAY_NAMES[k] }),
                switchRow(open ? "Open" : "Closed", open, (v) => {
                  if (v) dr.weekly[k] = clone(memory[k] || [{ open: "14:00", close: "24:00" }]);
                  else { memory[k] = clone(dr.weekly[k]); dr.weekly[k] = []; }
                  mk(); paint();
                }),
                open ? btn("Copy to every day", async () => {
                  const ok = await ask({ title: "Copy " + DAY_NAMES[k] + "'s hours to every day?", text: "All the other days get the same opening hours.", ok: "Copy" });
                  if (!ok) return;
                  DAYS.forEach((o) => { dr.weekly[o] = clone(dr.weekly[k]); memory[o] = clone(dr.weekly[k]); });
                  mk(); paintDays();
                }, "btn-small btn-ghost") : null,
              ]),
              open ? rangesEditor(dr.weekly[k], mk) : h("p", { class: "closed-note", text: "Closed all day." }),
            ]);
          }
          paint();
          return box;
        }
        function paintDays() { days.replaceChildren(); DAYS.forEach((k) => days.appendChild(dayRow(k))); }
        paintDays();
        paintPreview();
        const today = ammanNow().date;
        const isPast = (x) => !!(x.to || x.date) && (x.to || x.date) < today;
        const party = S.settings.party || {};
        const endMin = toMin(party.latestEnd || "18:00");
        const endText = endMin === null ? "6:00 PM" : endMin % 1440 === 0 ? "midnight" : clock(endMin);
        return [
          preview,
          ...subTitle("Every week", "Use the Open / Closed switch for days you're closed."),
          days,
          ...subTitle("Special dates", "Ramadan, Eid, holidays… On these dates these hours are used instead of the weekly hours. If two special dates overlap, the one that starts later is used."),
          h("p", { class: "hint" }, "Short days, for example Ramadan: parties must end by " + endText + " (Packages & parties → Extras, rules & planner). If you open after that, the party planner has no party times on those days."),
          listEditor({
            items: dr.special, itemName: "special date", addText: "+ Add a special date", max: 100, onChange: mk,
            emptyText: "No special dates.",
            // Starts empty and open, so nothing is closed by mistake before a date is chosen.
            makeItem: () => ({ date: "", to: null, closed: false, ranges: [{ open: "14:00", close: "24:00" }], label: l10n() }),
            renderItem: (x, i, repaint) => {
              x.ranges = arr(x.ranges);
              const past = isPast(x);
              return [
                past ? h("p", { class: "tags" }, tag("This date has passed", "tag-hidden")) : null,
                l10nField("Name (optional)", x, "label", { max: 80, onChange: mk, placeholder: { en: "Eid al-Fitr", ar: "عيد الفطر" } }),
                h("div", { class: "row-2" }, [
                  field("From", dateInput(x.date, (v) => { x.date = v; mk(); })),
                  field("To (optional)", dateInput(x.to, (v) => { x.to = v || null; mk(); }), { hint: "Leave empty for one day only." }),
                ]),
                checkbox("Closed all day", x.closed, (v) => {
                  x.closed = v;
                  if (!v && !x.ranges.length) x.ranges = [{ open: "14:00", close: "24:00" }];
                  mk(); repaint();
                }),
                x.closed ? null : rangesEditor(x.ranges, mk),
              ];
            },
          }),
          dr.special.some(isPast) ? btn("Remove dates that have passed", () => {
            for (let i = dr.special.length - 1; i >= 0; i--) if (isPast(dr.special[i])) dr.special.splice(i, 1);
            mark();
            ctx.refresh();
          }, "btn-small btn-ghost") : null,
        ];
      },
      validate: (dr) => {
        const checkRanges = (rs, what) => {
          for (const r of rs) {
            const o = toMin(r.open), c = toMin(r.close);
            if (o === null || c === null) return what + ": please choose both the opening and closing time.";
            if (c > 30 * 60) return what + ": after midnight, closing can be at most 6:00 AM.";
            if (c <= o) return what + ": the closing time must be after the opening time.";
          }
          return null;
        };
        for (const k of DAYS) { const p = checkRanges(dr.weekly[k], DAY_NAMES[k]); if (p) return p; }
        for (let i = 0; i < dr.special.length; i++) {
          const x = dr.special[i];
          const what = "Special date " + (i + 1) + (L(x.label) ? " (" + L(x.label) + ")" : "");
          if (!/^\d{4}-\d{2}-\d{2}$/.test(x.date || "")) return what + ": please choose the date.";
          if (x.to && x.to < x.date) return what + ": the \"To\" date is before the \"From\" date.";
          if (!x.closed) { if (!x.ranges.length) return what + ": add opening times, or tick \"Closed all day\"."; const p = checkRanges(x.ranges, what); if (p) return p; }
        }
        return null;
      },
      prepare: (dr) => {
        DAYS.forEach((k) => { dr.weekly[k] = sortRanges(dr.weekly[k]); });
        dr.special = dr.special.map((x) => ({ date: x.date, to: x.to && x.to !== x.date ? x.to : null, closed: !!x.closed, ranges: x.closed ? [] : sortRanges(x.ranges), label: l10n(x.label) }))
          .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
        return dr;
      },
    });
  }
  function buildHoursTab(panel) {
    V.hours = hoursSection();
    panel.appendChild(V.hours.el);
  }

  // ---------- Site & texts ----------
  function normInstagram(v) {
    const s = String(v || "").trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/^@/, "").replace(/[/?#].*$/, "");
    return /^[A-Za-z0-9._]{1,30}$/.test(s) ? s : "";
  }
  function normTiktok(v) {
    const s = String(v || "").trim().replace(/^https?:\/\/(www\.|m\.)?tiktok\.com\//i, "").replace(/^@/, "").replace(/[/?#].*$/, "");
    return /^[A-Za-z0-9._]{1,30}$/.test(s) ? s : "";
  }
  // The whole link to the Facebook page ("" if it isn't a facebook.com link)
  function normFacebook(v) {
    let s = String(v || "").trim();
    if (/^(www\.|m\.|web\.)?(facebook\.com|fb\.com)\//i.test(s)) s = "https://" + s;
    try {
      const u = new URL(s);
      return u.protocol === "https:" && /^(www\.|m\.|web\.)?(facebook\.com|fb\.com)$/i.test(u.hostname) && u.pathname.length > 1 && !/[\s<>"'\\]/.test(s) ? u.toString() : "";
    } catch (e) { return ""; }
  }
  const isHttps = (u) => /^https:\/\/[^\s]+$/i.test(String(u || "").trim());
  // A label + control without a <label for> (for picture pickers and star buttons).
  function group(label, control, hint) {
    return h("div", { class: "field" }, [h("p", { class: "label", text: label }), hint ? h("p", { class: "hint", text: hint }) : null, control]);
  }

  function contactSection() {
    return settingsSection({
      key: "contact", tab: "site", title: "Contact details",
      intro: "Used by every Call, WhatsApp, Instagram, Facebook, TikTok and \"Get directions\" button on the website. WhatsApp, Instagram, Facebook and TikTok are also at the bottom of every page.",
      build: (dr, mark) => {
        dr.address = l10n(dr.address);
        // The website keeps numbers as 962…; here they're shown the local way (079 907 0409).
        if (normWhatsapp(dr.whatsapp)) dr.whatsapp = localPhone(dr.whatsapp);
        if (normWhatsapp(dr.phone)) dr.phone = localPhone(dr.phone);
        const tests = h("div", { class: "actions" });
        const waNote = h("p", { class: "hint phone-note" });
        const callNote = h("p", { class: "hint phone-note" });
        const paintTests = () => {
          tests.replaceChildren();
          const wa = normWhatsapp(dr.whatsapp), ig = normInstagram(dr.instagram), ph = normWhatsapp(dr.phone), tt = normTiktok(dr.tiktok), fb = normFacebook(dr.facebook);
          waNote.textContent = wa ? "Every WhatsApp button on the website opens a chat with " + localPhone(wa) + "." : "This doesn't look like a phone number yet. Example: 079 907 0409.";
          callNote.textContent = ph ? "The Call button dials " + localPhone(ph) + "." : String(dr.phone || "").trim() ? "This doesn't look like a phone number yet. Example: 079 907 0409." : "";
          addKids(tests, [
            wa ? h("a", { class: "btn btn-small btn-ghost", href: "https://wa.me/" + wa, target: "_blank", rel: "noopener", text: "Test WhatsApp" }) : null,
            ig ? h("a", { class: "btn btn-small btn-ghost", href: "https://www.instagram.com/" + ig + "/", target: "_blank", rel: "noopener", text: "Test Instagram" }) : null,
            tt ? h("a", { class: "btn btn-small btn-ghost", href: "https://www.tiktok.com/@" + tt, target: "_blank", rel: "noopener", text: "Test TikTok" }) : null,
            fb ? h("a", { class: "btn btn-small btn-ghost", href: fb, target: "_blank", rel: "noopener", text: "Test Facebook" }) : null,
            isHttps(dr.mapsUrl) ? h("a", { class: "btn btn-small btn-ghost", href: dr.mapsUrl.trim(), target: "_blank", rel: "noopener", text: "Test Maps link" }) : null,
            isHttps(dr.googleReviewsUrl) ? h("a", { class: "btn btn-small btn-ghost", href: dr.googleReviewsUrl.trim(), target: "_blank", rel: "noopener", text: "Test reviews link" }) : null,
          ]);
        };
        const later = debounce(paintTests, 300);
        const m = () => { mark(); later(); };
        paintTests();
        const withNote = (fieldEl, note) => { fieldEl.appendChild(note); return fieldEl; };
        return [
          h("div", { class: "row-2" }, [
            withNote(textField("WhatsApp number", dr.whatsapp, (v) => { dr.whatsapp = v; m(); }, { type: "tel", max: 20, hint: "07… is fine. Used by every \"Book on WhatsApp\" button and the party planner." }), waNote),
            textField("Phone number shown on the website", dr.phoneDisplay, (v) => { dr.phoneDisplay = v; m(); }, { max: 30, hint: "Written the way people read it, for example 079 907 0409. Shown under the WhatsApp and Call buttons." }),
          ]),
          h("div", { class: "row-2" }, [
            withNote(textField("Number for the Call button", dr.phone, (v) => { dr.phone = v; m(); }, { type: "tel", max: 20, hint: "07… or +962… are both fine." }), callNote),
            textField("Instagram name", dr.instagram, (v) => { dr.instagram = v; m(); }, { max: 60, spellcheck: false, hint: "Without @, for example fresheye_jo." }),
          ]),
          h("div", { class: "row-2" }, [
            textField("TikTok name", dr.tiktok, (v) => { dr.tiktok = v; m(); }, { max: 60, spellcheck: false, hint: "Without @, for example fresheye_jo. Leave it empty to hide the TikTok button." }),
            textField("Facebook page link", dr.facebook, (v) => { dr.facebook = v; m(); }, { type: "url", max: 300, spellcheck: false, hint: "Open your Facebook page, copy the address from the top of the browser and paste it here. It starts with https://www.facebook.com/. Leave it empty to hide the Facebook button." }),
          ]),
          l10nField("Address", dr, "address", { max: 200, onChange: mark }),
          textField("Google Maps link", dr.mapsUrl, (v) => { dr.mapsUrl = v; m(); }, { type: "url", spellcheck: false, hint: "Starts with https://. The \"Get directions\" button opens it." }),
          textField("Google reviews link", dr.googleReviewsUrl, (v) => { dr.googleReviewsUrl = v; m(); }, { type: "url", spellcheck: false, hint: "Where \"See all reviews on Google\" goes." }),
          tests,
        ];
      },
      validate: async (dr, ctx) => {
        if (!normWhatsapp(dr.whatsapp)) return "The WhatsApp number doesn't look right. Example: 079 907 0409.";
        if (String(dr.phone || "").trim() && !normWhatsapp(dr.phone)) return "The number for the Call button doesn't look right. Example: 079 907 0409.";
        if (String(dr.instagram || "").trim() && !normInstagram(dr.instagram)) return "The Instagram name may only use letters, numbers, dots and underscores.";
        if (String(dr.tiktok || "").trim() && !normTiktok(dr.tiktok)) return "The TikTok name may only use letters, numbers, dots and underscores.";
        if (String(dr.facebook || "").trim() && !normFacebook(dr.facebook)) return "The Facebook link must be the address of your Facebook page, starting with https://www.facebook.com/";
        if (String(dr.mapsUrl || "").trim() && !isHttps(dr.mapsUrl)) return "The Google Maps link must start with https://";
        if (String(dr.googleReviewsUrl || "").trim() && !isHttps(dr.googleReviewsUrl)) return "The Google reviews link must start with https://";
        // A new WhatsApp number: the other numbers often were the same old number. Offer to change them too.
        const oldWa = normWhatsapp(S.settings.contact && S.settings.contact.whatsapp), newWa = normWhatsapp(dr.whatsapp);
        if (oldWa && newWa !== oldWa) {
          const show = normWhatsapp(dr.phoneDisplay) === oldWa, call = normWhatsapp(dr.phone) === oldWa;
          if (show || call) {
            const what = show && call ? "The phone number shown on the website and the number for the Call button are" : show ? "The phone number shown on the website is" : "The number for the Call button is";
            const yes = await ask({
              title: "Change the other number too?",
              text: ["You changed the WhatsApp number to " + localPhone(newWa) + ".", what + " still the old number, " + localPhone(oldWa) + ". Change " + (show && call ? "them" : "it") + " to " + localPhone(newWa) + " too?"],
              ok: "Yes, change " + (show && call ? "them" : "it") + " too", cancel: "No, keep the old number",
            });
            if (yes) { if (show) dr.phoneDisplay = localPhone(newWa); if (call) dr.phone = localPhone(newWa); ctx.refresh(); }
          }
        }
        return null;
      },
      prepare: (dr) => {
        dr.whatsapp = normWhatsapp(dr.whatsapp);
        dr.phone = normWhatsapp(dr.phone) ? "+" + normWhatsapp(dr.phone) : "";
        dr.instagram = normInstagram(dr.instagram);
        dr.tiktok = normTiktok(dr.tiktok);
        dr.facebook = normFacebook(dr.facebook);
        dr.mapsUrl = String(dr.mapsUrl || "").trim();
        dr.googleReviewsUrl = String(dr.googleReviewsUrl || "").trim();
        dr.phoneDisplay = toWestern(dr.phoneDisplay).trim();
        return dr;
      },
    });
  }

  function brandSection() {
    const def = S.defaults.brand || {};
    return settingsSection({
      key: "brand", tab: "site", title: "Name and logo",
      build: (dr, mark, ctx) => {
        dr.taglineAlternates = arr(dr.taglineAlternates);
        return [
          l10nField("Short name", dr, "name", { max: 40, onChange: mark }),
          l10nField("Full name", dr, "fullName", { max: 80, onChange: mark }),
          l10nField("Tagline", dr, "tagline", { max: 140, onChange: mark, hint: "The main slogan of the website." }),
          ...subTitle("Other taglines", "Kept here so you can switch to one of them later."),
          listEditor({
            items: dr.taglineAlternates, itemName: "tagline", addText: "+ Add another tagline", max: 10, makeItem: () => l10n(), onChange: mark,
            renderItem: (x, i) => [
              l10nField("Other tagline " + (i + 1), dr.taglineAlternates, i, { max: 140, onChange: mark }),
              btn("Use this as the main tagline", () => {
                const main = l10n(dr.tagline);
                dr.tagline = l10n(dr.taglineAlternates[i]);
                dr.taglineAlternates[i] = main;
                mark();
                ctx.refresh();
                toast("Swapped. Press Save to use the new tagline.", "info");
              }, "btn-small btn-ghost"),
            ],
          }),
          ...subTitle("Logo and icons", "Pictures with a see-through background stay see-through."),
          h("div", { class: "row-2" }, [
            group("Logo (top of the page)", imagePicker({ value: dr.logo, format: "png", max: 1200, defaultValue: def.logo, onChange: (r) => { dr.logo = r; mark(); } }), "Made for a dark background."),
            group("Icon", imagePicker({ value: dr.icon, format: "png", max: 512, defaultValue: def.icon, onChange: (r) => { dr.icon = r; mark(); } }), "The small square version of the logo."),
            group("Browser tab icon", imagePicker({ value: dr.favicon, format: "png", max: 512, defaultValue: def.favicon, onChange: (r) => { dr.favicon = r; mark(); } }), "A square picture, shown in the browser tab."),
            group("Link preview picture", imagePicker({ value: dr.ogImage, max: 1200, defaultValue: def.ogImage, wide: true, onChange: (r) => { dr.ogImage = r; mark(); } }), "Shown when someone shares the website on WhatsApp, Facebook… Best size 1200 × 630."),
          ]),
        ];
      },
      validate: (dr) => (!dr.name.en.trim() && !dr.name.ar.trim() ? "Please type the short name." : !dr.fullName.en.trim() && !dr.fullName.ar.trim() ? "Please type the full name." : null),
      prepare: (dr) => { dr.taglineAlternates = dr.taglineAlternates.filter((x) => x.en.trim() || x.ar.trim()); return dr; },
    });
  }

  function seoSection() {
    return settingsSection({
      key: "seo", tab: "site", title: "Google and link previews",
      intro: "How the website appears in Google search results and when its link is shared. Google and link previews (WhatsApp, Facebook, Instagram) use the English title and description. The Arabic ones are used in the browser tab when a visitor switches the website to Arabic.",
      build: (dr, mark) => {
        const pv = h("div", { class: "serp", "aria-label": "Preview of a Google result" });
        const paint = () => {
          pv.replaceChildren();
          addKids(pv, [
            h("p", { class: "serp-url", text: location.host || "fresheyejo.com" }),
            h("p", { class: "serp-title", text: dr.title.en || "(no title)" }),
            h("p", { class: "serp-desc", text: dr.description.en || "(no description)" }),
          ]);
        };
        const m = () => { mark(); paint(); };
        const out = [
          l10nField("Page title", dr, "title", { max: 70, onChange: m, hint: "Up to 70 letters. Shown as the blue link in Google and in the browser tab." }),
          l10nField("Description", dr, "description", { max: 160, multiline: true, rows: 3, onChange: m, hint: "Up to 160 letters. Shown under the title in Google." }),
          h("p", { class: "label", text: "Preview (English)" }),
          pv,
        ];
        paint();
        return out;
      },
    });
  }

  function announcementSection() {
    return settingsSection({
      key: "announcement", tab: "site", title: "Announcement bar",
      intro: "A thin bar at the very top of the website, for news like \"Open on Eid from 12 PM\".",
      build: (dr, mark) => {
        dr.text = l10n(dr.text);
        dr.link = typeof dr.link === "string" ? dr.link : "";
        let mode = !dr.link ? "" : dr.link.charAt(0) === "#" ? dr.link : "url";
        if (mode !== "" && mode !== "url" && !SECTION_LINKS.some((x) => x[0] === mode)) mode = "url";
        const urlBox = h("div", { hidden: mode !== "url" }, textField("Web address", mode === "url" ? dr.link : "", (v) => { dr.link = v.trim(); mark(); }, { type: "url", spellcheck: false, hint: "Starts with https://" }));
        return [
          switchRow("Show the announcement bar", !!dr.on, (v) => { dr.on = v; mark(); }),
          l10nField("Text", dr, "text", { max: 200, onChange: mark, placeholder: { en: "Open on Eid from 12 PM!", ar: "مفتوحين بالعيد من الساعة 12 الظهر!" } }),
          field("When someone taps the bar, go to", select([["", "Nowhere (no link)"]].concat(SECTION_LINKS.map(([v, t]) => [v, "This website: " + t]), [["url", "Another web address…"]]), mode, (v) => {
            mode = v;
            urlBox.hidden = v !== "url";
            dr.link = v === "url" ? "" : v;
            if (v === "url") { const i = urlBox.querySelector("input"); if (i) { i.value = ""; i.focus(); } }
            mark();
          })),
          urlBox,
        ];
      },
      validate: (dr) => {
        if (dr.on && !dr.text.en.trim() && !dr.text.ar.trim()) return "Please type the announcement text, or switch the bar off.";
        if (dr.link && dr.link.charAt(0) !== "#" && !isHttps(dr.link)) return "The web address must start with https://";
        return null;
      },
    });
  }

  function trustSection() {
    return settingsSection({
      key: "trust", tab: "site", title: "Trust bar", empty: [],
      intro: "The row of short promises under the scroll hero, like \"Safe for kids\" and \"Free parking\".",
      build: (list, mark) => listEditor({
        items: list, itemName: "item", addText: "+ Add an item", max: 12, onChange: mark,
        makeItem: () => ({ icon: "star", text: l10n() }),
        renderItem: (x) => [
          field("Icon", select(TRUST_ICONS, x.icon || "star", (v) => { x.icon = v; mark(); }), { hint: "The small picture in front of the text." }),
          l10nField("Text", x, "text", { max: 80, onChange: mark }),
        ],
      }),
      validate: (list) => { const i = list.findIndex((x) => !x.text.en.trim() && !x.text.ar.trim()); return i >= 0 ? "Trust bar item " + (i + 1) + " needs a text (or remove it)." : null; },
    });
  }

  function faqSection() {
    return settingsSection({
      key: "faq", tab: "site", title: "Questions (FAQ)", empty: [],
      intro: "Questions and answers near the bottom of the website. \"Please check\" marks answers that we wrote for you as a starting point.",
      build: (list, mark) => [
        h("p", { class: "hint" }, "Tip: in an answer you can write {time} for the time parties must end by, and {hours} for the longest party in hours. The website fills them in from Packages & parties → Extras, rules & planner, so the answer stays right when you change those settings. Prices typed into answers are not hidden by \"Hide all prices\"."),
        listEditor({
          items: list, itemName: "question", addText: "+ Add a question", max: 60, onChange: mark,
          makeItem: () => ({ q: l10n(), a: l10n(), draft: false }),
          renderItem: (x, i, repaint) => {
            const edited = () => { x.draft = false; mark(); };
            return [
              x.draft ? h("div", { class: "draft-line" }, [tag("Please check this answer", "tag-draft"), btn("It's correct", () => { x.draft = false; mark(); repaint(); }, "btn-small")]) : null,
              l10nField("Question " + (i + 1), x, "q", { max: 200, onChange: edited }),
              l10nField("Answer", x, "a", { max: 2000, multiline: true, rows: 4, onChange: edited }),
            ];
          },
        }),
      ],
      validate: (list) => { const i = list.findIndex((x) => !x.q.en.trim() && !x.q.ar.trim()); return i >= 0 ? "Question " + (i + 1) + " is empty. Type the question or remove it." : null; },
      prepare: (list) => list.map((x) => { const o = { q: x.q, a: x.a, draft: !!x.draft }; if (x.id) o.id = x.id; return o; }),
    });
  }

  function stepsSection() {
    return settingsSection({
      key: "steps", tab: "site", title: "How to book", empty: [],
      intro: "The numbered steps in the \"How to book\" section.",
      build: (list, mark) => listEditor({
        items: list, itemName: "step", addText: "+ Add a step", max: 12, onChange: mark,
        makeItem: () => ({ title: l10n(), text: l10n() }),
        renderItem: (x, i) => [
          l10nField("Step " + (i + 1) + " title", x, "title", { max: 80, onChange: mark }),
          l10nField("Text", x, "text", { max: 400, multiline: true, rows: 2, onChange: mark }),
        ],
      }),
      validate: (list) => { const i = list.findIndex((x) => !x.title.en.trim() && !x.title.ar.trim()); return i >= 0 ? "Step " + (i + 1) + " needs a title (or remove it)." : null; },
      prepare: (list) => list.map((x) => { const o = { title: x.title, text: x.text }; if (x.id) o.id = x.id; return o; }),
    });
  }

  // Friendly names for every text on the website (CONTRACTS §7).
  const TEXT_LABELS = {
    "a11y.skip": "\"Skip to content\" link", "a11y.menu": "Menu button", "a11y.close": "Close button", "a11y.prev": "Previous button", "a11y.next": "Next button",
    "a11y.whatsapp": "Floating WhatsApp button", "a11y.langToggle": "Language button", "a11y.stars": "Star rating",
    "lang.switchTo": "Language button text", "loading": "Loading message",
    "nav.games": "Menu: Games", "nav.parties": "Menu: Birthdays", "nav.hours": "Menu: Hours", "nav.reviews": "Menu: Reviews", "nav.faq": "Menu: FAQ", "nav.contact": "Menu: Contact",
    "header.book": "Book button in the top bar", "announce.close": "Close button of the announcement bar",
    "hero.prev": "Previous game arrow (screen readers)", "hero.next": "Next game arrow (screen readers)", "hero.allGames": "\"View all games\" link (goes to the All games page)",
    "allgames.title": "All games page: title (also in the browser tab)", "allgames.subtitle": "All games page: subtitle", "allgames.home": "All games page: \"Home\" link at the top",
    "allgames.filter": "All games page: name of the game type buttons (screen readers)", "allgames.all": "All games page: \"All\" button", "allgames.count": "All games page: how many games are shown",
    "allgames.photos": "All games page: \"See all photos\" button", "allgames.empty": "All games page: when there are no games",
    "hero.kicker": "Small line above each game name", "hero.scrollHint": "\"Scroll\" hint", "hero.level": "Level counter", "hero.jump": "Jump to a level (screen readers)",
    "hero.book": "Book button in the scroll hero", "hero.details": "Details button", "hero.skip": "Skip the scroll hero", "hero.finalKicker": "Small line on the last level", "hero.levels": "Level buttons (screen readers)",
    "cat.vr": "Category: VR", "cat.laser-tag": "Category: Laser Tag", "cat.interactive": "Category: Interactive", "cat.arcade": "Category: Arcade",
    "badge.new": "Label: New", "badge.popular": "Label: Most popular", "badge.closed": "Label: Temporarily closed", "badge.soon": "Label: Coming soon",
    "price.ask": "When there's no price", "price.currency": "Currency", "price.range": "Price range", "price.from": "Starting price", "price.perPerson": "\"per person\"",
    "game.book": "Book on WhatsApp button (game window and How to book)", "game.share": "Game window: Share button", "game.close": "Game window: Close button", "game.photo": "Game window: photo counter",
    "game.video": "Game window: video", "game.unavailable": "Note on closed or coming-soon games",
    "game.fullscreen": "Game window: full screen button", "game.prices": "Game window: prices heading", "game.noMedia": "When a game has no photos yet",
    "toast.copied": "\"Link copied\" message", "toast.copyFailed": "\"Couldn't copy\" message",
    "party.title": "Birthdays section title", "party.subtitle": "Birthdays section subtitle", "party.perPerson": "Packages: per person", "party.includes": "\"Includes\" heading",
    "party.choose": "Choose package button", "party.poster": "\"See the poster\" button", "party.galleryTitle": "Birthday photos: title above them", "party.galleryPhoto": "Birthday photos: name of a photo without a description (screen readers)", "party.poster.title": "Poster window title (screen readers)", "party.extrasTitle": "Extras heading", "party.rulesTitle": "Party rules heading",
    "planner.title": "Party planner title (also a button in How to book)", "planner.subtitle": "Party planner subtitle", "planner.package": "Package field", "planner.kids": "Number of kids field",
    "planner.extras": "Extras field", "planner.date": "Date field", "planner.time": "Time field", "planner.total": "Estimated total", "planner.note": "Note under the total",
    "planner.send": "Send on WhatsApp button", "planner.endBy": "\"Must end by\" note", "planner.noPrices": "Text when prices are hidden",
    "planner.none": "\"None\" (no extras chosen)", "planner.pickDate": "\"Choose a date first\" message", "planner.closedDay": "\"We're closed on this day\" message",
    "planner.kidsMinus": "One kid less button (screen readers)", "planner.kidsPlus": "One kid more button (screen readers)",
    "extra.perParty": "Extras: per party", "extra.perKid": "Extras: per kid",
    "hours.title": "Opening hours title", "hours.today": "\"Today\" label", "hours.closed": "\"Closed\" label", "hours.midnight": "\"Midnight\" label",
    "hours.special": "Special dates heading", "hours.weekly": "Weekly hours heading",
    "status.open": "\"Open now\" badge", "status.closed": "\"Closed\" badge", "status.opensAt": "Opens later today", "status.opensDay": "Opens on another day", "status.closesAt": "Closes at",
    "day.sun": "Sunday", "day.mon": "Monday", "day.tue": "Tuesday", "day.wed": "Wednesday", "day.thu": "Thursday", "day.fri": "Friday", "day.sat": "Saturday",
    "visit.title": "Visit us title", "visit.directions": "Get directions button", "visit.parking": "Parking note",
    "reviews.title": "Reviews title", "reviews.subtitle": "Reviews subtitle", "reviews.average": "Average rating line", "reviews.more": "\"Show more\" button",
    "reviews.write": "\"Write a review\" button", "reviews.empty": "When there are no reviews", "reviews.google": "\"See all reviews on Google\" link",
    "reviews.source.google": "Tag: Google review", "reviews.source.site": "Tag: review from this website", "reviews.source.instagram": "Tag: Instagram review",
    "reviews.photo": "Review photo (screen readers)", "reviews.guest": "Name shown when a review has no name",
    "reviews.shotAlt": "Review screenshot without a description (screen readers)",
    "form.title": "Review form title", "form.stars": "Stars field", "form.text": "Review text field", "form.textHint": "Hint under the review text", "form.name": "Name field",
    "form.game": "Game field", "form.gameNone": "\"No game\" choice", "form.photo": "Photo field", "form.photoHint": "Hint under the photo field",
    "form.noContact": "\"No phone numbers\" note", "form.submit": "Send button", "form.sending": "\"Sending…\" message", "form.thanks": "Thank-you message",
    "form.error": "Error message", "form.tooMany": "\"Too many reviews\" message", "form.cancel": "Cancel button", "form.removePhoto": "Remove photo button",
    "form.starsNeeded": "\"Choose the stars\" message", "form.textNeeded": "\"Write a few words\" message", "form.contactFound": "\"Remove phone numbers\" message",
    "form.check": "\"Complete the quick check\" message", "form.photoError": "\"Photo couldn't be used\" message", "form.offline": "\"Only from the live website\" message",
    "book.title": "How to book title", "book.subtitle": "How to book subtitle", "faq.title": "FAQ title",
    "contact.title": "Contact title", "contact.whatsapp": "WhatsApp button", "contact.call": "Call button", "contact.instagram": "Instagram button",
    "contact.facebook": "Facebook button", "contact.tiktok": "TikTok button",
    "footer.rights": "Copyright line", "footer.hoursLink": "Opening hours link in the footer", "footer.follow": "\"Follow us\" title at the bottom of every page",
    "a11y.breadcrumb": "Screen-reader name of the \"Home / All games\" links",
    "a11y.hero": "Screen-reader name of the scroll hero", "a11y.heroRole": "Screen-reader word for the scroll hero", "a11y.slide": "Screen-reader word for a gallery photo", "a11y.trust": "Screen-reader name of the \"Why Fresheye\" bar", "a11y.mainNav": "Screen-reader name of the top menu", "a11y.footerNav": "Screen-reader name of the footer links", "planner.dateRange": "\"Choose a date within a year\" message", "planner.noTimes": "\"No party times on this day\" message", "planner.noTimesShort": "\"No party times\" (time list)", "form.photoTooBig": "\"Photo is too big\" message", "form.checkFailed": "\"Security check didn't pass\" message", "form.closed": "\"Reviews can't be sent right now\" message", "share.link": "\"Link to this game\" box", "share.whatsapp": "\"Share on WhatsApp\" button",
    "wa.general": "General WhatsApp message", "wa.game": "WhatsApp message for a game", "wa.party": "WhatsApp message for a party",
  };
  const TEXT_GROUPS = [
    [["hero."], "Scroll hero (top of the page)"],
    [["allgames."], "All games page (fresheyejo.com/games)"],
    [["header.", "nav.", "announce.", "lang.", "loading"], "Menu and top bar"],
    [["cat.", "badge.", "game.", "price."], "Games and prices"],
    [["party.", "planner.", "extra."], "Birthday parties and party planner"],
    [["hours.", "status.", "day.", "visit."], "Opening hours and visiting"],
    [["reviews.", "form."], "Reviews and the review form"],
    [["book.", "faq."], "How to book and questions"],
    [["contact.", "footer."], "Contact and footer"],
    [["wa."], "WhatsApp messages (typed for the customer)"],
    [["toast."], "Small pop-up messages"],
    [["a11y."], "Labels for screen readers (blind visitors)"],
  ];
  // Where a text shows up, when that isn't clear from its name. The text search finds these too.
  const TEXT_WHERE = {
    "header.book": "The button in the top bar. Also used on the last level of the scroll hero when its button text is empty.",
    "hero.book": "The Book button on each game in the scroll hero.",
    "hero.allGames": "At the top of the scroll hero. Opens the All games page, where every game is shown with all its photos, text and prices.",
    "allgames.count": "Shown after choosing a game type. {n} = games shown, {total} = all games.",
    "allgames.photos": "{n} = the number of photos and videos of the game.",
    "contact.whatsapp": "Also the floating WhatsApp button and the WhatsApp button at the bottom of every page.",
    "game.book": "The WhatsApp button in the game window, and also in the \"How to book\" section.",
    "planner.title": "Also the \"Plan your party\" button in the \"How to book\" section.",
    "game.unavailable": "Shown instead of the Book button on games marked \"Temporarily closed\" or \"Coming soon\".",
    "visit.directions": "In the opening hours part and in Contact.",
    "planner.endBy": "{time} = the time parties must end by, {hours} = the longest party (Packages & parties → Extras, rules & planner).",
    "price.ask": "Also shown everywhere while \"Hide all prices\" is on.",
    "reviews.shotAlt": "Read out to blind visitors for a screenshot without a description. {n} = the number of the screenshot.",
  };
  // Short button and label texts: a limit keeps them on one line on a phone.
  const SHORT_TEXTS = { "header.book": 16, "hero.book": 16, "hero.details": 16, "hero.skip": 20, "lang.switchTo": 12, "game.share": 16, "game.close": 16, "party.choose": 24, "party.poster": 24, "reviews.more": 24, "reviews.write": 24, "contact.whatsapp": 24, "contact.call": 24, "contact.instagram": 24, "contact.facebook": 24, "contact.tiktok": 24, "hero.allGames": 20, "allgames.all": 16, "footer.follow": 24, "visit.directions": 24 };
  const SHORT_GROUPS = [["nav.", 20], ["cat.", 20], ["badge.", 20], ["status.open", 16], ["status.closed", 16]];
  function shortMax(k) {
    if (SHORT_TEXTS[k]) return SHORT_TEXTS[k];
    const g = SHORT_GROUPS.find(([p]) => (p.slice(-1) === "." ? k.indexOf(p) === 0 : k === p));
    return g ? g[1] : 0;
  }
  function textLabel(k) { return TEXT_LABELS[k] || "Other text: " + k.replace(/[._-]+/g, " "); }
  const placeholdersOf = (s) => String(s || "").match(/\{[a-zA-Z0-9_]+\}/g) || [];

  function textsSection() {
    return settingsSection({
      key: "texts", tab: "site", title: "All texts",
      intro: "Every small text on the website, in English and Arabic. If an Arabic box is empty, the English text is shown.",
      build: (dr, mark) => {
        const defs = isObj(S.defaults.texts) ? S.defaults.texts : {};
        const keys = Array.from(new Set(Object.keys(defs).concat(Object.keys(dr))));
        keys.forEach((k) => { dr[k] = l10n(dr[k]); });
        const groups = TEXT_GROUPS.map(([prefixes, label]) => ({ label, keys: [] }));
        const other = { label: "Other texts", keys: [] };
        keys.forEach((k) => {
          const gi = TEXT_GROUPS.findIndex(([prefixes]) => prefixes.some((p) => (p.slice(-1) === "." ? k.indexOf(p) === 0 : k === p)));
          (gi >= 0 ? groups[gi] : other).keys.push(k);
        });
        if (other.keys.length) groups.push(other);
        const search = input({ type: "search", placeholder: "Search, for example \"Book now\"", cls: "input-search" });
        search.setAttribute("aria-label", "Search the texts");
        const found = h("p", { class: "hint", role: "status" });
        const groupEls = groups.filter((g) => g.keys.length).map((g) => {
          const rows = g.keys.map((k) => textRow(k));
          const det = h("details", { class: "tgroup" }, [h("summary", { class: "tgroup-sum" }, [h("span", { text: g.label }), h("span", { class: "tgroup-count", text: g.keys.length + " texts" })])].concat(rows.map((r) => r.el)));
          return { det, rows };
        });
        function textRow(k) {
          const def = l10n(defs[k]);
          const v = dr[k];
          const multi = /\n/.test(def.en + def.ar + v.en + v.ar) || def.en.length > 70 || v.en.length > 70;
          const ph = placeholdersOf(def.en);
          const short = shortMax(k);
          const where = TEXT_WHERE[k] || "";
          const ins = {};
          const resetB = btn("Reset to starting text", () => {
            v.en = def.en; v.ar = def.ar;
            LANGS.forEach((lang) => { ins[lang].value = v[lang]; ins[lang].dispatchEvent(new Event("input")); });
            changed();
          }, "btn-small btn-ghost");
          const changed = () => { resetB.hidden = v.en === def.en && v.ar === def.ar; mark(); };
          const cols = LANGS.map((lang) => {
            const el = input({ value: v[lang], multiline: multi, rows: multi ? Math.min(8, Math.max(2, (v[lang].match(/\n/g) || []).length + 2)) : undefined, lang, dir: lang === "ar" ? "rtl" : "ltr", max: short || 1000, placeholder: lang === "ar" ? "Empty = shows the English" : "", onInput: (val) => { v[lang] = val; changed(); } });
            ins[lang] = el;
            return h("div", { class: "l10n-col" }, [h("label", { class: "lang-tag", for: el.id, text: lang === "en" ? "English" : "Arabic · عربي" }), short ? withCount(el, short) : el]);
          });
          resetB.hidden = v.en === def.en && v.ar === def.ar;
          const el = h("div", { class: "trow", "data-key": k }, [
            h("div", { class: "trow-head" }, [h("span", { class: "trow-label", text: textLabel(k) })]),
            where ? h("p", { class: "hint", text: where }) : null,
            short ? h("p", { class: "hint", text: "Keep it short (up to " + short + " letters), so it fits on one line on a phone." }) : null,
            ph.length ? h("p", { class: "hint", text: "Keep " + ph.join(" ") + " exactly as written: " + (ph.length === 1 ? "it's" : "they're") + " filled in automatically." }) : null,
            h("div", { class: "l10n-row" }, cols),
            def.en || def.ar ? h("p", { class: "trow-default" }, [h("span", { text: "Starting text: " }), h("span", { text: def.en }), def.ar ? h("span", { class: "trow-default-ar", lang: "ar", dir: "rtl", text: def.ar }) : null]) : null,
            resetB,
          ]);
          const hay = () => (k + " " + textLabel(k) + " " + where + " " + v.en + " " + v.ar + " " + def.en + " " + def.ar).toLowerCase();
          return { el, hay };
        }
        function filter() {
          const q = search.value.trim().toLowerCase();
          let n = 0;
          groupEls.forEach((ge) => {
            let any = 0;
            ge.rows.forEach((r) => { const hit = !q || r.hay().indexOf(q) >= 0; r.el.hidden = !hit; if (hit) any++; });
            ge.det.hidden = !any;
            if (q) ge.det.open = any > 0;
            n += any;
          });
          found.textContent = q ? (n ? n + " text" + (n === 1 ? "" : "s") + " found." : "Nothing found.") : "";
        }
        search.addEventListener("input", debounce(filter, 150));
        return [h("div", { class: "search-row" }, [search, found]), h("div", { class: "tgroups" }, groupEls.map((g) => g.det))];
      },
      validate: async (dr) => {
        const defs = isObj(S.defaults.texts) ? S.defaults.texts : {};
        const missing = [];
        for (const k of Object.keys(dr)) {
          const need = placeholdersOf(defs[k] && defs[k].en);
          for (const lang of LANGS) {
            const val = dr[k][lang];
            if (!val) continue;
            const lost = need.filter((p) => val.indexOf(p) < 0);
            if (lost.length) missing.push(textLabel(k) + " (" + (lang === "en" ? "English" : "Arabic") + "): " + lost.join(" "));
          }
        }
        const emptyEn = Object.keys(dr).find((k) => !dr[k].en.trim() && !dr[k].ar.trim() && defs[k] && (defs[k].en || defs[k].ar));
        if (emptyEn) return "\"" + textLabel(emptyEn) + "\" is empty. Type a text, or press \"Reset to starting text\".";
        if (missing.length) {
          const ok = await ask({
            title: "Some texts lost their {words}",
            text: ["Words in curly brackets are filled in automatically (for example {n} becomes a number). These texts don't have them any more:", missing.slice(0, 8).join("\n") + (missing.length > 8 ? "\n…and " + (missing.length - 8) + " more" : ""), "Save anyway?"],
            ok: "Save anyway", cancel: "Go back and fix",
          });
          if (!ok) return CANCEL;
        }
        return null;
      },
    });
  }

  async function downloadBackup(b) {
    if (b) b.disabled = true;
    try {
      let res;
      try { res = await fetch("/api/admin/backup", { credentials: "same-origin", redirect: "manual", cache: "no-store" }); }
      catch (e) {
        if (await sessionLooksExpired()) { showExpired(); throw new ApiError(EXPIRED_MSG); }
        throw new ApiError("Couldn't reach the website. Check your internet connection and try again.");
      }
      if (res.type === "opaqueredirect" || res.status === 401 || (res.status >= 300 && res.status < 400)) { showExpired(); throw new ApiError(EXPIRED_MSG); }
      if (!res.ok) { let msg = null; try { msg = (await res.json()).error; } catch (e) { /* not JSON */ } throw new ApiError(msg || friendlyStatus(res.status)); }
      const blob = await res.blob();
      const m = /filename="?([A-Za-z0-9._-]+)"?/.exec(res.headers.get("Content-Disposition") || "");
      const name = m ? m[1] : "fresheye-backup-" + ammanNow().date + ".json";
      const url = URL.createObjectURL(blob);
      const a = h("a", { href: url, download: name, class: "visually-hidden" });
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      toast("Backup downloaded: " + name, "ok");
    } catch (e) { toast(e.message, "error"); }
    finally { if (b) b.disabled = false; }
  }
  // "Copy my current website content": copies the starting content (data/*.js) into the database.
  async function runImport(overwrite) {
    if (overwrite) {
      const ok = await ask({
        title: "Replace everything with the starting content?",
        text: [
          "This replaces ALL your changes (games, packages, published reviews, texts, opening hours and settings) with the starting content that came with the website.",
          "Download a backup first if you might want your changes back.",
          Dirty.any() ? "Your unsaved changes on this page will be lost too." : "",
        ].filter(Boolean),
        ok: "Yes, replace everything", danger: true,
      });
      if (!ok) return false;
    }
    try {
      const r = await api("POST", "/api/admin/import", { overwrite: !!overwrite });
      const c = r.counts || {};
      const parts = [["games", "games"], ["packages", "packages"], ["reviews", "reviews"]].filter(([k]) => typeof c[k] === "number").map(([k, w]) => c[k] + " " + w);
      toast("Done! Copied " + (parts.length ? parts.join(", ") : "your content") + ".", "ok");
    } catch (e) {
      if (!(e.status === 409 && !overwrite)) { toast(e.message, "error"); return false; }
    }
    Dirty.reset();
    try { await loadState(); } catch (e) { toast(e.message, "error"); return false; }
    renderApp();
    return true;
  }
  function backupCard() {
    const dl = btn("Download backup", () => downloadBackup(dl), "btn-primary");
    return card("Backup", "Download a copy of all your content (texts, games, packages, reviews, hours) as one file, to keep on your phone or computer. Photos and videos stay on the website.", [
      h("div", { class: "actions" }, [dl, h("a", { class: "btn", href: "/", target: "_blank", rel: "noopener", text: "View the website" })]),
      ...subTitle("Start again", "Puts back the starting content that came with the website. Everything you changed here is replaced, including published reviews."),
      btn("Put back the starting content", () => runImport(true), "btn-danger-ghost"),
      ...subTitle("Signing in"),
      h("p", { class: "hint me-line", text: S.me ? "Signed in as " + S.me : "" }),
      h("div", { class: "actions" }, [h("a", { class: "btn btn-ghost", href: "/cdn-cgi/access/logout", text: "Sign out" })]),
    ]);
  }
  function pricesCard() {
    // Shown while prices are hidden but the party poster (a picture with prices on it) is still up.
    const posterNote = hiddenPricesNote("The party poster is still shown, and the prices printed on it can't be hidden. To hide it too: Packages & parties → Extras, rules & planner → Party poster → \"Remove poster\", then Save.", () => !!(S.settings.party && S.settings.party.poster));
    return card("Prices", null, [
      featureSwitch("hidePrices", "Hide all prices on the website", "Saved as soon as you switch it. When on, the website shows \"Ask us\" instead of every price (games, packages and extras), and the party planner shows no total. It can't hide prices that you typed into other texts yourself (for example FAQ answers, party rules or the announcement bar), or prices printed on the party poster picture, so check those too."),
      posterNote,
    ]);
  }

  function buildSiteTab(panel) {
    const parts = [
      ["contact", "Contact", contactSection],
      ["brand", "Name & logo", brandSection],
      ["seo", "Google & sharing", seoSection],
      ["announcement", "Announcement bar", announcementSection],
      ["trust", "Trust bar", trustSection],
      ["faq", "FAQ", faqSection],
      ["steps", "How to book", stepsSection],
      ["prices", "Prices", null],
      ["texts", "All texts", textsSection],
      ["backup", "Backup", null],
    ];
    const views = {};
    parts.forEach(([id, , make]) => {
      let el;
      try { el = id === "prices" ? pricesCard() : id === "backup" ? backupCard() : make().el; }
      catch (e) { el = notice("This part couldn't be shown: " + e.message, "warn"); }
      views[id] = h("div", { hidden: true }, el);
      views[id].revealMe = () => nav.pick(id);
    });
    const nav = subNav(parts.map(([id, label]) => [id, label]), (which) => { Object.keys(views).forEach((k) => { views[k].hidden = k !== which; }); });
    addKids(panel, [nav.el, Object.keys(views).map((k) => views[k])]);
    nav.pick("contact");
  }

  /* ================= 9. Start-up ================= */

  const TABS = [
    { id: "games", label: "Games", short: "Games" },
    { id: "packages", label: "Packages & parties", short: "Parties" },
    { id: "reviews", label: "Reviews", short: "Reviews" },
    { id: "hours", label: "Opening hours", short: "Hours" },
    { id: "site", label: "Site & texts", short: "Site" },
  ];
  const panels = {};
  let currentTab = "games";

  function buildTabs() {
    const list = $("#tablist");
    list.replaceChildren();
    TABS.forEach((t) => list.appendChild(h("button", {
      type: "button", role: "tab", id: "tab-" + t.id, class: "tab", "aria-controls": "panel-" + t.id, "aria-selected": "false", tabindex: "-1",
      on: { click: () => showTab(t.id, true), keydown: tabKeys },
    }, [
      h("span", { class: "tab-label", text: t.label }),
      h("span", { class: "tab-short", text: t.short }),
      h("span", { class: "tab-count", hidden: true }),
      h("span", { class: "tab-dot", title: "Unsaved changes", hidden: true }),
    ])));
    paintTabs();
  }
  function paintTabs() {
    for (const t of TABS) {
      const b = document.getElementById("tab-" + t.id);
      if (!b) continue;
      const n = t.id === "reviews" ? S.submissions.length : 0;
      const dirty = Dirty.inTab(t.id);
      const count = b.querySelector(".tab-count");
      count.hidden = !n;
      count.textContent = n ? n + " new" : "";
      count.setAttribute("data-n", String(n));
      b.querySelector(".tab-dot").hidden = !dirty;
      // Screen readers hear one clear name, for example "Reviews (2 new)".
      b.setAttribute("aria-label", t.label + (n ? " (" + n + " new)" : "") + (dirty ? ", unsaved changes" : ""));
    }
  }
  function showTab(id, fromClick) {
    if (!panels[id]) id = "games";
    currentTab = id;
    for (const t of TABS) {
      const on = t.id === id;
      if (panels[t.id]) panels[t.id].hidden = !on;
      const b = document.getElementById("tab-" + t.id);
      if (!b) continue;
      b.setAttribute("aria-selected", on ? "true" : "false");
      b.tabIndex = on ? 0 : -1;
      if (on && fromClick && b.scrollIntoView) b.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
    if (location.hash !== "#" + id) history.replaceState(null, "", "#" + id);
    if (fromClick) window.scrollTo(0, 0);
  }
  function tabKeys(e) {
    const i = TABS.findIndex((t) => "tab-" + t.id === e.currentTarget.id);
    let j = -1;
    if (e.key === "ArrowRight") j = (i + 1) % TABS.length;
    else if (e.key === "ArrowLeft") j = (i - 1 + TABS.length) % TABS.length;
    else if (e.key === "Home") j = 0;
    else if (e.key === "End") j = TABS.length - 1;
    if (j < 0) return;
    e.preventDefault();
    showTab(TABS[j].id, true);
    document.getElementById("tab-" + TABS[j].id).focus();
  }
  const tabFromHash = () => { const id = location.hash.replace(/^#/, ""); return TABS.some((t) => t.id === id) ? id : null; };
  window.addEventListener("hashchange", () => { const id = tabFromHash(); if (id && panels[id]) showTab(id); });

  function welcomeView() {
    const b = btn("Copy my current website content", async () => {
      b.disabled = true;
      b.textContent = "Copying…";
      if (!(await runImport(false))) { b.disabled = false; b.textContent = "Copy my current website content"; }
    }, "btn-primary btn-big");
    return h("section", { class: "card welcome" }, [
      h("h2", { class: "welcome-title", text: "Welcome to your admin page" }),
      h("p", { text: "This is where you change everything on your website: games, prices, photos and videos, birthday packages, opening hours, reviews, and every text in English and Arabic." }),
      h("p", { text: "To start, press this button once. It copies what your website shows right now into here, so you can change anything you like." }),
      b,
      h("p", { class: "hint", text: "Nothing on the website changes when you press it." }),
    ]);
  }

  function renderApp() {
    const main = $("#main");
    main.replaceChildren();
    Dirty.reset();
    Object.keys(V).forEach((k) => { delete V[k]; });
    Object.keys(panels).forEach((k) => { delete panels[k]; });
    if (!S.initialised) {
      $("#tabs").hidden = true;
      main.appendChild(welcomeView());
      return;
    }
    $("#tabs").hidden = false;
    buildTabs();
    for (const t of TABS) {
      panels[t.id] = h("section", { class: "panel", id: "panel-" + t.id, role: "tabpanel", "aria-labelledby": "tab-" + t.id, hidden: true });
      main.appendChild(panels[t.id]);
    }
    const builders = { games: buildGamesTab, packages: buildPackagesTab, reviews: buildReviewsTab, hours: buildHoursTab, site: buildSiteTab };
    for (const t of TABS) {
      try { builders[t.id](panels[t.id]); }
      catch (e) {
        if (window.console) console.error(e);
        panels[t.id].replaceChildren(notice("This part of the page couldn't be shown (" + e.message + "). Please reload the page.", "warn"));
      }
    }
    showTab(tabFromHash() || currentTab);
  }

  // On a phone only the row of tabs stays at the top while scrolling (the name and buttons above it
  // scroll away), so more of the form fits on the screen. This measures those parts for admin.css.
  function watchHeader() {
    const top = $("#top"), inner = top && top.querySelector(".top-in");
    if (!top || !inner) return;
    const phone = window.matchMedia ? window.matchMedia("(max-width: 760px)") : null;
    const measure = () => {
      const away = phone && phone.matches ? inner.offsetHeight : 0;
      const rootStyle = document.documentElement.style;
      rootStyle.setProperty("--top-away", away + "px");
      rootStyle.setProperty("--sticky-h", Math.max(0, top.offsetHeight - away) + "px");
    };
    measure();
    if (window.ResizeObserver) new ResizeObserver(measure).observe(top);
    window.addEventListener("resize", measure);
  }

  async function boot() {
    watchHeader();
    const pill = $("#dirty");
    if (pill) pill.addEventListener("click", () => Dirty.go());
    const icon = $("#brand-icon");
    if (icon) {
      const hide = () => { icon.hidden = true; };
      icon.addEventListener("error", hide);
      if (icon.complete && !icon.naturalWidth) hide();
    }
    api("GET", "/api/admin/me").then((r) => {
      const w = $("#who");
      S.me = r.email || "";
      if (w && r.email) w.textContent = "Signed in as " + r.email;
      document.querySelectorAll(".me-line").forEach((el) => { el.textContent = "Signed in as " + S.me; });
    }).catch(() => { /* shown by the state call below */ });
    try {
      await loadState();
    } catch (e) {
      $("#main").replaceChildren(card("The admin page couldn't load", null, [
        notice(e.message, "warn"),
        e.adminOff ? h("p", { class: "hint", text: "The admin page's setup isn't finished yet (sign-in settings on Cloudflare). The README explains the steps." }) : null,
        h("div", { class: "actions" }, [btn("Try again", () => location.reload(), "btn-primary")]),
      ]));
      return;
    }
    renderApp();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
