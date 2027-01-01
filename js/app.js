/* ===========================================================================
   Fresheye public page: builds the whole page from the content data.
   Content comes from window.FRESHEYE_DATA (added by the Worker) or, when the
   page is opened from the files, from data/config.js, games.js, packages.js
   and reviews.js. Text is always added as plain text, never as HTML.
   The file is split into numbered sections; each one is a part of the page.
=========================================================================== */
(function () {
  "use strict";

  /* ---------------------------------------------------------------------------
     1. HELPERS: h() builds page elements, t() looks up texts
  --------------------------------------------------------------------------- */
  const doc = document;
  const root = doc.documentElement;
  const SVG_NS = "http://www.w3.org/2000/svg";
  const NONCE = (doc.currentScript && doc.currentScript.nonce) || "";
  const IS_FILE = location.protocol === "file:";
  const PLACEHOLDER = "images/placeholder.svg";

  // Which page this is: the home page, or the "All games" page (/games). The Worker marks the games
  // page on <html>; opened from the files, the games page is index.html?page=games.
  if (IS_FILE) {
    try { if (new URLSearchParams(location.search).get("page") === "games") root.setAttribute("data-fe-page", "games"); } catch (e) { /* old browser */ }
  }
  const PAGE = root.getAttribute("data-fe-page") === "games" ? "games" : "home";
  function homeHref() { return IS_FILE ? "index.html" : "/"; }
  function gamesHref() { return IS_FILE ? "index.html?page=games" : "/games"; }
  // Parts of the page that only the home page has. On the games page, links to them go to the home page.
  const HOME_ONLY = { hero: 1, games: 1, trust: 1, parties: 1, planner: 1, hours: 1, reviews: 1, faq: 1 };
  function onThisPage(id) { return PAGE === "home" || !HOME_ONLY[id]; }
  function sectionHref(id) { return onThisPage(id) ? "#" + id : homeHref() + "#" + id; }

  // Media file patterns allowed by the contract (§3)
  const RE_MEDIA_UP = /^media\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp|mp4)$/;
  const RE_MEDIA_STATIC = /^(images|videos)\/[a-z0-9][a-z0-9._/-]{0,150}\.(jpg|png|webp|svg|mp4)$/;
  const RE_ROOT_ICON = /^(favicon|apple-touch-icon)[a-z0-9.-]{0,40}\.(svg|png|ico)$/;

  function $(sel, ctx) { return (ctx || doc).querySelector(sel); }
  function $$(sel, ctx) { return Array.prototype.slice.call((ctx || doc).querySelectorAll(sel)); }
  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function isObj(v) { return v !== null && typeof v === "object" && !Array.isArray(v); }
  function arr(v) { return Array.isArray(v) ? v : []; }
  function str(v) { return typeof v === "string" ? v : v == null ? "" : String(v); }

  // Is this link safe to use? Allows https://, tel:+digits, #anchors, blob: (our own photo preview)
  // and plain relative paths (no "scheme:", no "//", no "..").
  function safeUrl(url, isSrc) {
    const u = str(url).trim();
    if (!u || /[\u0000-\u0020\u007f\\]/.test(u)) return "";
    if (/^https:\/\//i.test(u)) {
      try { return new URL(u).protocol === "https:" ? u : ""; } catch (e) { return ""; }
    }
    if (/^tel:\+?[0-9]{6,15}$/.test(u)) return isSrc ? "" : u;
    if (/^#[A-Za-z0-9/_-]*$/.test(u)) return isSrc ? "" : u;
    if (isSrc && /^blob:/.test(u)) return u;
    if (/^[\\/]{2}/.test(u) || u.indexOf("..") !== -1 || u.indexOf("\\") !== -1) return "";
    if (/^[a-z][a-z0-9+.-]*:/i.test(u)) return "";
    return u;
  }

  // h("div", {class: "x", text: "Hi", on: {click: fn}}, [children]) -> element.
  // Tag "svg:path" makes an SVG element.
  const PROPS = { value: 1, checked: 1, selected: 1, muted: 1, disabled: 1, hidden: 1, indeterminate: 1, playsInline: 1 };
  function h(tag, attrs, children) {
    let el;
    if (tag.indexOf("svg:") === 0) el = doc.createElementNS(SVG_NS, tag.slice(4));
    else el = doc.createElement(tag);
    const isSvg = el.namespaceURI === SVG_NS;
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        const v = attrs[k];
        if (v === undefined || v === null || v === false) return;
        if (k === "text") { el.textContent = str(v); return; }
        if (k === "class") { if (isSvg) el.setAttribute("class", v); else el.className = v; return; }
        if (k === "on") { Object.keys(v).forEach(function (ev) { el.addEventListener(ev, v[ev]); }); return; }
        if (k === "style") {
          if (isObj(v)) Object.keys(v).forEach(function (p) { el.style.setProperty(p, str(v[p])); });
          return;
        }
        if (/^on/i.test(k)) return;                                  // never inline event handlers
        if (k === "html" || k === "innerHTML") return;                // never HTML
        if (k === "href" || k === "src" || k === "poster" || k === "action" || k === "xlink:href") {
          const safe = safeUrl(v, k !== "href");
          if (safe) el.setAttribute(k, safe);
          return;
        }
        if (k === "srcset") {
          const parts = str(v).split(",").map(function (p) { return p.trim(); }).filter(function (p) {
            return !!safeUrl(p.split(/\s+/)[0], true);
          });
          if (parts.length) el.setAttribute("srcset", parts.join(", "));
          return;
        }
        if (PROPS[k] && !isSvg) { el[k] = v; if (v === true && k !== "value") el.setAttribute(k, ""); return; }
        el.setAttribute(k, v === true ? "" : str(v));
      });
    }
    append(el, children);
    return el;
  }
  function append(el, children) {
    if (children === undefined || children === null || children === false) return el;
    if (!Array.isArray(children)) children = [children];
    children.forEach(function (c) {
      if (c === undefined || c === null || c === false || c === "") return;
      if (Array.isArray(c)) append(el, c);
      else if (typeof c === "string" || typeof c === "number") el.appendChild(doc.createTextNode(String(c)));
      else if (c.nodeType) el.appendChild(c);
    });
    return el;
  }
  function clear(el) { while (el && el.firstChild) el.removeChild(el.firstChild); return el; }

  // Texts added in Phase 4 that older copies of data/config.js (and saved settings) may not have yet
  // (English and Arabic). Saved settings and data/config.js always win: these are only used when a
  // key is missing there. The lead copies them into config.js (see project/work/p4/public-new-keys.md).
  const EXTRA_TEXTS = {
    "a11y.hero": { en: "Game showcase", ar: "عرض الألعاب" },
    "a11y.heroRole": { en: "scroll showcase", ar: "عرض بالتمرير" },
    "a11y.slide": { en: "slide", ar: "شريحة" },
    "a11y.trust": { en: "Why Fresheye", ar: "لماذا فرش آي" },
    "a11y.mainNav": { en: "Main", ar: "القائمة الرئيسية" },
    "a11y.footerNav": { en: "Footer", ar: "روابط الموقع" },
    "planner.dateRange": { en: "Please choose a date from today up to one year ahead.", ar: "يُرجى اختيار تاريخ بين اليوم وسنة من الآن." },
    "planner.noTimes": {
      en: "There are no party times on this day (parties must end by {time}). Please choose another date.",
      ar: "لا توجد أوقات متاحة للحفلات في هذا اليوم (يجب أن تنتهي الحفلة بحلول الساعة {time}). يُرجى اختيار تاريخ آخر."
    },
    "planner.noTimesShort": { en: "No party times", ar: "لا توجد أوقات متاحة" },
    "form.photoTooBig": { en: "This photo is too big. Please try a smaller one.", ar: "الصورة كبيرة جدًا. يُرجى تجربة صورة أصغر." },
    "form.checkFailed": { en: "The security check didn't pass. Please try again.", ar: "لم ينجح التحقق الأمني. يُرجى المحاولة مرة أخرى." },
    "form.closed": { en: "Reviews can't be sent right now. Please try again later.", ar: "لا يمكن إرسال التقييمات حاليًا. يُرجى المحاولة لاحقًا." },
    "share.link": { en: "Link to this game", ar: "رابط هذه اللعبة" },
    "share.whatsapp": { en: "Share on WhatsApp", ar: "شارك على واتساب" }
  };

  /* ---------------------------------------------------------------------------
     2. DATA LOADING: use FRESHEYE_DATA, or build the same shape from data/*.js
  --------------------------------------------------------------------------- */
  function isVisible(x) { return isObj(x) && x.visible !== false; }
  function loadData() {
    const w = window;
    let d = w.FRESHEYE_DATA;
    if (!isObj(d) || !isObj(d.settings)) {
      const reviews = arr(w.FRESHEYE_REVIEWS).filter(isVisible).slice().sort(function (a, b) {
        return str(b.date).localeCompare(str(a.date));
      }).slice(0, 60);
      d = {
        v: 1,
        source: "defaults",
        settings: isObj(w.FRESHEYE_DEFAULTS) ? w.FRESHEYE_DEFAULTS : {},
        games: arr(w.FRESHEYE_GAMES).filter(isVisible).map(function (g, i) { return Object.assign({}, g, { position: i }); }),
        packages: arr(w.FRESHEYE_PACKAGES).filter(isVisible),
        reviews: reviews,
        reviewForm: { enabled: false, siteKey: null },
        origin: IS_FILE ? "https://fresheyejo.com" : location.origin
      };
    }
    // Make sure every part exists, so a missing setting never breaks the page.
    const s = d.settings;
    ["brand", "contact", "seo", "announcement", "texts", "hero", "party", "partyGallery", "hours", "features", "reviewShots"].forEach(function (k) {
      if (!isObj(s[k])) s[k] = {};
    });
    ["trust", "faq", "steps"].forEach(function (k) { if (!Array.isArray(s[k])) s[k] = []; });
    if (!Array.isArray(s.reviewShots.images)) s.reviewShots.images = [];
    if (!Array.isArray(s.partyGallery.media)) s.partyGallery.media = [];
    if (!isObj(s.hours.weekly)) s.hours.weekly = {};
    if (!Array.isArray(s.hours.special)) s.hours.special = [];
    if (!isObj(s.party.kids)) s.party.kids = {};
    d.games = arr(d.games).filter(function (g) { return isVisible(g) && typeof g.id === "string"; });
    d.packages = arr(d.packages).filter(function (p) { return isVisible(p) && typeof p.id === "string"; });
    d.reviews = arr(d.reviews).filter(isVisible);
    if (!isObj(d.reviewForm)) d.reviewForm = { enabled: false, siteKey: null };
    if (!d.origin || !/^https:\/\//.test(d.origin)) d.origin = "https://fresheyejo.com";
    return d;
  }
  const DATA = loadData();
  const S = DATA.settings;

  let LANG = root.lang === "ar" ? "ar" : "en";
  // Pick the current language; if that is empty use English, and if English is empty too, Arabic.
  function L(l10n) {
    if (typeof l10n === "string") return l10n;
    if (!isObj(l10n)) return "";
    if (str(l10n[LANG]).trim()) return str(l10n[LANG]);
    return str(l10n.en).trim() ? str(l10n.en) : str(l10n.ar);
  }
  function fill(s, vars) {
    if (!vars) return s;
    return s.replace(/\{(\w+)\}/g, function (m, k) { return vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : m; });
  }
  function t(key, vars) {
    const v = S.texts[key] || EXTRA_TEXTS[key];
    const s = v ? L(v) : "";
    return fill(s || key, vars);
  }

  /* ---------------------------------------------------------------------------
     3. FORMATTING: prices, times and dates (always Amman time, Western digits)
  --------------------------------------------------------------------------- */
  const TZ = "Asia/Amman";
  const DAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  const numFmt = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
  function locale() { return LANG === "ar" ? "ar-JO-u-nu-latn" : "en-GB"; }
  function isNum(n) { return typeof n === "number" && isFinite(n); }
  function money(n) { return numFmt.format(n) + " " + t("price.currency"); }

  // Price list -> one short text: "4 JOD", "From 5 JOD", "0.5–1 JOD" or "Ask us"
  function priceText(prices) {
    const list = arr(prices).filter(isObj);
    if (S.features.hidePrices || !list.length) return t("price.ask");
    const amounts = list.map(function (p) { return p.amount; }).filter(isNum);
    if (!amounts.length) return t("price.ask");
    if (list.length === 1) {
      const p = list[0];
      if (!isNum(p.amount)) return t("price.ask");
      if (isNum(p.max) && p.max > p.amount) {
        return t("price.range", { min: numFmt.format(p.amount), max: numFmt.format(p.max) }) + " " + t("price.currency");
      }
      return money(p.amount);
    }
    const min = Math.min.apply(null, amounts);
    return t("price.from", { price: money(min) });
  }
  // One price option -> "5 JOD" / "0.5–1 JOD" / "Ask us"
  function onePrice(p) {
    if (S.features.hidePrices || !isNum(p.amount)) return t("price.ask");
    if (isNum(p.max) && p.max > p.amount) {
      return t("price.range", { min: numFmt.format(p.amount), max: numFmt.format(p.max) }) + " " + t("price.currency");
    }
    return money(p.amount);
  }

  // "14:00" -> minutes after midnight (840). "26:00" -> 1560.
  function toMin(hhmm) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(str(hhmm));
    return m ? parseInt(m[1], 10) * 60 + parseInt(m[2], 10) : NaN;
  }
  // Minutes -> "2 PM" / "2:30 PM" / "2 م"
  function fmtMin(mins) {
    const m = ((mins % 1440) + 1440) % 1440;
    const hh = Math.floor(m / 60), mm = m % 60;
    try {
      const opts = { hour: "numeric", hour12: true, timeZone: "UTC" };
      if (mm) opts.minute = "2-digit";
      return new Intl.DateTimeFormat(LANG === "ar" ? "ar-JO-u-nu-latn" : "en-US", opts)
        .format(new Date(Date.UTC(2000, 0, 1, hh, mm)));
    } catch (e) {
      return (hh % 12 || 12) + (mm ? ":" + String(mm).padStart(2, "0") : "") + (hh < 12 ? " AM" : " PM");
    }
  }

  // The date and time right now in Amman
  function ammanNow() {
    const now = new Date();
    try {
      const parts = {};
      new Intl.DateTimeFormat("en-US", {
        timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit",
        hour: "2-digit", minute: "2-digit", hourCycle: "h23"
      }).formatToParts(now).forEach(function (p) { parts[p.type] = p.value; });
      const y = +parts.year, mo = +parts.month, d = +parts.day;
      let hr = +parts.hour; if (hr === 24) hr = 0;
      return { y: y, m: mo, d: d, mins: hr * 60 + (+parts.minute), date: ymd(y, mo, d) };
    } catch (e) {
      // Very old browser: Jordan is UTC+3 all year
      const j = new Date(now.getTime() + 3 * 3600 * 1000);
      return { y: j.getUTCFullYear(), m: j.getUTCMonth() + 1, d: j.getUTCDate(),
        mins: j.getUTCHours() * 60 + j.getUTCMinutes(),
        date: ymd(j.getUTCFullYear(), j.getUTCMonth() + 1, j.getUTCDate()) };
    }
  }
  function ymd(y, m, d) { return y + "-" + String(m).padStart(2, "0") + "-" + String(d).padStart(2, "0"); }
  // "2027-03-20" + n days -> {date, dow (0 = Sunday)}
  function addDays(dateStr, n) {
    const p = dateStr.split("-").map(Number);
    const dt = new Date(Date.UTC(p[0], p[1] - 1, p[2] + n));
    return { date: dt.toISOString().slice(0, 10), dow: dt.getUTCDay(), utc: dt };
  }
  function fmtDate(dateStr, opts) {
    const p = str(dateStr).split("-").map(Number);
    if (p.length !== 3 || !p[0]) return str(dateStr);
    try {
      return new Intl.DateTimeFormat(locale(), Object.assign({ timeZone: "UTC" }, opts || { weekday: "short", day: "numeric", month: "short", year: "numeric" }))
        .format(new Date(Date.UTC(p[0], p[1] - 1, p[2])));
    } catch (e) { return dateStr; }
  }

  // Party limits from the settings: the "must end by" time in minutes ("00:00" = midnight at
  // the end of the day) and the longest party in hours (30 minutes to 12 hours).
  function partyEnd() {
    const m = toMin(S.party.latestEnd);
    if (!isFinite(m)) return 18 * 60;
    return m === 0 ? 24 * 60 : m;
  }
  function partyHours() { return clamp((isNum(S.party.maxHours) ? S.party.maxHours : 2) * 60, 30, 720) / 60; }
  // Values for {time} and {hours} in party rules, FAQ texts and the planner hint
  function partyVars() { return { time: fmtClose(partyEnd()), hours: numFmt.format(partyHours()) }; }
  // A text from the settings with {time} and {hours} filled in
  function Lp(l10n) { return fill(L(l10n), partyVars()); }

  /* ---------------------------------------------------------------------------
     Icons (simple line drawings, drawn as SVG)
  --------------------------------------------------------------------------- */
  const ICONS = {
    shield: "M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6zM9 12l2 2 4-4",
    parking: "M6 3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3zM10 17V7h3.5a3 3 0 0 1 0 6H10",
    star: "M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z",
    cake: "M4 21h16M5 21v-7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v7M5 16.5c1.2.9 2.3.9 3.5 0s2.3-.9 3.5 0 2.3.9 3.5 0 2.3-.9 3.5 0M12 12V8.5M12 6c.9-.8.9-1.8 0-3-.9 1.2-.9 2.2 0 3z",
    vr: "M3 9a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2h-4.2l-1.8-2.4h-2L9.2 17H5a2 2 0 0 1-2-2zM7 11.5h2.5M14.5 11.5H17",
    bolt: "M13 2L4.5 13.5H11L10 22l8.5-11.5H12z",
    arcade: "M7.5 8h9a4.5 4.5 0 0 1 4.5 4.5v1a3.5 3.5 0 0 1-6.2 2.2L14 15h-4l-.8.7A3.5 3.5 0 0 1 3 13.5v-1A4.5 4.5 0 0 1 7.5 8zM8 10.5v3.5M6.25 12.25h3.5M15.5 11.5h.01M17.5 13.5h.01",
    "laser-tag": "M12 4a8 8 0 1 1 0 16 8 8 0 0 1 0-16zM12 1.5v5M12 17.5v5M1.5 12h5M17.5 12h5M12 11.2v1.6",
    interactive: "M9.5 11.5V5.75a1.75 1.75 0 0 1 3.5 0v4.75l3.6.7a2 2 0 0 1 1.6 2.3l-.7 4.2a3 3 0 0 1-3 2.5H11a3 3 0 0 1-2.3-1.1L5.5 15.3a1.6 1.6 0 0 1 2.4-2.1l1.6 1.6M5 6.5a6 6 0 0 1 2-3M19 6.5a6 6 0 0 0-2-3",
    users: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20.5a6.5 6.5 0 0 1 13 0M16 4.3a3.5 3.5 0 0 1 0 6.4M18.2 14.3a6.5 6.5 0 0 1 3.3 6.2",
    whatsapp: "M3.6 20.4l1.3-4.3A8.6 8.6 0 1 1 8 19.2zM9 7.6c-.5 0-1 .6-1 1.4 0 3.2 3.8 7 7 7 .8 0 1.4-.5 1.4-1l-.3-1.3-2-.9-1 1c-1.4-.6-2.6-1.8-3.2-3.2l1-1-.9-2z",
    phone: "M5 3.5h3.2l1.6 4.2-2.1 1.3a11.5 11.5 0 0 0 5.3 5.3l1.3-2.1 4.2 1.6V17a2.5 2.5 0 0 1-2.5 2.5A15 15 0 0 1 2.5 6 2.5 2.5 0 0 1 5 3.5z",
    instagram: "M7.5 3h9A4.5 4.5 0 0 1 21 7.5v9a4.5 4.5 0 0 1-4.5 4.5h-9A4.5 4.5 0 0 1 3 16.5v-9A4.5 4.5 0 0 1 7.5 3zM12 8.2a3.8 3.8 0 1 1 0 7.6 3.8 3.8 0 0 1 0-7.6zM17.3 6.7h.01",
    facebook: "M16 3.5h-2.2A3.8 3.8 0 0 0 10 7.3V21M7 10.5h8",
    tiktok: "M14 3v11.5a3.5 3.5 0 1 1-3.5-3.5M14 3c.4 2.7 2.2 4.4 5 4.6",
    grid: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
    pin: "M12 21.5s-7-6.1-7-11.8a7 7 0 0 1 14 0c0 5.7-7 11.8-7 11.8zM12 7a2.6 2.6 0 1 1 0 5.2A2.6 2.6 0 0 1 12 7z",
    clock: "M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM12 7.5V12l3 2",
    share: "M12 3.5v11M7.5 8 12 3.5 16.5 8M5 13v5.5A2.5 2.5 0 0 0 7.5 21h9a2.5 2.5 0 0 0 2.5-2.5V13",
    close: "M6 6l12 12M18 6L6 18",
    next: "M9 5l7 7-7 7",
    prev: "M15 5l-7 7 7 7",
    plus: "M12 5v14M5 12h14",
    minus: "M5 12h14",
    check: "M5 12.5l4.5 4.5L19 7.5",
    camera: "M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1zM12 10a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7z",
    menu: "M4 7h16M4 12h16M4 17h16",
    expand: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",
    play: "M8 5v14l11-7z",
    calendar: "M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM3 10h18M8 3v4M16 3v4",
    sparkle: "M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z",
    gift: "M4 11h16v10H4zM3 7h18v4H3zM12 7v14M12 7c-1.5-3.5-5-4-5-1.5S10 7 12 7zM12 7c1.5-3.5 5-4 5-1.5S14 7 12 7z",
    arrow: "M5 12h14M13 6l6 6-6 6"
  };
  // The logo's open box: magenta "E" side and cyan "F" side (same drawing as images/brand/icon-dark.svg)
  const LOGO_E = "M288.3 122.7L220.8 139.5L220.8 7.7L288.3 24.5L288.3 107.4L294.4 107.4L294.4 18.4L220.8 0L147.2 18.4L147.2 18.6L147.2 40.5L193.2 31.9L193.2 61.3L147.2 64.4L147.2 64.6L147.2 82.8L193.2 85.9L193.2 115.3L147.2 106.7L147.2 128.8L220.8 147.2L294.4 128.8L294.4 103.5L288.3 103.5Z";
  const LOGO_F = "M73.6 139.5L6.1 122.7L6.1 24.5L73.6 7.7ZM101.2 61.3L101.2 31.9L147.2 40.5L147.2 40.2L147.2 18.4L73.6 0L0 18.4L0 128.8L73.6 147.2L101.2 139.9L101.2 85.9L147.2 82.8L147.2 82.6L147.2 64.4Z";
  const FLIP = { next: 1, prev: 1, arrow: 1 };   // arrows point the other way in Arabic
  function icon(name, cls) {
    const d = ICONS[name] || ICONS.star;
    return h("svg:svg", { class: "fe-ico" + (FLIP[name] ? " fe-ico--flip" : "") + (cls ? " " + cls : ""),
      viewBox: "0 0 24 24", "aria-hidden": "true", focusable: "false" },
      h("svg:path", { d: d }));
  }
  function logoMark(cls) {
    return h("svg:svg", { class: "fe-mark" + (cls ? " " + cls : ""), viewBox: "-4 -4 302.4 155.2", "aria-hidden": "true", focusable: "false" }, [
      h("svg:path", { class: "fe-mark__f", d: LOGO_F, pathLength: "100" }),
      h("svg:path", { class: "fe-mark__e", d: LOGO_E, pathLength: "100" })
    ]);
  }
  // Animated loading sign: the logo's box drawing itself
  function loader(label) {
    return h("div", { class: "fe-loader", role: "status" }, [
      logoMark("fe-loader__mark"),
      h("span", { class: "fe-sr", text: label || t("loading") })
    ]);
  }

  /* ---------------------------------------------------------------------------
     Media: safe file paths and pictures
  --------------------------------------------------------------------------- */
  function mediaUrl(ref) {
    const r = str(ref).trim();
    if (r.indexOf("..") === -1 && r.indexOf("//") === -1 &&
        (RE_MEDIA_UP.test(r) || RE_MEDIA_STATIC.test(r) || RE_ROOT_ICON.test(r))) return r;
    return PLACEHOLDER;
  }
  function isRealMedia(ref) { return mediaUrl(ref) !== PLACEHOLDER; }
  function onImgError() {
    const img = this;
    if (img.dataset.feFailed) return;
    img.dataset.feFailed = "1";
    img.removeAttribute("srcset");
    img.removeAttribute("sizes");
    img.src = PLACEHOLDER;
    img.classList.add("is-placeholder");
  }
  // The srcset of a photo: the small copy (long side 1280 px) and the full photo, each with its real
  // width. The Worker's <link rel="preload"> for the first hero photo builds exactly the same text.
  function srcsetFor(m, url) {
    const known = isNum(m.w) && isNum(m.h) && m.w > 0 && m.h > 0;
    const tw = known ? Math.round(m.w * Math.min(1, 1280 / Math.max(m.w, m.h))) : 720;
    const w = isNum(m.w) && m.w > 0 ? Math.round(m.w) : 1600;
    return tw < w ? mediaUrl(m.thumb) + " " + tw + "w, " + url + " " + w + "w" : url + " " + w + "w";
  }
  // Picture element from a Media item: lazy, srcset (small copy + full size), placeholder on error.
  // opts: {sizes, eager, alt, className, priority: "high"}
  function img(media, opts) {
    const o = opts || {};
    const m = isObj(media) ? media : {};
    let src = m.type === "video" ? m.poster : m.src;
    let url = mediaUrl(src);
    const el = h("img", {
      alt: o.alt !== undefined && o.alt !== null ? o.alt : L(m.alt),
      decoding: "async",
      loading: o.eager ? "eager" : "lazy",
      fetchpriority: o.priority || null,
      class: o.className || null
    });
    if (url === PLACEHOLDER) el.classList.add("is-placeholder");
    const thumb = m.type === "video" ? null : m.thumb;
    if (url !== PLACEHOLDER && isRealMedia(thumb) && !/\.svg$/.test(url)) {
      // sizes first: the browser may pick a file the moment srcset is set (without sizes it would
      // assume the full screen width and download the big photo too)
      el.setAttribute("sizes", o.sizes || "(min-width: 1100px) 360px, (min-width: 640px) 50vw, 100vw");
      el.setAttribute("srcset", srcsetFor(m, url));
    }
    if (isNum(m.w) && isNum(m.h) && m.w > 0 && m.h > 0) { el.width = Math.round(m.w); el.height = Math.round(m.h); }
    el.addEventListener("error", onImgError);
    el.src = url;
    return el;
  }
  // The first picture of a list (photo, or a video's cover picture)
  function firstPicture(list) {
    const items = arr(list).filter(isObj);
    for (let i = 0; i < items.length; i++) if (items[i].type === "image" && isRealMedia(items[i].src)) return items[i];
    for (let i = 0; i < items.length; i++) if (items[i].type === "video" && isRealMedia(items[i].poster)) return items[i];
    return null;
  }
  // Media that can be shown in a gallery
  function galleryItems(list) {
    return arr(list).filter(function (m) {
      return isObj(m) && ((m.type === "image" && isRealMedia(m.src)) || (m.type === "video" && /\.mp4$/.test(mediaUrl(m.src))));
    });
  }

  function waLink(text) {
    const num = str(S.contact.whatsapp).replace(/\D/g, "");
    return "https://wa.me/" + num + (text ? "?text=" + encodeURIComponent(text) : "");
  }
  function telLink() {
    const num = str(S.contact.phone).replace(/[^\d+]/g, "").replace(/(?!^)\+/g, "");
    return num ? "tel:" + num : "";
  }
  function igLink() {
    const u = str(S.contact.instagram).replace(/^@/, "");
    return /^[A-Za-z0-9._]{1,30}$/.test(u) ? "https://ig.me/m/" + u : "";
  }
  function igName() { const u = str(S.contact.instagram).replace(/^@/, ""); return /^[A-Za-z0-9._]{1,30}$/.test(u) ? u : ""; }
  function tiktokName() { const u = str(S.contact.tiktok).replace(/^@/, ""); return /^[A-Za-z0-9._]{1,30}$/.test(u) ? u : ""; }
  function tiktokLink() { const u = tiktokName(); return u ? "https://www.tiktok.com/@" + u : ""; }
  // The whole link to the Facebook page (only facebook.com links)
  function facebookLink() {
    const u = safeUrl(S.contact.facebook);
    return /^https:\/\/(www\.|m\.|web\.)?(facebook\.com|fb\.com)\/[^\s]+$/i.test(u) ? u : "";
  }
  // The social pages, in the order they are shown at the bottom of every page
  function socialLinks() {
    const ig = igName();
    return [
      { id: "wa", icon: "whatsapp", key: "contact.whatsapp", href: waLink(t("wa.general")) },
      ig ? { id: "ig", icon: "instagram", key: "contact.instagram", href: "https://www.instagram.com/" + ig + "/" } : null,
      facebookLink() ? { id: "fb", icon: "facebook", key: "contact.facebook", href: facebookLink() } : null,
      tiktokLink() ? { id: "tt", icon: "tiktok", key: "contact.tiktok", href: tiktokLink() } : null
    ].filter(Boolean);
  }

  const mqReduce = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  const mqHover = window.matchMedia ? window.matchMedia("(hover: hover) and (pointer: fine)") : null;
  function reducedMotion() { return !!(mqReduce && mqReduce.matches); }

  // A long smooth scroll across the scroll hero (menu links, "Skip intro", the logo) is a "jump":
  // while it runs, the hero doesn't download the photo of every level it flies past.
  // The jump ends when the scrolling stops (or after 4 seconds at most).
  let jumping = false, jumpIdle = 0, jumpCap = 0;
  const jumpEndFns = [];
  function endJump() {
    if (!jumping) return;
    jumping = false;
    clearTimeout(jumpIdle);
    clearTimeout(jumpCap);
    window.removeEventListener("scroll", onJumpScroll);
    jumpEndFns.slice().forEach(function (fn) { try { fn(); } catch (e) { console.error(e); } });
  }
  function onJumpScroll() { clearTimeout(jumpIdle); jumpIdle = setTimeout(endJump, 200); }
  function startJump() {
    if (!jumping) { jumping = true; window.addEventListener("scroll", onJumpScroll, { passive: true }); }
    clearTimeout(jumpIdle);
    clearTimeout(jumpCap);
    jumpIdle = setTimeout(endJump, 500);
    jumpCap = setTimeout(endJump, 4000);
  }
  if ("onscrollend" in window) window.addEventListener("scrollend", endJump);

  // Scroll the page to y: smooth unless reduced motion
  function scrollPageTo(y) {
    const top = Math.max(0, Math.round(y));
    const smooth = !reducedMotion();
    const hero = smooth ? doc.getElementById("hero") : null;
    if (hero && hero.offsetHeight) {
      const from = window.pageYOffset, vh = window.innerHeight || 800;
      const r = hero.getBoundingClientRect();
      const hTop = r.top + from, hEnd = hTop + r.height - vh;
      if (Math.abs(top - from) > vh && Math.max(from, top) > hTop && Math.min(from, top) < hEnd) startJump();
    }
    window.scrollTo({ top: top, behavior: smooth ? "smooth" : "auto" });
  }

  // Scroll to a section, below the sticky header ("instant": no smooth scrolling, e.g. when the page opens)
  function scrollToId(id, focus, instant) {
    if (id === "games") id = "hero";   // the games are shown in the scroll hero (old "#games" links still work)
    let el = doc.getElementById(id);
    // A section with nothing to show is hidden: go to the next one that is shown
    while (el && el.hidden && el.nextElementSibling && el.nextElementSibling.tagName === "SECTION") el = el.nextElementSibling;
    if (!el || el.hidden) return;
    const header = $(".fe-header");
    const off = header ? header.getBoundingClientRect().height : 64;
    const y = el.getBoundingClientRect().top + window.pageYOffset - off + 1;
    if (instant) window.scrollTo(0, Math.max(0, Math.round(y)));
    else scrollPageTo(y);
    if (focus !== false) {
      if (!el.hasAttribute("tabindex")) el.setAttribute("tabindex", "-1");
      try { el.focus({ preventScroll: true }); } catch (e) { /* old browser */ }
    }
  }

  // A section heading with the box-corner frame and the one-time neon flicker
  function sectionHead(id, titleKey, subKey, extra) {
    return h("div", { class: "fe-head fe-reveal" }, [
      h("h2", { class: "fe-title fe-neon", id: id + "-title", text: t(titleKey) }),
      subKey ? h("p", { class: "fe-sub", text: t(subKey) }) : null,
      extra || null
    ]);
  }

  /* ---------------------------------------------------------------------------
     4. HEADER, ANNOUNCEMENT BAR AND LANGUAGE SWITCH
  --------------------------------------------------------------------------- */
  // "Games" opens the "All games" page; the others go to a part of the home page
  const NAV = [
    { id: "games", key: "nav.games" },
    { id: "parties", key: "nav.parties" },
    { id: "hours", key: "nav.hours" },
    { id: "reviews", key: "nav.reviews" },
    { id: "faq", key: "nav.faq" },
    { id: "contact", key: "nav.contact" }
  ];
  let menuOpen = false;
  // Only sections that have something to show get a menu link
  function sectionOn(id) {
    if (id === "games") return DATA.games.length > 0;
    if (id === "parties") return partiesOn();
    if (id === "reviews") return S.features.showReviews !== false;
    if (id === "faq") return faqItems().length > 0;
    return true;
  }
  function navItems() {
    return NAV.filter(function (n) { return sectionOn(n.id); });
  }
  function navLink(n, cls, text) {
    if (n.id === "games") return h("a", { class: cls, href: gamesHref(), "aria-current": PAGE === "games" ? "page" : null, text: text });
    return h("a", { class: cls, href: sectionHref(n.id), "data-scroll": n.id, text: text });
  }
  // The language button: "Change language: عربي" for screen readers, only "عربي" on screen
  function langButton(cls) {
    return h("button", { class: "fe-lang" + (cls ? " " + cls : ""), type: "button", "data-action": "lang" }, [
      h("span", { class: "fe-sr", text: t("a11y.langToggle") + ": " }),
      h("span", { lang: LANG === "en" ? "ar" : "en", text: t("lang.switchTo") })
    ]);
  }
  function renderHeader() {
    const logoLink = $(".fe-header__logo");
    if (logoLink) {
      logoLink.setAttribute("aria-label", L(S.brand.fullName) || "Fresheye");
      logoLink.setAttribute("href", homeHref());
      const li = $("img", logoLink);
      if (li) {
        const want = mediaUrl(S.brand.logo);
        if (want !== PLACEHOLDER && li.getAttribute("src") !== want) li.src = want;
        li.alt = L(S.brand.fullName) || "Fresheye";
      }
      // Very narrow phones: the brand icon (the logo's box) instead of the whole logo
      const small = $("source", logoLink);
      if (small) {
        const icon = mediaUrl(S.brand.icon);
        if (icon === PLACEHOLDER) small.remove();
        else if (small.getAttribute("srcset") !== icon) small.setAttribute("srcset", icon);
      }
    }
    const nav = clear($("#fe-nav"));
    if (nav) {
      nav.setAttribute("aria-label", t("a11y.mainNav"));
      nav.appendChild(h("ul", { class: "fe-nav__list", id: "fe-nav-list" }, navItems().map(function (n) {
        return h("li", null, navLink(n, "fe-nav__link", t(n.key)));
      })));
    }
    const actions = clear($("#fe-header-actions"));
    if (actions) {
      append(actions, [
        langButton(),
        // The label sits in its own span so a long one can end in "…" instead of pushing out of the bar
        h("a", { class: "fe-btn fe-btn--primary fe-btn--sm fe-header__book", href: "#book", "data-scroll": "book" },
          h("span", { class: "fe-header__booktxt", text: t("header.book") })),
        h("button", { class: "fe-menu-btn", type: "button", "aria-expanded": menuOpen ? "true" : "false",
          "aria-controls": "fe-nav", "aria-label": t("a11y.menu"), "data-action": "menu" }, [
          h("span", { class: "fe-menu-btn__bars", "aria-hidden": "true" }, [h("i"), h("i"), h("i")])
        ])
      ]);
    }
    const skip = $(".fe-skip");
    if (skip) skip.textContent = t("a11y.skip");
    const hero = $("#hero");
    if (hero) {
      hero.setAttribute("aria-label", t("a11y.hero"));
      hero.setAttribute("aria-roledescription", t("a11y.heroRole"));
    }
  }
  function setMenu(open) {
    menuOpen = !!open;
    root.classList.toggle("fe-menu-open", menuOpen);
    const btn = $(".fe-menu-btn");
    if (btn) btn.setAttribute("aria-expanded", menuOpen ? "true" : "false");
    if (menuOpen) {
      const first = $(".fe-nav__link");
      if (first) first.focus();
    }
  }
  // Close the mobile menu with Esc or by tapping outside it
  doc.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && menuOpen && !activeModal) { setMenu(false); const b = $(".fe-menu-btn"); if (b) b.focus(); }
  });
  doc.addEventListener("click", function (e) {
    if (menuOpen && !e.target.closest(".fe-nav") && !e.target.closest(".fe-menu-btn")) setMenu(false);
  });

  function announceKey() { return "fe-announce:" + L(S.announcement.text).slice(0, 80); }
  function renderAnnouncement() {
    const bar = clear($("#announce"));
    if (!bar) return;
    const a = S.announcement;
    const text = L(a.text).trim();
    let dismissed = false;
    try { dismissed = sessionStorage.getItem(announceKey()) === "1"; } catch (e) { /* private mode */ }
    if (!a.on || !text || dismissed) {
      bar.hidden = true;
      root.style.setProperty("--announce-h", "0px");
      return;
    }
    const link = str(a.link).trim();
    const okLink = /^https:\/\//.test(link) || /^#[a-z][a-z0-9-]*$/.test(link) ? link : "";
    const content = okLink
      ? h("a", { class: "fe-announce__text", href: okLink.charAt(0) === "#" ? sectionHref(okLink.slice(1)) : okLink, text: text,
          target: okLink.charAt(0) === "#" ? null : "_blank", rel: okLink.charAt(0) === "#" ? null : "noopener",
          "data-scroll": okLink.charAt(0) === "#" ? okLink.slice(1) : null })
      : h("p", { class: "fe-announce__text", text: text });
    append(bar, h("div", { class: "fe-announce__in fe-wrap" }, [
      icon("sparkle"),
      content,
      h("button", { class: "fe-announce__close", type: "button", "aria-label": t("announce.close"), "data-action": "announce-close" }, icon("close"))
    ]));
    bar.hidden = false;
    requestAnimationFrame(function () { root.style.setProperty("--announce-h", bar.offsetHeight + "px"); });
  }
  function closeAnnouncement() {
    try { sessionStorage.setItem(announceKey(), "1"); } catch (e) { /* private mode */ }
    const bar = $("#announce");
    if (bar) bar.hidden = true;
    root.style.setProperty("--announce-h", "0px");
  }

  // Switch language without reloading: update lang/dir, title, every section and the hero
  const langListeners = [];
  // focusSel: the language button to give keyboard focus back to after the page is rebuilt
  function setLang(next, focusSel) {
    if (next !== "en" && next !== "ar") return;
    if (next === LANG) return;
    LANG = next;
    try { localStorage.setItem("fe-lang", next); } catch (e) { /* private mode */ }
    root.lang = next;
    root.dir = next === "ar" ? "rtl" : "ltr";
    // Keep ?lang= in the address in sync, so a reload shows the same language
    try {
      const u = new URL(location.href);
      if (u.searchParams.has("lang")) { u.searchParams.set("lang", next); history.replaceState(history.state, "", u.toString()); }
    } catch (e) { /* ignore */ }
    const y = window.pageYOffset;
    renderAll();
    langListeners.slice().forEach(function (fn) { try { fn(next); } catch (e) { console.error(e); } });
    startHero();
    window.scrollTo(0, y);
    const again = focusSel ? $(focusSel) : null;
    if (again) { try { again.focus({ preventScroll: true }); } catch (e) { /* old browser */ } }
  }
  function updateMeta() {
    const title = PAGE === "games" ? t("allgames.title") + " · " + (L(S.brand.name) || "Fresheye")
      : L(S.seo.title) || L(S.brand.fullName) || "Fresheye";
    baseTitle = title;
    doc.title = activeGameId ? gameTitle(activeGameId) : title;
    const desc = $('meta[name="description"]');
    if (desc && L(S.seo.description) && PAGE === "home") desc.setAttribute("content", L(S.seo.description));
    const fav = $('link[rel="icon"][type="image/svg+xml"]');
    const favRef = mediaUrl(S.brand.favicon);
    if (fav && favRef !== PLACEHOLDER && /\.svg$/.test(favRef) && fav.getAttribute("href") !== favRef) fav.setAttribute("href", favRef);
  }
  let baseTitle = doc.title;

  /* ---------------------------------------------------------------------------
     5. TRUST BAR: short promises under the hero
  --------------------------------------------------------------------------- */
  function renderTrust() {
    const box = clear($("#trust"));
    if (!box) return;
    const items = S.trust.filter(function (x) { return isObj(x) && L(x.text); });
    box.hidden = !items.length;
    box.setAttribute("aria-label", t("a11y.trust"));
    append(box, h("ul", { class: "fe-trust__list fe-wrap" }, items.map(function (x, i) {
      return h("li", { class: "fe-trust__item fe-reveal", style: { "--i": i } }, [
        h("span", { class: "fe-trust__icon" + (i % 2 ? " is-magenta" : "") }, icon(ICONS[x.icon] ? x.icon : "star")),
        h("span", { class: "fe-trust__text", text: L(x.text) })
      ]);
    })));
  }

  /* ---------------------------------------------------------------------------
     6. FE OBJECT: the tools the scroll hero code uses (contract §9)
  --------------------------------------------------------------------------- */
  const FE = {
    h: h,
    t: t,
    lang: function () { return LANG; },
    dir: function () { return LANG === "ar" ? "rtl" : "ltr"; },
    onLangChange: function (fn) {
      if (typeof fn === "function") langListeners.push(fn);
      return function () { const i = langListeners.indexOf(fn); if (i >= 0) langListeners.splice(i, 1); };
    },
    data: DATA,
    L: L,
    priceText: priceText,
    mediaUrl: mediaUrl,
    img: img,
    openGame: function (id) { openGame(id, { push: true }); },
    gamesHref: gamesHref,
    waLink: waLink,
    scrollToId: function (id) { scrollToId(id); },
    reducedMotion: reducedMotion,
    toast: function (text) { toast(text); },
    // Extras (not required by the contract, handy for the hero)
    icon: icon,
    logoMark: logoMark,
    money: money,
    // Long smooth scrolls ("jumps"): startJump() before one, jumping() while it runs,
    // onJumpEnd(fn) when it is over (returns a function that stops listening)
    startJump: startJump,
    jumping: function () { return jumping; },
    onJumpEnd: function (fn) {
      if (typeof fn === "function") jumpEndFns.push(fn);
      return function () { const i = jumpEndFns.indexOf(fn); if (i >= 0) jumpEndFns.splice(i, 1); };
    }
  };

  /* ---------------------------------------------------------------------------
     7. SCROLL HERO
  --------------------------------------------------------------------------- */
  /* ---- Scroll hero "The FE Box" (start) ---- */
/* ---------------------------------------------------------------------------
   SCROLL HERO: "The FE Box"
   The hero is a tall section with a stage that stays pinned on screen while
   you scroll. Each scroll step is one "level": one game, then birthday parties.
   Scrolling turns a 3D box (the logo's box) from one game's photo to the next;
   scrolling up turns it back. Names, prices and buttons sit on a flat layer in
   front of the box, so they stay sharp and readable.
   With "reduce motion" switched on (or in browsers without 3D) the box doesn't
   turn: photos and texts simply cross-fade.
   The page always scrolls normally. We only listen to scrolling, never block it.
--------------------------------------------------------------------------- */
function initHero(FE) {
  const root = document.getElementById("hero");
  if (!root || !FE || typeof FE.h !== "function") return { destroy() {} };

  /* Tuning knobs */
  const FACES = 4;           // the box has 4 sides; level photos are recycled onto them
  const MAX_LEVELS = 20;     // games + the final level
  const REST_YAW = -15;       // at rest the box is turned a little, so you can see it's a box
  const DWELL = 0.17;        // at both ends of each scroll step the box holds still (share of a step)
  const DRIFT = 0.12;        // a little steady turning, so the box always answers your scrolling
  const SMOOTH_MS = 60;      // gentle smoothing so mouse-wheel steps look fluid
  const FLOOR_CELL = 56;     // size of the glowing floor grid squares (px, must match the CSS)
  // How wide a box side is on screen. The Worker's <link rel="preload" imagesizes> for the first
  // photo uses exactly this text, so the browser picks the same file for both.
  const IMG_SIZES = "(min-width: 760px) 34vw, 60vw";
  const PLACEHOLDER = "images/placeholder.svg";

  const h = FE.h;
  const data = FE.data || {};
  const settings = data.settings || {};
  const heroCfg = settings.hero || {};
  const rtl = FE.dir() === "rtl";
  const DIR = rtl ? -1 : 1;  // in Arabic the box turns the other way
  const RAD = Math.PI / 180;

  /* ---------- small helpers ---------- */
  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function mod(n, m) { return ((n % m) + m) % m; }
  function smooth(x) { return x * x * (3 - 2 * x); }
  function n3(v) { return String(Math.round(v * 1000) / 1000); }
  function n1(v) { return String(Math.round(v * 10) / 10); }
  // Hold still near each level, then turn with a soft start and a soft stop.
  function turnShare(f) { return clamp((f - DWELL) / (1 - 2 * DWELL), 0, 1); }
  function ease(f) { return smooth(turnShare(f)); }
  // Text from settings.texts, with an English fallback for keys that may be missing.
  function tx(key, vars, fallback) {
    const s = FE.t(key, vars);
    if (s && s !== key) return s;
    return String(fallback || "").replace(/\{(\w+)\}/g, (m, k) => (vars && vars[k] != null ? String(vars[k]) : m));
  }
  function el(tag, cls, attrs, kids) {
    const a = Object.assign({}, attrs || {});
    if (cls) a.class = cls;
    return h(tag, a, (kids || []).filter(Boolean));
  }
  // Write a style only when it changed (keeps every frame cheap).
  const written = new Map();
  function put(node, prop, val) {
    let c = written.get(node);
    if (!c) { c = {}; written.set(node, c); }
    if (c[prop] === val) return;
    c[prop] = val;
    node.style[prop] = val;
    if (prop === "clipPath" && "webkitClipPath" in node.style) node.style.webkitClipPath = val;
  }
  function clearWritten() {
    written.forEach((c, node) => {
      Object.keys(c).forEach((p) => { node.style[p] = ""; });
      if ("webkitClipPath" in node.style) node.style.webkitClipPath = "";
    });
    written.clear();
  }

  /* ---------- the levels (games in hero order, then the final level) ---------- */
  function asImage(ref, pool) {
    if (typeof ref !== "string" || !ref || /\.mp4$/i.test(ref)) return null;
    if (FE.mediaUrl(ref) === PLACEHOLDER && ref !== PLACEHOLDER) return null;
    const hit = pool.find((m) => m && m.type === "image" && m.src === ref);
    return hit || { type: "image", src: ref, thumb: null, poster: null, w: null, h: null, alt: null };
  }
  function firstImage(pool) {
    for (const m of pool) if (m && m.type === "image" && asImage(m.src, pool)) return m;
    for (const m of pool) if (m && m.type === "video" && asImage(m.poster, [])) return asImage(m.poster, []);
    return null;
  }
  function gameMedia(g) {
    const pool = Array.isArray(g.media) ? g.media : [];
    if (g.heroImage) {
      const vid = pool.find((m) => m && m.type === "video" && m.src === g.heroImage);
      const pick = vid ? asImage(vid.poster, []) : asImage(g.heroImage, pool);
      if (pick) return pick;
    }
    return firstImage(pool);
  }

  const gamesById = Object.create(null);
  (Array.isArray(data.games) ? data.games : []).forEach((g) => { if (g && g.id) gamesById[g.id] = g; });
  const levels = [];
  const used = Object.create(null);
  // The games are shown only here (there is no games list further down), so every visible game is a
  // level: first in the scroll hero order from the admin, then any others in the games' own order.
  const order = (Array.isArray(heroCfg.games) ? heroCfg.games : []).concat((Array.isArray(data.games) ? data.games : []).map((g) => g && g.id));
  order.forEach((id) => {
    const g = gamesById[id];
    if (!g || used[id] || g.visible === false || levels.length >= MAX_LEVELS - 1) return;
    used[id] = true;
    // A game that is closed or coming soon stays in the hero, shows its badge and has no Book button
    const badges = Array.isArray(g.badges) ? g.badges : [];
    const off = badges.indexOf("closed") !== -1 ? "closed" : badges.indexOf("soon") !== -1 ? "soon" : "";
    levels.push({
      kind: "game",
      id: g.id,
      name: FE.L(g.name) || g.id,
      kicker: tx("hero.kicker", null, "Only at Fresheye"),
      off: off,
      line: FE.L(g.short),
      price: FE.priceText(Array.isArray(g.prices) ? g.prices : []),
      media: gameMedia(g)
    });
  });
  const fin = heroCfg.final || {};
  // The last level's picture: the one chosen for it, else the main birthday photo, else a package photo
  const partyPool = [];
  const gallery = (settings.partyGallery || {}).media;
  if (Array.isArray(gallery)) partyPool.push(...gallery);
  (Array.isArray(data.packages) ? data.packages : []).forEach((p) => { if (p && Array.isArray(p.media)) partyPool.push(...p.media); });
  levels.push({
    kind: "final",
    id: "parties",
    name: FE.L(fin.title) || tx("nav.parties", null, "Birthday parties"),
    kicker: tx("hero.finalKicker", null, "Final level"),
    line: FE.L(fin.text),
    price: "",
    button: FE.L(fin.button) || tx("header.book", null, "Book now"),
    media: asImage(fin.image, partyPool) || firstImage(partyPool)
  });
  const N = levels.length;
  // The page's main heading: the tagline, or the centre's name if there is no tagline
  const tagline = FE.L((settings.brand || {}).tagline) || FE.L((settings.brand || {}).fullName) ||
    FE.L((settings.brand || {}).name) || "Fresheye";
  const brandIcon = (settings.brand || {}).icon || "images/brand/icon-dark.svg";

  /* ---------- build the DOM ---------- */
  // HUD: "LEVEL 3 / 10", a skip link and one bar segment per level
  const count = el("p", "fe-hero__count", { text: "" });
  const skip = el("a", "fe-hero__skip", { href: "#parties", on: { click: onSkip } }, [
    el("span", null, { text: tx("hero.skip", null, "Skip intro") }),
    el("span", "fe-hero__skiparrow", { "aria-hidden": "true" })
  ]);
  const segFills = [];
  const segs = levels.map((lv, j) => {
    const fill = el("span", "fe-hero__segfill");
    fill.style.setProperty("--fe-i", String(j));
    segFills.push(fill);
    return el("button", "fe-hero__seg", {
      type: "button",
      tabindex: j === 0 ? "0" : "-1",
      "aria-label": tx("hero.jump", { n: j + 1, name: lv.name }, "Go to level {n}: {name}"),
      on: { click: () => jumpTo(j) }
    }, [el("span", "fe-hero__segbar", { "aria-hidden": "true" }, [fill])]);
  });
  const segWrap = el("div", "fe-hero__segs", {
    role: "toolbar",
    "aria-label": tx("hero.levels", null, "Levels"),
    on: { keydown: onSegKey }
  }, segs);
  // "View all games": the page with every game and all its details
  const allLink = FE.gamesHref ? el("a", "fe-hero__all", { href: FE.gamesHref() }, [
    FE.icon ? FE.icon("grid") : null,
    el("span", null, { text: tx("hero.allGames", null, "View all games") })
  ]) : null;
  const hud = el("div", "fe-hero__hud", null, [el("div", "fe-hero__hudrow", null, [count, allLink, skip]), segWrap]);

  // Level 1 "title screen": the tagline (the page's main heading)
  const intro = tagline ? el("div", "fe-hero__intro", null, [el("h1", "fe-hero__title", { text: tagline })]) : null;

  // The 3D box. It is decoration only (aria-hidden): all its information is in the text layer.
  const faces = [];
  for (let k = 0; k < FACES; k++) {
    const slot = el("div", "fe-hero__slot");
    const tint = el("div", "fe-hero__tint");
    const face = el("div", "fe-hero__face", null, [slot, tint]);
    faces.push({ el: face, slot, tint, level: null, node: null, brand: null, stale: true, side: "", hidden: null });
  }
  const box = el("div", "fe-hero__box", { on: { click: onBoxClick } }, faces.map((f) => f.el));
  const halo = el("div", "fe-hero__halo");
  const shadow = el("div", "fe-hero__shadow");
  const rig = el("div", "fe-hero__rig", null, [halo, shadow, box]);
  const scene = el("div", "fe-hero__scene", { "aria-hidden": "true" }, [rig]);

  // Previous / next game arrows beside the box (they scroll the page to that level)
  const arrow = (d) => el("button", "fe-hero__arrow fe-hero__arrow--" + (d < 0 ? "prev" : "next"), {
    type: "button",
    "aria-label": d < 0 ? tx("hero.prev", null, "Previous game") : tx("hero.next", null, "Next game"),
    on: { click: () => stepBy(d) }
  }, [FE.icon ? FE.icon(d < 0 ? "prev" : "next") : el("span", "fe-hero__chev")]);
  const prevBtn = N > 1 ? arrow(-1) : null;
  const nextBtn = N > 1 ? arrow(1) : null;
  const arrows = N > 1 ? el("div", "fe-hero__arrows", null, [prevBtn, nextBtn]) : null;

  // The text layer: one block per level
  const blocks = levels.map(buildLevel);
  const copy = el("div", "fe-hero__copy", null, blocks.map((b) => b.el));

  const hint = el("p", "fe-hero__hint", { "aria-hidden": "true" }, [
    el("span", null, { text: tx("hero.scrollHint", null, "Scroll to play") }),
    el("span", "fe-hero__hintarrow")
  ]);
  const live = el("p", "fe-hero__sr", { "aria-live": "polite" });
  const floor = el("div", "fe-hero__floor");
  const bg = el("div", "fe-hero__bg", { "aria-hidden": "true" }, [el("div", "fe-hero__floorwrap", null, [floor])]);
  const stage = el("div", "fe-hero__stage", null, [bg, hud, intro, scene, arrows, copy, hint, live].filter(Boolean));

  function buildLevel(lv, j) {
    const nameId = "fe-hero-name-" + (j + 1);
    // A closed / coming-soon game shows that badge where the small line above the name usually is
    const kicker = lv.off ? el("p", "fe-hero__chip fe-hero__chip--" + lv.off, { text: tx("badge." + lv.off, null, lv.off === "soon" ? "Coming soon" : "Temporarily closed") })
      : lv.kicker && j > 0 ? el("p", "fe-hero__kicker", { text: lv.kicker }) : null;
    const name = el("h2", "fe-hero__name", { id: nameId, text: lv.name });
    const line = lv.line ? el("p", "fe-hero__line", { text: lv.line }) : null;
    const price = lv.price ? el("p", "fe-hero__price", { text: lv.price }) : null;
    let buttons;
    if (lv.kind === "game") {
      buttons = [
        lv.off ? null : el("a", "fe-hero__btn fe-hero__btn--book", {
          href: FE.waLink(FE.t("wa.game", { game: lv.name })),
          target: "_blank",
          rel: "noopener",
          "aria-describedby": nameId,
          text: tx("hero.book", null, "Book")
        }),
        el("button", "fe-hero__btn fe-hero__btn--ghost", {
          type: "button",
          "aria-describedby": nameId,
          text: tx("hero.details", null, "Details"),
          on: { click: () => FE.openGame(lv.id) }
        })
      ].filter(Boolean);
    } else {
      buttons = [el("button", "fe-hero__btn fe-hero__btn--book", {
        type: "button",
        text: lv.button,
        on: { click: () => FE.scrollToId("parties") }
      })];
    }
    const actions = el("div", "fe-hero__actions", null, buttons);
    const kids = [kicker, name, line, price, actions].filter(Boolean);
    const node = el("div", "fe-hero__level", { "data-level": String(j + 1) }, kids);
    return { el: node, j, kids, name, buttons, key: null, on: null };
  }

  // Put everything into #hero
  const addedClasses = ["fe-hero--on", rtl ? "fe-hero--rtl" : "fe-hero--ltr"];
  while (root.firstChild) root.removeChild(root.firstChild);
  root.appendChild(stage);
  addedClasses.forEach((c) => root.classList.add(c));
  root.style.setProperty("--fe-n", String(N));

  /* ---------- face content (photos are recycled onto the 4 sides) ---------- */
  const nodes = [];       // one art node per level, made when first needed
  let ahead = document.readyState === "complete";   // may we load photos beyond level 1 yet?
  let aheadTimer = 0;     // waits a moment after the first photo before loading the next ones
  let jumpTarget = -1;    // the level a long jump goes to (only its photo loads on the way)

  function placeholderNode(lv) {
    return el("div", "fe-hero__ph", null, [el("span", "fe-hero__phname", { text: lv.name })]);
  }
  function brandNode() {
    const kids = [];
    if (FE.mediaUrl(brandIcon) !== PLACEHOLDER) {
      const icon = FE.img({ type: "image", src: brandIcon, thumb: null, poster: null, w: null, h: null, alt: null }, { eager: true, alt: "" });
      icon.alt = "";
      kids.push(icon);
    }
    return el("div", "fe-hero__brand", null, kids);
  }
  function makeImg(L) {
    const lv = levels[L];
    // The first photo is the most important one: it loads at once with high priority, and asks for
    // exactly what the Worker's <link rel="preload"> asks for (same srcset and sizes).
    const img = FE.img(lv.media, { sizes: IMG_SIZES, eager: true, alt: "", priority: L === 0 ? "high" : null });
    if (L === 0) {
      // Once it has arrived (or failed), get the next levels' photos ready too
      const next = () => { if (!aheadTimer && !destroyed) aheadTimer = setTimeout(goAhead, 600); };
      img.addEventListener("load", next, { once: true });
      img.addEventListener("error", next, { once: true });
    }
    img.alt = "";
    img.loading = "eager";
    img.decoding = "async";
    img.draggable = false;
    img.classList.add("fe-hero__img");
    return img;
  }
  function contentFor(L, face) {
    if (L < 0 || L >= N) return face.brand || (face.brand = brandNode());
    let node = nodes[L];
    if (!node) node = nodes[L] = el("div", "fe-hero__art", null, [placeholderNode(levels[L])]);
    // During a long jump only the level we jump to gets its photo (see FE.startJump)
    const jumpingPast = FE.jumping && FE.jumping() && L !== jumpTarget;
    if (levels[L].media && !node.feImg && (L === 0 || ahead) && (L === 0 || !jumpingPast)) {
      node.feImg = makeImg(L);
      node.appendChild(node.feImg);
    }
    return node;
  }
  function fillFace(face, L) {
    face.level = L;
    face.stale = false;
    const node = contentFor(L, face);
    if (face.node !== node) {
      if (face.node && face.node.parentNode === face.slot) face.slot.removeChild(face.node);
      face.slot.appendChild(node);
      face.node = node;
    }
  }
  function goAhead() {
    if (ahead || destroyed) return;
    ahead = true;
    faces.forEach((f) => { f.stale = true; });
    schedule();
  }

  /* ---------- sizes (on start, resize and orientation change) ---------- */
  let W = 0, H = 0, stepPx = 1, stickyTop = 0, split = false, introShift = 0, introScale = 1;
  function layout() {
    if (destroyed) return;
    const cs = getComputedStyle(stage);
    stickyTop = parseFloat(cs.top) || 0;
    split = cs.getPropertyValue("--fe-split").trim() === "1";
    stepPx = N > 1 ? Math.max(1, (root.offsetHeight - stage.offsetHeight) / (N - 1)) : 1;
    const sw = scene.clientWidth, sh = scene.clientHeight;
    const aspect = split ? 1.1 : 1.2;                 // face height / width
    let w = sw * (split ? 0.6 : 0.62);
    let hh = w * aspect;
    const maxH = sh * (split ? 0.8 : 0.78);
    if (hh > maxH) { hh = maxH; w = hh / aspect; }
    W = Math.max(60, Math.round(w));
    H = Math.max(72, Math.round(hh));
    rig.style.setProperty("--fe-w", W + "px");
    rig.style.setProperty("--fe-h", H + "px");
    if (arrows) arrows.style.setProperty("--fe-w", W + "px");
    rig.style.perspective = Math.round(W * 3.4) + "px";
    faces.forEach((f, k) => {
      f.el.style.transform = flat ? "" : "rotateY(" + DIR * k * 90 + "deg) translateZ(" + W / 2 + "px)";
    });
    // On phones the tagline sits above the box on level 1: make room for it.
    introShift = 0;
    introScale = 1;
    if (intro && !split) {
      const top = intro.offsetHeight + 6;
      const bottom = sh - hint.offsetHeight - 8;
      const room = Math.max(40, bottom - top);
      introScale = Math.min(1, room / (H * 1.08));
      introShift = (top + bottom) / 2 - sh / 2;
    }
    [rig, box, arrows].forEach((n) => { const c = n && written.get(n); if (c) delete c.transform; });
  }

  /* ---------- drawing one frame ---------- */
  let flat = false, active = -1, liveTimer = 0;
  const shown = new Set();

  function render(p) {
    const last = N - 1;
    const i = Math.min(last, Math.floor(p));
    const f = i >= last ? 0 : p - i;
    const t = ease(f);
    const a = i + t;                                        // eased level position
    const turn = flat ? a : i + t * (1 - DRIFT) + f * DRIFT; // where the box is, in levels
    const phase = Math.sin(Math.PI * t);                    // 0 at rest, 1 half way through a turn
    const iv = intro ? 1 - smooth(clamp(p / 0.4, 0, 1)) : 0; // tagline: only on level 1
    renderBox(turn, phase, p, iv);
    renderTexts(i + turnShare(f));                          // texts follow the scroll evenly
    renderHud(p, iv);
    if (p > 0.01) goAhead();
  }

  function renderBox(turn, phase, p, iv) {
    const base = Math.floor(turn + 1e-6);
    for (let L = base - 1; L <= base + 2; L++) {
      const face = faces[mod(L, FACES)];
      if (face.level !== L || face.stale) fillFace(face, L);
      let visible;
      if (flat) {
        const op = L === base ? 1 : L === base + 1 ? turn - base : 0;
        visible = op > 0.001;
        put(face.el, "opacity", visible ? n3(op) : "0");
        put(face.el, "zIndex", String(L - base + 2));
      } else {
        // angle of this side on screen: 0 = facing you, below 0 = on the left
        const th = DIR * ((L - turn) * 90 + REST_YAW * (1 - phase));
        visible = Math.abs(th) < 90.5;
        if (visible) {
          const s = Math.sin(th * RAD);
          const side = s < 0 ? "is-l" : "is-r";      // left side glows cyan, right side magenta (like the logo)
          if (face.side !== side) {
            if (face.side) face.tint.classList.remove(face.side);
            face.tint.classList.add(side);
            face.side = side;
          }
          put(face.tint, "opacity", n3(clamp((Math.abs(s) - 0.27) * 2.3, 0, 1)));
        }
      }
      if (face.hidden !== !visible) {
        face.hidden = !visible;
        face.el.classList.toggle("is-hid", !visible);
      }
    }
    if (flat) {
      put(rig, "transform", introShift ? "translate(0," + n1(introShift) + "px) scale(" + n3(introScale) + ")" : "none");
      if (arrows) put(arrows, "transform", introShift ? "translate(0," + n1(introShift) + "px)" : "none");
      return;
    }
    const yaw = DIR * (REST_YAW * (1 - phase) - turn * 90);
    put(box, "transform", "translate3d(0,0," + -W / 2 + "px) rotateY(" + n3(yaw) + "deg)");
    const s = (1 - (1 - introScale) * iv) * (1 - 0.05 * phase);
    const y = introShift * iv - 10 * phase;
    put(rig, "transform", "translate(0," + n1(y) + "px) scale(" + n3(s) + ")");
    if (arrows) put(arrows, "transform", iv > 0 && introShift ? "translate(0," + n1(introShift * iv) + "px)" : "none");
    put(halo, "opacity", n3(0.4 + 0.6 * phase));
    put(shadow, "opacity", n3(0.65 + 0.35 * phase));
    put(floor, "transform", "rotateX(74deg) translate3d(0," + n1((p * FLOOR_CELL * 1.5) % FLOOR_CELL) + "px,0)");
  }

  function renderTexts(a) {
    setActive(clamp(Math.round(a), 0, N - 1));
    const lo = Math.max(0, Math.floor(a) - 1), hi = Math.min(N - 1, Math.floor(a) + 2);
    shown.forEach((j) => { if (j < lo || j > hi) renderBlock(blocks[j], 9); });
    for (let j = lo; j <= hi; j++) renderBlock(blocks[j], a - j);
  }

  // d = how far this level is from the current position (negative = still to come)
  function renderBlock(b, d) {
    const v = clamp((0.46 - Math.abs(d)) / 0.3, 0, 1);
    const on = v > 0 || b.j === active;              // the current level stays focusable, even when faded out
    const key = !on ? "0" : (d < 0 ? "-" : "+") + n3(v);
    if (b.key === key) return;
    b.key = key;
    if (!on) {
      b.el.classList.remove("is-on");
      shown.delete(b.j);
      return;
    }
    b.el.classList.add("is-on");
    shown.add(b.j);
    if (flat) { put(b.el, "opacity", n3(smooth(v))); return; }
    const incoming = d < 0;
    const n = b.kids.length;
    const S = 0.14;                                   // small delay between the lines
    for (let k = 0; k < n; k++) {
      const kv = smooth(clamp(v * (1 + (n - 1) * S) - k * S, 0, 1));
      const kid = b.kids[k];
      const dx = (1 - kv) * 28 * (incoming ? 1 : -1) * DIR;
      put(kid, "transform", kv >= 1 ? "none" : "translate(" + n1(dx) + "px,0)");
      if (kid === b.name) {
        // the name is wiped in (and out) in reading direction
        // from 112% (all hidden, glow too) to -12% (all shown); the open side keeps room for the glow
        const cut = n1((1 - kv) * 124 - 12) + "%", open = "-12%";
        const cutRight = incoming !== rtl;
        put(kid, "clipPath", kv >= 1 ? "none" : "inset(-30% " + (cutRight ? cut : open) + " -30% " + (cutRight ? open : cut) + ")");
      } else {
        put(kid, "opacity", n3(kv));
      }
    }
  }

  function renderHud(p, iv) {
    for (let j = 0; j < N; j++) put(segFills[j], "transform", "scaleX(" + n3(clamp(p - j + 1, 0, 1)) + ")");
    if (intro) {
      put(intro, "opacity", n3(iv));
      if (!flat) put(intro, "transform", iv >= 1 ? "none" : "translate(0," + n1(-(1 - iv) * 14) + "px)");
      intro.classList.toggle("is-off", iv <= 0);
    }
    const hv = N > 1 ? 1 - clamp(p / 0.12, 0, 1) : 0;
    put(hint, "opacity", n3(hv));
    hint.classList.toggle("is-off", hv <= 0);
  }

  /* ---------- the current level: focus, screen readers, HUD ---------- */
  const HAS_INERT = "inert" in HTMLElement.prototype;
  function setInteractive(b, on) {
    if (b.on === on) return;
    b.on = on;
    b.el.classList.toggle("is-active", on);
    if (on) b.el.removeAttribute("aria-hidden");
    else b.el.setAttribute("aria-hidden", "true");
    if (HAS_INERT) b.el.inert = !on;
    else b.buttons.forEach((btn) => { if (on) btn.removeAttribute("tabindex"); else btn.setAttribute("tabindex", "-1"); });
  }

  function setActive(j) {
    if (j === active) return;
    const prev = active;
    active = j;
    setInteractive(blocks[j], true);
    blocks[j].el.classList.add("is-on");     // visible, so it can take focus
    blocks[j].key = null;
    shown.add(j);
    // keep keyboard focus in the same place when the level changes under it
    const focused = document.activeElement;
    if (prev >= 0 && focused && blocks[prev].el.contains(focused)) {
      const idx = blocks[prev].buttons.indexOf(focused);
      const next = blocks[j].buttons[Math.min(Math.max(idx, 0), blocks[j].buttons.length - 1)];
      if (next) next.focus({ preventScroll: true });
    }
    blocks.forEach((b, k) => { if (k !== j) setInteractive(b, false); });
    const label = tx("hero.level", { n: j + 1, total: N }, "LEVEL {n} / {total}");
    count.textContent = label;
    if (j === aim) aim = -1;
    if (prevBtn) prevBtn.setAttribute("aria-disabled", j <= 0 ? "true" : "false");
    if (nextBtn) nextBtn.setAttribute("aria-disabled", j >= N - 1 ? "true" : "false");
    segs.forEach((s, k) => {
      if (k === j) s.setAttribute("aria-current", "step");
      else s.removeAttribute("aria-current");
    });
    if (!segWrap.contains(document.activeElement)) segs.forEach((s, k) => { s.tabIndex = k === j ? 0 : -1; });
    // tell screen readers which level is showing, once scrolling settles
    clearTimeout(liveTimer);
    if (prev >= 0) liveTimer = setTimeout(() => { live.textContent = label + ": " + levels[j].name; }, 700);
  }

  /* ---------- scroll loop: one passive listener + requestAnimationFrame ---------- */
  let raf = 0, cur = -1, lastT = 0, inView = true, destroyed = false;
  // Where the hero's top edge is on screen. Measured in the scroll event, before the browser starts this
  // frame's style work, so the frame itself never forces a style or layout update. null = measure in the frame.
  let topNow = null;
  // Phones and tablets scroll smoothly by themselves: follow the finger at once, no extra smoothing
  const TOUCH = !!(window.matchMedia && window.matchMedia("(hover: none) and (pointer: coarse)").matches);
  function schedule() { if (!raf && !destroyed) raf = requestAnimationFrame(frame); }
  function frame(now) {
    raf = 0;
    if (destroyed) return;
    // read once…
    const top = topNow !== null ? topNow : root.getBoundingClientRect().top;
    topNow = top;
    const target = N > 1 ? clamp((stickyTop - top) / stepPx, 0, N - 1) : 0;
    if (cur < 0 || flat || TOUCH) {
      cur = target;
    } else {
      const dt = lastT ? Math.min(64, Math.max(1, now - lastT)) : 16;
      cur += (target - cur) * (1 - Math.exp(-dt / SMOOTH_MS));
      if (Math.abs(target - cur) < 0.0006) cur = target;
    }
    lastT = cur === target ? 0 : now;
    // …then write
    render(cur);
    if (cur !== target) schedule();
  }
  function onScroll() {
    if (!inView) { topNow = null; return; }
    topNow = root.getBoundingClientRect().top;
    schedule();
  }
  let resizeRaf = 0;
  function onResize() {
    if (resizeRaf || destroyed) return;
    resizeRaf = requestAnimationFrame(() => {
      resizeRaf = 0;
      // Which level are we on now? (in levels, with the old step length)
      const before = stepPx;
      const p = N > 1 ? (stickyTop - root.getBoundingClientRect().top) / before : 0;
      layout();
      // Turning the phone changes how far one level is: scroll so we stay on the same level
      if (N > 1 && p > 0.02 && p < N - 1.02 && Math.abs(stepPx - before) > 1) {
        const y = window.pageYOffset + root.getBoundingClientRect().top - stickyTop + p * stepPx;
        window.scrollTo(0, Math.round(y));
      }
      cur = -1;
      topNow = null;
      schedule();
    });
  }
  // After a long jump, load the photos for wherever we landed (only if the hero is on screen)
  const offJumpEnd = FE.onJumpEnd ? FE.onJumpEnd(() => {
    jumpTarget = -1;
    if (destroyed) return;
    faces.forEach((f) => { f.stale = true; });
    if (inView) schedule();
  }) : null;

  /* ---------- buttons and keys ---------- */
  function jumpTo(j) {
    const top = root.getBoundingClientRect().top;
    const y = (window.pageYOffset || document.documentElement.scrollTop) + top - stickyTop + j * stepPx;
    const smooth = !FE.reducedMotion();
    if (smooth && FE.startJump && Math.abs(j - active) > 1) {
      // Flying past several levels: don't load their photos, only the one we go to (starting now)
      FE.startJump();
      jumpTarget = j;
      goAhead();
      contentFor(j, null);
    }
    window.scrollTo({ top: Math.ceil(y), behavior: smooth ? "smooth" : "auto" });
  }
  // The arrows: one level back or forward. Quick clicks keep counting from the level we are already going to.
  let aim = -1, aimTimer = 0;
  function stepBy(d) {
    const from = aim >= 0 ? aim : Math.max(0, active);
    const j = clamp(from + d, 0, N - 1);
    if (j === from) return;
    aim = j;
    clearTimeout(aimTimer);
    aimTimer = setTimeout(() => { aim = -1; }, 1200);
    jumpTo(j);
  }
  function onSkip(e) {
    e.preventDefault();
    // Go to the first section after the hero (and the trust bar) that is shown; also moves keyboard focus there
    let next = root.nextElementSibling;
    while (next && (next.hidden || !next.id || next.id === "trust")) next = next.nextElementSibling;
    FE.scrollToId(next ? next.id : "main");
  }
  function onSegKey(e) {
    const idx = segs.indexOf(document.activeElement);
    if (idx < 0) return;
    const fwd = rtl ? "ArrowLeft" : "ArrowRight";
    const back = rtl ? "ArrowRight" : "ArrowLeft";
    let next = -1;
    if (e.key === fwd) next = Math.min(N - 1, idx + 1);
    else if (e.key === back) next = Math.max(0, idx - 1);
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = N - 1;
    if (next < 0) return;
    e.preventDefault();
    segs.forEach((s, k) => { s.tabIndex = k === next ? 0 : -1; });
    segs[next].focus();
  }
  // Tapping the box opens the current game (the "Details" button does the same for keyboards).
  function onBoxClick() {
    const lv = levels[Math.max(0, active)];
    if (!lv) return;
    if (lv.kind === "game") FE.openGame(lv.id);
    else FE.scrollToId("parties");
  }

  /* ---------- 3D or flat (reduced motion / no 3D support) ---------- */
  const mq = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  const can3d = !!(window.CSS && CSS.supports &&
    (CSS.supports("transform-style", "preserve-3d") || CSS.supports("-webkit-transform-style", "preserve-3d")));
  function setMode() {
    if (destroyed) return;
    flat = !can3d || !!FE.reducedMotion();
    root.classList.toggle("fe-hero--flat", flat);
    root.classList.toggle("fe-hero--3d", !flat);
    clearWritten();
    blocks.forEach((b) => { b.key = null; });
    faces.forEach((f) => {
      f.stale = true;
      if (f.side) { f.tint.classList.remove(f.side); f.side = ""; }
    });
    layout();
    cur = -1;
    topNow = null;
    schedule();
  }

  /* ---------- start ---------- */
  setMode();
  if (raf) { cancelAnimationFrame(raf); raf = 0; }
  frame(performance.now());          // draw the first frame right away (no flash)
  root.classList.add("fe-hero--ready");
  addedClasses.push("fe-hero--ready", "fe-hero--flat", "fe-hero--3d", "is-live");

  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onResize, { passive: true });
  window.addEventListener("orientationchange", onResize, { passive: true });
  if (mq) {
    if (mq.addEventListener) mq.addEventListener("change", setMode);
    else if (mq.addListener) mq.addListener(setMode);
  }
  let ro = null, io = null;
  if (window.ResizeObserver) {
    ro = new ResizeObserver(onResize);
    ro.observe(stage);
    ro.observe(scene);
    // the announcement bar above the hero can change height (or be closed): measure again
    const above = document.getElementById("announce");
    if (above) ro.observe(above);
  }
  if (window.IntersectionObserver) {
    io = new IntersectionObserver((entries) => {
      inView = entries[entries.length - 1].isIntersecting;
      root.classList.toggle("is-live", inView);   // turns on will-change only while the hero is on screen
      if (inView) { cur = -1; topNow = null; schedule(); }
    }, { rootMargin: "120px 0px" });
    io.observe(root);
  } else {
    root.classList.add("is-live");
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(onResize, () => {});
  if (!levels[0].media) goAhead();

  return {
    destroy() {
      destroyed = true;
      if (raf) cancelAnimationFrame(raf);
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      clearTimeout(liveTimer);
      clearTimeout(aheadTimer);
      clearTimeout(aimTimer);
      if (offJumpEnd) offJumpEnd();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("orientationchange", onResize);
      if (mq) {
        if (mq.removeEventListener) mq.removeEventListener("change", setMode);
        else if (mq.removeListener) mq.removeListener(setMode);
      }
      if (ro) ro.disconnect();
      if (io) io.disconnect();
      while (root.firstChild) root.removeChild(root.firstChild);
      addedClasses.forEach((c) => root.classList.remove(c));
      root.style.removeProperty("--fe-n");
    }
  };
}
/* ---- Scroll hero (end) ---- */

  /* ---------------------------------------------------------------------------
     8. GAME TYPES AND BADGES (used by the scroll hero and the game popup)
  --------------------------------------------------------------------------- */
  const CATS = ["vr", "laser-tag", "interactive", "arcade"];
  const BADGES = ["new", "popular", "soon", "closed"];
  function gameById(id) {
    for (let i = 0; i < DATA.games.length; i++) if (DATA.games[i].id === id) return DATA.games[i];
    return null;
  }
  function badgesOf(item) { return BADGES.filter(function (b) { return arr(item.badges).indexOf(b) !== -1; }); }
  function isUnavailable(g) { const b = arr(g.badges); return b.indexOf("closed") !== -1 || b.indexOf("soon") !== -1; }
  function catName(c) { return CATS.indexOf(c) !== -1 ? t("cat." + c) : ""; }
  function badgeEl(b) {
    return h("span", { class: "fe-badge fe-badge--" + b }, [
      b === "new" ? icon("sparkle") : b === "popular" ? icon("star") : null,
      t("badge." + b)
    ]);
  }
  // A drawn panel used when a game has no photo yet: neon grid floor + the game type's icon
  function artPanel(cat, note) {
    const c = CATS.indexOf(cat) !== -1 ? cat : "arcade";
    return h("div", { class: "fe-art fe-art--" + c, "aria-hidden": note ? null : "true" }, [
      h("span", { class: "fe-art__sky" }),
      h("span", { class: "fe-art__floor" }),
      h("span", { class: "fe-art__icon" }, icon(c)),
      note ? h("span", { class: "fe-art__note", text: note }) : null
    ]);
  }
  // Slight 3D tilt of cards under the mouse (only for a real mouse, never with reduced motion)
  let tiltCard = null, tiltRaf = 0, tiltX = 0, tiltY = 0;
  function tiltOk() { return mqHover && mqHover.matches && !reducedMotion(); }
  function onTiltMove(e) {
    if (!tiltOk() || e.pointerType !== "mouse") return;
    const card = e.target.closest(".fe-card");
    if (card !== tiltCard) { resetTilt(); tiltCard = card; }
    if (!card) return;
    const r = card.getBoundingClientRect();
    tiltX = (e.clientX - r.left) / r.width - 0.5;
    tiltY = (e.clientY - r.top) / r.height - 0.5;
    if (!tiltRaf) tiltRaf = requestAnimationFrame(function () {
      tiltRaf = 0;
      if (!tiltCard) return;
      tiltCard.style.setProperty("--rx", (-tiltY * 6).toFixed(2) + "deg");
      tiltCard.style.setProperty("--ry", (tiltX * 8).toFixed(2) + "deg");
      tiltCard.style.setProperty("--mx", ((tiltX + 0.5) * 100).toFixed(1) + "%");
      tiltCard.style.setProperty("--my", ((tiltY + 0.5) * 100).toFixed(1) + "%");
      tiltCard.classList.add("is-tilt");
    });
  }
  function resetTilt() {
    if (!tiltCard) return;
    tiltCard.classList.remove("is-tilt");
    tiltCard.style.removeProperty("--rx");
    tiltCard.style.removeProperty("--ry");
    tiltCard = null;
  }

  /* ---------------------------------------------------------------------------
     9. POPUPS: game details (gallery + lightbox), and the shared popup frame
  --------------------------------------------------------------------------- */
  let activeModal = null;      // the popup that is open right now
  let activeGameId = null;
  function gameTitle(id) {
    const g = gameById(id);
    return (g ? L(g.name) + " · " : "") + (L(S.brand.name) || "Fresheye");
  }
  // Things Tab can reach inside a popup: shown on screen and not taken out of the Tab order
  function focusables(el) {
    return $$('a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), video[controls], iframe, [tabindex]:not([tabindex="-1"])', el)
      .filter(function (x) { return x.tabIndex >= 0 && x.offsetParent !== null; });
  }
  function setInert(on) {
    Array.prototype.forEach.call(doc.body.children, function (el) {
      if (activeModal && el === activeModal.el) return;
      if (el.classList.contains("fe-toast") || el.tagName === "SCRIPT") return;
      if (on) { el.setAttribute("inert", ""); el.setAttribute("aria-hidden", "true"); }
      else { el.removeAttribute("inert"); el.removeAttribute("aria-hidden"); }
    });
  }
  // Open a popup. opts: {kind, labelledBy, label, className, onClose, history}
  function openModal(content, opts) {
    const o = opts || {};
    if (activeModal) closeModal(true);
    if (menuOpen) setMenu(false);
    const closeBtn = h("button", { class: "fe-modal__close", type: "button", "aria-label": t("a11y.close"), "data-action": "modal-close" }, icon("close"));
    const panel = h("div", { class: "fe-modal__panel fe-frame", tabindex: "-1" }, [closeBtn, content]);
    const el = h("div", {
      class: "fe-modal" + (o.className ? " " + o.className : ""), role: "dialog", "aria-modal": "true",
      "aria-labelledby": o.labelledBy || null, "aria-label": o.labelledBy ? null : (o.label || null)
    }, [h("div", { class: "fe-modal__backdrop", "data-action": "modal-close" }), panel]);
    activeModal = { el: el, kind: o.kind || "modal", opener: doc.activeElement, onClose: o.onClose || null, pushed: false };
    doc.body.appendChild(el);
    setInert(true);
    root.classList.add("fe-locked");
    if (o.history !== false) {
      try { history.pushState({ feModal: activeModal.kind }, "", o.url || location.href); activeModal.pushed = true; } catch (e) { /* ignore */ }
    }
    // Move keyboard focus into the popup at once; the fade-in starts on the next frame
    const first = o.focus || closeBtn;
    try { first.focus({ preventScroll: true }); } catch (e) { first.focus(); }
    requestAnimationFrame(function () {
      if (activeModal && activeModal.el === el) el.classList.add("is-open");
    });
    return activeModal;
  }
  // Close the open popup. "silent" = don't touch the browser history.
  function closeModal(silent) {
    const m = activeModal;
    if (!m) return;
    activeModal = null;
    if (m.onClose) { try { m.onClose(); } catch (e) { console.error(e); } }
    $$("video", m.el).forEach(function (v) { try { v.pause(); } catch (e) { /* ignore */ } });
    setInert(false);
    root.classList.remove("fe-locked");
    m.el.classList.remove("is-open");
    m.el.classList.add("is-closing");
    setTimeout(function () { if (m.el.parentNode) m.el.parentNode.removeChild(m.el); }, reducedMotion() ? 0 : 220);
    const steps = (m.pushed ? 1 : 0) + (m.lightboxPushed ? 1 : 0);
    if (!silent && steps) { m.closingByBack = true; history.go(-steps); }
    // Keyboard focus goes back to what opened the popup. If the page was opened on /g/<id>
    // (nothing opened it), it goes to the Details button of the scroll hero level on screen, else to the main content.
    const tries = [m.opener && m.opener !== doc.body && doc.contains(m.opener) ? m.opener : null,
      m.gameId ? $(".fe-hero__level.is-on .fe-hero__btn--ghost") : null, $("#main")];
    for (let i = 0; i < tries.length; i++) {
      const el = tries[i];
      if (!el) continue;
      try { el.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
      if (doc.activeElement === el) break;
    }
  }
  // Close button / backdrop / Esc
  function requestClose() {
    if (!activeModal) return;
    // A game photo shown full screen: first go back to the game popup.
    // A single picture (poster, review photo) closes at once.
    if (activeModal.kind !== "picture" && activeModal.el.classList.contains("is-lightbox")) { exitLightbox(activeModal.el); return; }
    if (activeModal.kind === "game" && !activeModal.pushed) {
      // The page was opened on /g/<id>: go to the home address instead of leaving the site
      try { history.replaceState(null, "", homeUrl()); } catch (e) { /* ignore */ }
      closeModal(true);
      return;
    }
    closeModal(false);
  }
  doc.addEventListener("keydown", function (e) {
    if (!activeModal) return;
    if (e.key === "Escape") { e.preventDefault(); requestClose(); return; }
    if (e.key === "Tab") {
      const list = focusables(activeModal.el);
      if (!list.length) { e.preventDefault(); return; }
      const first = list[0], last = list[list.length - 1];
      if (e.shiftKey && (doc.activeElement === first || !activeModal.el.contains(doc.activeElement))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (doc.activeElement === last || !activeModal.el.contains(doc.activeElement))) { e.preventDefault(); first.focus(); }
      return;
    }
    if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && !/^(INPUT|TEXTAREA|SELECT|VIDEO)$/.test(doc.activeElement.tagName)) {
      const g = $(".fe-gallery", activeModal.el);
      if (!g) return;
      e.preventDefault();
      const fwd = (e.key === "ArrowRight") !== (LANG === "ar");
      galleryStep(g, fwd ? 1 : -1);
    }
  });

  // Gallery: swipe (native scrolling with snap points), arrows, dots, counter
  function videoEl(m, name) {
    const v = h("video", {
      class: "fe-gallery__video", src: mediaUrl(m.src), poster: isRealMedia(m.poster) ? mediaUrl(m.poster) : null,
      muted: true, playsinline: true, "webkit-playsinline": true, loop: true, controls: true, preload: "none",
      "aria-label": t("game.video") + (name ? ": " + name : "")
    });
    v.muted = true;
    v.playsInline = true;
    return v;
  }
  function buildGallery(items, name) {
    const total = items.length;
    const slides = items.map(function (m, i) {
      const label = m.type === "video" ? t("game.video") : t("game.photo", { n: i + 1, total: total });
      return h("div", { class: "fe-gallery__slide", role: "group", "aria-roledescription": t("a11y.slide"), "aria-label": label, "data-i": i, "data-kind": m.type },
        m.type === "video" ? videoEl(m, name)
          : h("button", { class: "fe-gallery__zoom", type: "button", "data-action": "lightbox", "aria-label": t("game.fullscreen") + ": " + (L(m.alt) || name) },
              img(m, { alt: L(m.alt) || name, eager: i === 0, sizes: "(min-width: 980px) 920px, 100vw" })));
    });
    const track = h("div", { class: "fe-gallery__track" }, slides);
    const counter = h("p", { class: "fe-gallery__count", "aria-live": "polite", text: total > 1 ? countText(items[0].type === "video", 0, total) : "" });
    const dots = total > 1 ? h("div", { class: "fe-gallery__dots", "aria-hidden": "true" }, items.map(function (m, i) {
      return h("button", { class: "fe-gallery__dot" + (i === 0 ? " is-on" : "") + (m.type === "video" ? " is-video" : ""), type: "button", tabindex: "-1", "data-goto": i });
    })) : null;
    const g = h("div", { class: "fe-gallery" + (total > 1 ? " has-many" : ""), "data-i": "0", "data-total": String(total) }, [
      track,
      total > 1 ? h("button", { class: "fe-gallery__nav fe-gallery__nav--prev", type: "button", "aria-label": t("a11y.prev"), "data-step": "-1" }, icon("prev")) : null,
      total > 1 ? h("button", { class: "fe-gallery__nav fe-gallery__nav--next", type: "button", "aria-label": t("a11y.next"), "data-step": "1" }, icon("next")) : null,
      h("button", { class: "fe-gallery__exit", type: "button", "aria-label": t("a11y.close"), "data-action": "lightbox-exit" }, icon("close")),
      h("div", { class: "fe-gallery__bar" }, [counter, dots])
    ]);
    setSlideFocus(g, 0);
    let raf = 0;
    track.addEventListener("scroll", function () {
      if (raf) return;
      raf = requestAnimationFrame(function () { raf = 0; syncGallery(g); });
    }, { passive: true });
    // Play a video only while its slide is on screen
    if (window.IntersectionObserver && items.some(function (m) { return m.type === "video"; })) {
      const io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          const v = $("video", en.target);
          if (!v) return;
          if (en.isIntersecting && en.intersectionRatio > 0.6 && !reducedMotion()) { const p = v.play(); if (p && p.catch) p.catch(function () {}); }
          else v.pause();
        });
      }, { root: track, threshold: [0, 0.6, 1] });
      slides.forEach(function (s) { io.observe(s); });
      g._io = io;
    }
    return g;
  }
  function galleryIndex(g) {
    const track = $(".fe-gallery__track", g);
    const w = track.clientWidth || 1;
    return clamp(Math.round(Math.abs(track.scrollLeft) / w), 0, (+g.getAttribute("data-total") || 1) - 1);
  }
  // "Photo 2 of 4", or "Video" when the slide is a video
  function countText(isVideo, i, total) { return isVideo ? t("game.video") : t("game.photo", { n: i + 1, total: total }); }
  // Only the slide on screen can be reached with Tab. If focus was on another slide, it follows.
  function setSlideFocus(g, i) {
    $$(".fe-gallery__slide", g).forEach(function (sl, k) {
      const c = $(".fe-gallery__zoom, video", sl);
      if (!c) return;
      const had = doc.activeElement === c;
      c.tabIndex = k === i ? 0 : -1;
      if (had && k !== i) {
        const next = $(".fe-gallery__zoom, video", $$(".fe-gallery__slide", g)[i]);
        if (next) { try { next.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
      }
    });
  }
  function syncGallery(g) {
    const i = galleryIndex(g);
    if (String(i) === g.getAttribute("data-i")) return;
    g.setAttribute("data-i", String(i));
    const total = +g.getAttribute("data-total");
    const c = $(".fe-gallery__count", g);
    const slide = $$(".fe-gallery__slide", g)[i];
    if (c && total > 1) c.textContent = countText(!!slide && slide.getAttribute("data-kind") === "video", i, total);
    $$(".fe-gallery__dot", g).forEach(function (d, k) { d.classList.toggle("is-on", k === i); });
    setSlideFocus(g, i);
  }
  function galleryGo(g, i, instant) {
    const track = $(".fe-gallery__track", g);
    const total = +g.getAttribute("data-total") || 1;
    const target = clamp(i, 0, total - 1);
    const sign = LANG === "ar" ? -1 : 1;
    track.scrollTo({ left: sign * target * track.clientWidth, behavior: instant || reducedMotion() ? "auto" : "smooth" });
  }
  function galleryStep(g, step) {
    const total = +g.getAttribute("data-total") || 1;
    let i = galleryIndex(g) + step;
    if (i < 0) i = total - 1;          // wrap around
    if (i >= total) i = 0;
    galleryGo(g, i);
  }
  function setLightbox(modal, on) {
    const g = $(".fe-gallery", modal);
    if (!g) return;
    const i = galleryIndex(g);
    modal.classList.toggle("is-lightbox", on);
    requestAnimationFrame(function () { galleryGo(g, i, true); });
    const target = on ? $(".fe-gallery__exit", g) : $(".fe-gallery__zoom", $$(".fe-gallery__slide", g)[i] || g);
    if (target) { try { target.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
  }
  // Full-screen photos of a game are their own step in the browser history,
  // so the phone's Back button leaves full screen first (not the whole popup)
  function enterLightbox(modal) {
    setLightbox(modal, true);
    if (activeModal && activeModal.el === modal && activeModal.kind === "game" && !activeModal.lightboxPushed) {
      try { history.pushState({ feModal: "game", feLightbox: true }, "", location.href); activeModal.lightboxPushed = true; } catch (e) { /* ignore */ }
    }
  }
  function exitLightbox(modal) {
    setLightbox(modal, false);
    if (activeModal && activeModal.el === modal && activeModal.lightboxPushed) {
      activeModal.lightboxPushed = false;
      history.back();
    }
  }

  // A game's prices: a list when there are several, else one line. Then the price note, if any.
  function gamePrices(g) {
    const prices = arr(g.prices).filter(isObj);
    const note = L(g.priceNote);
    let block;
    if (!S.features.hidePrices && prices.length > 1) {
      block = h("ul", { class: "fe-pop__prices", "aria-label": t("game.prices") }, prices.map(function (p) {
        return h("li", null, [h("span", { text: L(p.label) }), h("strong", { text: onePrice(p) })]);
      }));
    } else {
      const label = prices.length === 1 && !S.features.hidePrices ? L(prices[0].label) : "";
      block = h("p", { class: "fe-pop__price" }, [h("strong", { text: priceText(g.prices) }), label ? h("span", { text: label }) : null]);
    }
    return [block, note && !S.features.hidePrices ? h("p", { class: "fe-pop__note", text: note }) : null];
  }
  function gameParas(g) {
    return L(g.description).split(/\n+/).map(function (p) { return p.trim(); }).filter(Boolean).map(function (p) { return h("p", { text: p }); });
  }
  function gameMeta(g) {
    return h("div", { class: "fe-pop__meta" }, [
      catName(g.category) ? h("span", { class: "fe-pop__cat" }, [icon(g.category), catName(g.category)]) : null,
      badgesOf(g).map(badgeEl)
    ]);
  }
  // Book on WhatsApp (or "isn't available right now") and Share
  function gameActions(g, extra) {
    const name = L(g.name) || g.id;
    return h("div", { class: "fe-pop__actions" }, [
      isUnavailable(g) ? h("p", { class: "fe-pop__off", role: "status", text: t("game.unavailable") })
        : h("a", { class: "fe-btn fe-btn--solid", href: waLink(t("wa.game", { game: name })), target: "_blank", rel: "noopener" },
            [icon("whatsapp"), t("game.book")]),
      extra || null,
      h("button", { class: "fe-btn fe-btn--ghost", type: "button", "data-action": "share", "data-id": g.id }, [icon("share"), t("game.share")])
    ]);
  }
  function buildGamePopup(g) {
    const name = L(g.name) || g.id;
    const items = galleryItems(g.media);
    return h("div", { class: "fe-pop" }, [
      items.length ? buildGallery(items, name)
        : h("div", { class: "fe-gallery fe-gallery--empty" }, artPanel(g.category, t("game.noMedia"))),
      h("div", { class: "fe-pop__body" }, [
        gameMeta(g),
        h("h2", { class: "fe-pop__title fe-neon", id: "fe-pop-title", text: name }),
        L(g.short) ? h("p", { class: "fe-pop__short", text: L(g.short) }) : null,
        gamePrices(g),
        h("div", { class: "fe-pop__desc" }, gameParas(g)),
        gameActions(g)
      ])
    ]);
  }
  // opts: {push: add a step to the browser history, index: the photo to show first}
  function openGame(id, opts) {
    const o = opts || {};
    const g = gameById(id);
    if (!g) return false;
    if (activeModal && activeModal.kind === "game" && activeGameId === id) return true;
    const content = buildGamePopup(g);
    activeGameId = id;
    const m = openModal(content, {
      kind: "game", labelledBy: "fe-pop-title", className: "fe-modal--game",
      history: o.push !== false, url: routeUrl("g/" + id),
      onClose: function () {
        const gal = $(".fe-gallery", content);
        if (gal && gal._io) gal._io.disconnect();
        activeGameId = null;
        doc.title = baseTitle;
      }
    });
    m.gameId = id;
    doc.title = gameTitle(id);
    const gal = o.index > 0 ? $(".fe-gallery", content) : null;
    if (gal) galleryGo(gal, o.index, true);
    return true;
  }
  // Show one picture (e.g. the party poster) full screen
  function openPicture(media, label) {
    const g = buildGallery([media], label);
    // Opens straight in full screen, with keyboard focus on its close button
    return openModal(h("div", { class: "fe-pop fe-pop--picture" }, g), {
      kind: "picture", label: label, className: "fe-modal--picture is-lightbox", focus: $(".fe-gallery__exit", g)
    });
  }

  // Share a game: the phone's share sheet if there is one, otherwise copy the link.
  // If copying fails too (e.g. inside the Instagram app), show the link and a WhatsApp share button.
  function shareGame(id, btn) {
    const g = gameById(id);
    if (!g) return;
    const url = DATA.origin.replace(/\/+$/, "") + "/g/" + g.id;
    const failed = function () { showShareBox(btn, url, L(g.name)); };
    if (navigator.share) {
      navigator.share({ title: L(g.name), text: L(g.short), url: url }).catch(function (e) {
        if (!e || e.name !== "AbortError") copyText(url, failed);
      });
    } else copyText(url, failed);
  }
  function copyText(text, onFail) {
    const done = function () { toast(t("toast.copied")); };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done, function () { legacyCopy(text, onFail); });
    } else legacyCopy(text, onFail);
  }
  function legacyCopy(text, onFail) {
    const back = doc.activeElement;
    const ta = h("textarea", { class: "fe-copy", "aria-hidden": "true" });
    ta.value = text;
    (activeModal ? activeModal.el : doc.body).appendChild(ta);
    const iOS = /iP(hone|od|ad)/.test(navigator.platform || "") || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    if (iOS) {
      // iPhones and iPads only copy from an editable field with a real text selection
      ta.contentEditable = "true";
      ta.readOnly = false;
      const range = doc.createRange();
      range.selectNodeContents(ta);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      ta.setSelectionRange(0, text.length);
    } else {
      ta.readOnly = true;
      ta.select();
    }
    let ok = false;
    try { ok = doc.execCommand("copy"); } catch (e) { ok = false; }
    ta.parentNode.removeChild(ta);
    if (back && back.focus) back.focus();
    toast(ok ? t("toast.copied") : t("toast.copyFailed"));
    if (!ok && onFail) onFail();
  }
  // The link, ready to copy by hand, and a button that shares it on WhatsApp
  function showShareBox(btn, url, name) {
    const actions = btn && btn.closest ? btn.closest(".fe-pop__actions") : null;
    if (!actions) return;
    let box = $(".fe-share", actions.parentNode);
    if (!box) {
      const input = h("input", { class: "fe-input fe-share__url", id: "fe-share-url", type: "text", readonly: true, value: url, dir: "ltr" });
      input.addEventListener("focus", function () { input.select(); });
      box = h("div", { class: "fe-share" }, [
        h("label", { class: "fe-label", for: "fe-share-url", text: t("share.link") }),
        input,
        h("a", { class: "fe-btn fe-btn--ghost", href: "https://wa.me/?text=" + encodeURIComponent((name ? name + " " : "") + url), target: "_blank", rel: "noopener" },
          [icon("whatsapp"), t("share.whatsapp")])
      ]);
      actions.parentNode.insertBefore(box, actions);
    }
    const inp = $("input", box);
    try { inp.focus({ preventScroll: true }); inp.select(); } catch (e) { /* ignore */ }
    box.scrollIntoView({ block: "nearest", behavior: reducedMotion() ? "auto" : "smooth" });
  }

  /* ---------------------------------------------------------------------------
     10. BIRTHDAY PACKAGES AND PARTY PLANNER (nothing is saved anywhere)
  --------------------------------------------------------------------------- */
  const PKG_ICONS = ["arcade", "vr", "cake", "users"];
  const planner = { pkg: null, kids: null, extras: {}, date: "", time: "" };
  function packageById(id) {
    for (let i = 0; i < DATA.packages.length; i++) if (DATA.packages[i].id === id) return DATA.packages[i];
    return null;
  }
  function pkgPrice(p) { return !S.features.hidePrices && p && isNum(p.price) ? p.price : null; }
  function packageCard(p, i) {
    const pic = firstPicture(p.media);
    const price = pkgPrice(p);
    const badges = badgesOf(p).filter(function (b) { return b === "new" || b === "popular"; });
    const picked = planner.pkg === p.id;
    return h("article", { class: "fe-card fe-pkg fe-reveal" + (picked ? " is-picked" : "") + (i % 2 ? " is-alt" : ""), "data-pkg": p.id, style: { "--i": i } }, [
      pic ? h("div", { class: "fe-pkg__media" }, img(pic, { alt: "", sizes: "(min-width: 1100px) 280px, (min-width: 620px) 50vw, 100vw" })) : null,
      h("div", { class: "fe-pkg__top" }, [
        h("span", { class: "fe-pkg__icon" }, icon(PKG_ICONS[i % PKG_ICONS.length])),
        badges.length ? h("div", { class: "fe-pkg__badges" }, badges.map(badgeEl)) : null
      ]),
      h("h3", { class: "fe-pkg__name", id: "fe-pkg-name-" + p.id, text: L(p.name) }),
      L(p.description) ? h("p", { class: "fe-pkg__desc", text: L(p.description) }) : null,
      arr(p.includes).length ? h("p", { class: "fe-pkg__inc", text: t("party.includes") }) : null,
      h("ul", { class: "fe-pkg__list" }, arr(p.includes).map(function (x) { return h("li", null, [icon("check"), L(x)]); })),
      h("p", { class: "fe-pkg__price" }, price === null ? [h("strong", { text: t("price.ask") })]
        : [h("strong", { text: money(price) }), h("span", { text: t("party.perPerson") })]),
      // "Choose this package" is the same on every card: screen readers also hear the package's name
      h("button", { class: "fe-btn fe-btn--ghost fe-pkg__choose", type: "button", "data-package": p.id, "aria-pressed": picked ? "true" : "false",
        "aria-describedby": "fe-pkg-name-" + p.id },
        [picked ? icon("check") : null, t("party.choose")])
    ]);
  }
  function partyExtras() { return arr(S.party.extras).filter(function (x) { return isObj(x) && L(x.name); }); }
  function partyRules() { return arr(S.party.rules).filter(function (x) { return L(x); }); }
  // The poster shows prices, so it is not offered when prices are hidden
  function partyPoster() { return !S.features.hidePrices && isRealMedia(S.party.poster) ? S.party.poster : null; }
  function partiesOn() { return DATA.packages.length > 0 || partyExtras().length > 0 || partyRules().length > 0 || !!partyPoster() || partyMedia().length > 0; }

  // Photos and videos of past parties (settings.partyGallery). The main photo (the first photo) shows big
  // at first; tapping a small one shows it big instead; tapping the big one shows them all full screen.
  function partyMedia() { return galleryItems(S.partyGallery.media); }
  let partyShown = -1;
  function partyAlt(items, i) { return L(items[i].alt) || t("party.galleryPhoto", { n: i + 1, total: items.length }); }
  function partyBig(items, i) {
    const m = items[i];
    const sizes = "(min-width: 1100px) 1000px, 100vw";
    const back = img(m, { alt: "", sizes: sizes, className: "fe-pgal__bg" });
    back.setAttribute("aria-hidden", "true");
    return h("button", { class: "fe-pgal__big", type: "button", "data-action": "party-photo", "aria-label": t("game.fullscreen") + ": " + partyAlt(items, i) }, [
      back,
      img(m, { alt: "", sizes: sizes, className: "fe-pgal__img" }),
      m.type === "video" ? h("span", { class: "fe-gd__play", "aria-hidden": "true" }, icon("play")) : null,
      items.length > 1 ? h("span", { class: "fe-gd__count", "aria-hidden": "true" }, [icon("camera"), (i + 1) + " / " + items.length]) : null
    ]);
  }
  function partyGallery() {
    const items = partyMedia();
    if (!items.length) return null;
    const main = Math.max(0, items.findIndex(function (m) { return m.type === "image"; }));
    if (partyShown < 0 || partyShown >= items.length) partyShown = main;
    return h("div", { class: "fe-pgal fe-reveal" }, [
      h("h3", { class: "fe-pgal__title" }, [icon("camera"), t("party.galleryTitle")]),
      h("div", { class: "fe-pgal__main" }, partyBig(items, partyShown)),
      items.length > 1 ? h("ul", { class: "fe-pgal__thumbs" }, items.map(function (m, i) {
        return h("li", null, h("button", { class: "fe-pgal__thumb", type: "button", "data-action": "party-pick", "data-i": String(i),
          "aria-pressed": i === partyShown ? "true" : "false", "aria-label": partyAlt(items, i) }, [
          img(m, { alt: "", sizes: "104px" }),
          m.type === "video" ? h("span", { class: "fe-gd__play", "aria-hidden": "true" }, icon("play")) : null
        ]));
      })) : null
    ]);
  }
  function pickPartyPhoto(i) {
    const items = partyMedia();
    const box = $(".fe-pgal__main");
    if (!items[i] || !box) return;
    partyShown = i;
    append(clear(box), partyBig(items, i));
    $$(".fe-pgal__thumb").forEach(function (b, k) { b.setAttribute("aria-pressed", k === i ? "true" : "false"); });
  }
  function openPartyPhotos() {
    const items = partyMedia();
    if (!items.length) return;
    const g = buildGallery(items, t("party.galleryTitle"));
    openModal(h("div", { class: "fe-pop fe-pop--picture" }, g), {
      kind: "picture", label: t("party.galleryTitle"), className: "fe-modal--picture is-lightbox", focus: $(".fe-gallery__exit", g)
    });
    if (partyShown > 0) galleryGo(g, partyShown, true);
  }
  function renderParties() {
    const box = clear($('[data-fe="parties"]'));
    if (!box) return;
    const section = $("#parties");
    if (section) section.hidden = !partiesOn();   // nothing to show: no empty section
    const extras = partyExtras();
    const rules = partyRules();
    const poster = partyPoster();
    append(box, [
      sectionHead("parties", "party.title", "party.subtitle"),
      partyGallery(),
      DATA.packages.length ? h("div", { class: "fe-grid fe-pkgs" }, DATA.packages.map(packageCard)) : null,
      (extras.length || rules.length || poster) ? h("div", { class: "fe-party-info" }, [
        extras.length ? h("div", { class: "fe-info fe-frame fe-reveal" }, [
          h("h3", { class: "fe-info__title" }, [icon("gift"), t("party.extrasTitle")]),
          h("ul", { class: "fe-info__list" }, extras.map(function (x) {
            return h("li", null, [h("span", { text: L(x.name) }),
              S.features.hidePrices || !isNum(x.price) ? null
                : h("strong", { text: "+" + money(x.price) + " " + (x.per === "kid" ? t("extra.perKid") : t("extra.perParty")) })]);
          }))
        ]) : null,
        rules.length ? h("div", { class: "fe-info fe-info--rules fe-frame fe-reveal" }, [
          h("h3", { class: "fe-info__title" }, [icon("shield"), t("party.rulesTitle")]),
          // Rules may say {time} and {hours}: filled in from the planner settings
          h("ol", { class: "fe-info__rules" }, rules.map(function (r) { return h("li", { text: Lp(r) }); }))
        ]) : null,
        poster ? h("div", { class: "fe-party-poster fe-reveal" },
          h("button", { class: "fe-btn fe-btn--ghost", type: "button", "data-action": "poster" }, [icon("expand"), t("party.poster")])) : null
      ]) : null
    ]);
  }

  // Start times that keep the party ending by settings.party.latestEnd
  function partyTimes(dateStr) {
    const end = partyEnd();          // "end by 00:00" means midnight, not the start of the day
    const dur = partyHours() * 60;
    let ranges;
    if (dateStr) ranges = rangesFor(dateStr, addDays(dateStr, 0).dow);
    else {
      // No date yet: use the earliest opening time of the week
      let o = Infinity, c = 0;
      DAY_KEYS.forEach(function (k) { ranges0(S.hours.weekly[k]).forEach(function (r) { o = Math.min(o, r.o); c = Math.max(c, r.c); }); });
      ranges = isFinite(o) ? [{ o: o, c: c }] : [];
    }
    const out = [];
    function collect(lastStart) {
      ranges.forEach(function (r) {
        const stop = Math.min(r.c, end);
        for (let m = Math.ceil(r.o / 30) * 30; m <= Math.min(lastStart, stop - 30); m += 30) if (out.indexOf(m) === -1) out.push(m);
      });
    }
    collect(end - dur);
    if (!out.length) collect(end - 60);   // opens late that day: offer shorter parties
    return out.sort(function (a, b) { return a - b; });
  }
  function hhmm(m) { return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"); }
  function kidsLimits() {
    const k = S.party.kids;
    const min = isNum(k.min) ? Math.max(1, Math.round(k.min)) : 1;
    const max = isNum(k.max) ? Math.max(min, Math.round(k.max)) : 60;
    const def = isNum(k.default) ? clamp(Math.round(k.default), min, max) : clamp(10, min, max);
    return { min: min, max: max, def: def };
  }
  function plannerTotal() {
    const p = packageById(planner.pkg);
    const price = pkgPrice(p);
    if (price === null) return null;
    let total = price * planner.kids;
    arr(S.party.extras).forEach(function (x) {
      if (!planner.extras[x.id] || !isNum(x.price)) return;
      total += x.per === "kid" ? x.price * planner.kids : x.price;
    });
    return Math.round(total * 100) / 100;
  }
  function chosenExtras() {
    return arr(S.party.extras).filter(function (x) { return isObj(x) && planner.extras[x.id]; });
  }
  function plannerMessage() {
    const p = packageById(planner.pkg);
    const total = plannerTotal();
    const ex = chosenExtras().map(function (x) { return L(x.name); });
    return t("wa.party", {
      package: p ? L(p.name) : "",
      kids: String(planner.kids),
      extras: ex.length ? listJoin(ex) : t("planner.none"),
      date: planner.date ? fmtDate(planner.date, { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : "—",
      time: planner.time ? fmtMin(toMin(planner.time)) : "—",
      total: total === null ? t("price.ask") : money(total)
    });
  }
  function renderPlanner() {
    const section = $("#planner");
    const box = clear($('[data-fe="planner"]'));
    if (!box || !section) return;
    section.hidden = !DATA.packages.length;
    if (!DATA.packages.length) return;
    const lim = kidsLimits();
    if (!packageById(planner.pkg)) {
      const pop = DATA.packages.filter(function (p) { return arr(p.badges).indexOf("popular") !== -1; })[0];
      planner.pkg = (pop || DATA.packages[0]).id;
    }
    if (planner.kids === null) planner.kids = lim.def;
    planner.kids = clamp(planner.kids, lim.min, lim.max);
    const today = ammanNow().date;
    const extras = arr(S.party.extras).filter(function (x) { return isObj(x) && x.id && L(x.name); });
    const endText = t("planner.endBy", partyVars());

    const form = h("form", { class: "fe-planner__form fe-frame fe-reveal", novalidate: true, "aria-labelledby": "planner-title" }, [
      h("fieldset", { class: "fe-field fe-field--pkgs" }, [
        h("legend", { class: "fe-label", text: t("planner.package") }),
        h("div", { class: "fe-opts" }, DATA.packages.map(function (p) {
          const price = pkgPrice(p);
          return h("label", { class: "fe-opt" }, [
            h("input", { type: "radio", name: "pkg", value: p.id, checked: planner.pkg === p.id }),
            h("span", { class: "fe-opt__box" }, [
              h("span", { class: "fe-opt__name", text: L(p.name) }),
              h("span", { class: "fe-opt__price", text: price === null ? t("price.ask") : money(price) })
            ])
          ]);
        }))
      ]),
      h("div", { class: "fe-field" }, [
        h("label", { class: "fe-label", for: "fe-kids", text: t("planner.kids") }),
        h("div", { class: "fe-stepper" }, [
          h("button", { class: "fe-stepper__btn", type: "button", "data-kids": "-1", "aria-label": t("planner.kidsMinus"), "aria-controls": "fe-kids" }, icon("minus")),
          // A text field (not type="number") so Arabic digits such as ١٥ can be typed too
          h("input", { id: "fe-kids", class: "fe-input fe-stepper__input", type: "text", inputmode: "numeric", pattern: "[0-9]*", autocomplete: "off",
            maxlength: 3, value: String(planner.kids), name: "kids" }),
          h("button", { class: "fe-stepper__btn", type: "button", "data-kids": "1", "aria-label": t("planner.kidsPlus"), "aria-controls": "fe-kids" }, icon("plus"))
        ])
      ]),
      extras.length ? h("fieldset", { class: "fe-field" }, [
        h("legend", { class: "fe-label", text: t("planner.extras") }),
        h("div", { class: "fe-checks" }, extras.map(function (x) {
          return h("label", { class: "fe-check" }, [
            h("input", { type: "checkbox", name: "extra", value: x.id, checked: !!planner.extras[x.id] }),
            h("span", { class: "fe-check__box", "aria-hidden": "true" }, icon("check")),
            h("span", { class: "fe-check__text" }, [
              h("span", { text: L(x.name) }),
              S.features.hidePrices || !isNum(x.price) ? null
                : h("small", { text: "+" + money(x.price) + " " + (x.per === "kid" ? t("extra.perKid") : t("extra.perParty")) })
            ])
          ]);
        }))
      ]) : null,
      h("div", { class: "fe-field-row" }, [
        h("div", { class: "fe-field" }, [
          h("label", { class: "fe-label", for: "fe-date", text: t("planner.date") }),
          h("input", { id: "fe-date", class: "fe-input", type: "date", name: "date", min: today, max: addDays(today, 365).date, value: planner.date,
            "aria-describedby": "fe-planner-hint" })
        ]),
        h("div", { class: "fe-field" }, [
          h("label", { class: "fe-label", for: "fe-time", text: t("planner.time") }),
          h("select", { id: "fe-time", class: "fe-input fe-select", name: "time" })
        ])
      ]),
      h("p", { class: "fe-hint", id: "fe-planner-hint" }, [icon("clock"), endText]),
      h("p", { class: "fe-error", id: "fe-planner-error", role: "alert" })
    ]);

    const summary = h("aside", { class: "fe-planner__sum fe-frame fe-reveal", "aria-label": t("planner.total") }, [
      h("p", { class: "fe-sum__label", text: t("planner.total") }),
      h("p", { class: "fe-sum__total fe-neon", id: "fe-total", "aria-live": "polite" }),
      h("ul", { class: "fe-sum__lines", id: "fe-sum-lines" }),
      h("p", { class: "fe-sum__note", text: t("planner.note") }),
      h("a", { class: "fe-btn fe-btn--solid fe-btn--wide fe-planner__send", id: "fe-send", href: waLink(""), target: "_blank", rel: "noopener" },
        [icon("whatsapp"), t("planner.send")])
    ]);

    append(box, [
      sectionHead("planner", "planner.title", "planner.subtitle"),
      h("div", { class: "fe-planner__grid" }, [form, summary])
    ]);
    fillTimes();
    updatePlanner();
  }
  function fillTimes() {
    const sel = $("#fe-time");
    if (!sel) return;
    const prob = planner.date ? dateProblem(planner.date) : "";
    const times = prob === "planner.dateRange" ? [] : partyTimes(planner.date);
    clear(sel);
    if (!times.length) {
      // Closed that day, or open but too late / too short for a party (e.g. short Ramadan hours)
      sel.appendChild(h("option", { value: "", text: prob === "planner.closedDay" ? t("hours.closed") : t("planner.noTimesShort") }));
      sel.disabled = true;
      planner.time = "";
      return;
    }
    sel.disabled = false;
    if (times.map(hhmm).indexOf(planner.time) === -1) planner.time = hhmm(times[0]);
    times.forEach(function (m) {
      sel.appendChild(h("option", { value: hhmm(m), text: fmtMin(m), selected: hhmm(m) === planner.time }));
    });
    sel.value = planner.time;
  }
  function updatePlanner() {
    const totalEl = $("#fe-total");
    if (!totalEl) return;
    const total = plannerTotal();
    const p = packageById(planner.pkg);
    totalEl.textContent = total === null ? t("planner.noPrices") : money(total);
    totalEl.classList.toggle("is-ask", total === null);
    const lines = clear($("#fe-sum-lines"));
    if (p && total !== null) {
      // "10 × 12 JOD": kept left to right in English; in Arabic it reads right to left like the rest
      const dir = LANG === "en" ? "ltr" : null;
      lines.appendChild(h("li", null, [h("span", { text: L(p.name) }),
        h("span", { dir: dir, text: planner.kids + " × " + money(pkgPrice(p)) })]));
      chosenExtras().forEach(function (x) {
        if (!isNum(x.price)) return;
        lines.appendChild(h("li", null, [h("span", { text: L(x.name) }),
          h("span", { dir: dir, text: x.per === "kid" ? planner.kids + " × " + money(x.price) : money(x.price) })]));
      });
    }
    const send = $("#fe-send");
    if (send) send.setAttribute("href", waLink(plannerMessage()));
    $$(".fe-pkg").forEach(function (c) {
      const on = c.getAttribute("data-pkg") === planner.pkg;
      c.classList.toggle("is-picked", on);
      const b = $(".fe-pkg__choose", c);
      if (b) {
        b.setAttribute("aria-pressed", on ? "true" : "false");
        const ic = $(".fe-ico", b);
        if (on && !ic) b.insertBefore(icon("check"), b.firstChild);
        if (!on && ic) b.removeChild(ic);
      }
    });
  }
  // What is wrong with the chosen date (a text key), or "" if it is fine
  function dateProblem(d) {
    if (!d) return "planner.pickDate";
    const today = ammanNow().date;
    if (d < today || d > addDays(today, 365).date) return "planner.dateRange";
    if (!rangesFor(d, addDays(d, 0).dow).length) return "planner.closedDay";
    if (!partyTimes(d).length) return "planner.noTimes";
    return "";
  }
  // Show (key) or clear ("") the planner's message. The date field is marked as the field with the problem.
  function plannerError(key) {
    const e = $("#fe-planner-error");
    if (e) e.textContent = key ? t(key, partyVars()) : "";
    const d = $("#fe-date");
    if (!d) return;
    if (key) { d.setAttribute("aria-invalid", "true"); d.setAttribute("aria-describedby", "fe-planner-error fe-planner-hint"); }
    else { d.removeAttribute("aria-invalid"); d.setAttribute("aria-describedby", "fe-planner-hint"); }
  }
  function onPlannerInput(e) {
    const el = e.target;
    if (!el.closest || !el.closest(".fe-planner__form")) return;
    if (el.name === "pkg") planner.pkg = el.value;
    else if (el.name === "extra") planner.extras[el.value] = el.checked;
    else if (el.name === "kids") {
      const lim = kidsLimits();
      const n = parseInt(westernDigits(el.value).replace(/\D/g, ""), 10);
      if (isFinite(n)) planner.kids = clamp(n, lim.min, lim.max);
      if (e.type === "change") el.value = String(planner.kids);
    } else if (el.name === "date") {
      planner.date = /^\d{4}-\d{2}-\d{2}$/.test(el.value) ? el.value : "";
      fillTimes();
      plannerError(planner.date ? dateProblem(planner.date) : "");
    } else if (el.name === "time") planner.time = el.value;
    updatePlanner();
  }
  function choosePackage(id, scroll) {
    if (!packageById(id)) return;
    planner.pkg = id;
    const r = $('.fe-planner__form input[name="pkg"][value="' + id + '"]');
    if (r) r.checked = true;
    updatePlanner();
    if (scroll) {
      scrollToId("planner", false);
      // Keyboard focus goes to the package that is now picked in the planner
      const picked = $('.fe-planner__form input[name="pkg"]:checked');
      if (picked) { try { picked.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    }
  }
  function onSendClick(e) {
    const prob = dateProblem(planner.date);
    if (prob) {
      e.preventDefault();
      plannerError(prob);
      const d = $("#fe-date");
      if (d) { scrollToId("planner", false); d.focus({ preventScroll: true }); }
      return;
    }
    plannerError("");
  }

  /* ---------------------------------------------------------------------------
     11. OPENING HOURS, OPEN NOW BADGE, ADDRESS AND DIRECTIONS
  --------------------------------------------------------------------------- */
  // Opening times of one day as minutes: [{o: 840, c: 1440}]. Close can pass midnight (e.g. 1560 = 2 AM).
  function ranges0(list) {
    return arr(list).map(function (r) { return isObj(r) ? { o: toMin(r.open), c: toMin(r.close) } : null; })
      .filter(function (r) { return r && isFinite(r.o) && isFinite(r.c) && r.c > r.o && r.o < 1440 && r.c <= 2880; })
      .sort(function (a, b) { return a.o - b.o; });
  }
  function specialFor(dateStr) {
    const list = S.hours.special.filter(function (x) {
      return isObj(x) && /^\d{4}-\d{2}-\d{2}$/.test(x.date) && x.date <= dateStr && dateStr <= (/^\d{4}-\d{2}-\d{2}$/.test(x.to || "") ? x.to : x.date);
    });
    return list.length ? list[list.length - 1] : null;
  }
  function rangesFor(dateStr, dow) {
    const sp = specialFor(dateStr);
    if (sp) return sp.closed ? [] : ranges0(sp.ranges);
    return ranges0(S.hours.weekly[DAY_KEYS[dow]]);
  }
  function rangeText(r) { return fmtMin(r.o) + " – " + fmtClose(r.c); }
  // "a, b" in English, "a، b" in Arabic
  function listJoin(list) { return list.join(LANG === "ar" ? "، " : ", "); }
  // Closing time text: "24:00" -> "Midnight", "26:00" -> "2 AM"
  function fmtClose(mins) { return mins % 1440 === 0 ? t("hours.midnight") : fmtMin(mins); }
  function openStatus() {
    const now = ammanNow();
    const ivs = [];
    for (let k = -1; k <= 8; k++) {
      const d = addDays(now.date, k);
      rangesFor(d.date, d.dow).forEach(function (r) { ivs.push({ s: k * 1440 + r.o, e: k * 1440 + r.c }); });
    }
    ivs.sort(function (a, b) { return a.s - b.s; });
    const merged = [];
    ivs.forEach(function (iv) {
      const last = merged[merged.length - 1];
      if (last && iv.s <= last.e) last.e = Math.max(last.e, iv.e); else merged.push({ s: iv.s, e: iv.e });
    });
    const cur = merged.filter(function (iv) { return iv.s <= now.mins && now.mins < iv.e; })[0];
    if (cur) return { open: true, title: t("status.open"), sub: t("status.closesAt", { time: fmtClose(cur.e) }) };
    const next = merged.filter(function (iv) { return iv.s > now.mins; })[0];
    if (!next) return { open: false, title: t("status.closed"), sub: "" };
    const k = Math.floor(next.s / 1440);
    const time = fmtMin(next.s);
    const sub = k === 0 ? t("status.opensAt", { time: time })
      : t("status.opensDay", { day: t("day." + DAY_KEYS[addDays(now.date, k).dow]), time: time });
    return { open: false, title: t("status.closed"), sub: sub };
  }
  // "Open now" badge. Only one of the two badges on the page is read out when it changes.
  function statusBadge(live) {
    return h("p", { class: "fe-status", "aria-live": live ? "polite" : null }, [
      h("span", { class: "fe-status__dot", "aria-hidden": "true" }),
      h("strong", { class: "fe-status__title" }),
      h("span", { class: "fe-status__sub" })
    ]);
  }
  let statusDay = "";
  function updateStatus() {
    const st = openStatus();
    $$(".fe-status").forEach(function (el) {
      el.classList.toggle("is-open", st.open);
      el.classList.toggle("is-closed", !st.open);
      const a = $(".fe-status__title", el), b = $(".fe-status__sub", el);
      if (a.textContent !== st.title) a.textContent = st.title;
      if (b.textContent !== st.sub) b.textContent = st.sub;
    });
    // A new day in Amman: move the "Today" highlight
    const today = ammanNow().date;
    if (statusDay && statusDay !== today) { statusDay = today; safe(renderHours); safe(renderPlanner); updateStatus(); return; }
    statusDay = today;
  }
  function renderHours() {
    const box = clear($('[data-fe="hours"]'));
    if (!box) return;
    const now = ammanNow();
    const todayDow = addDays(now.date, 0).dow;
    const order = [6, 0, 1, 2, 3, 4, 5];   // the week starts on Saturday in Jordan
    const table = h("table", { class: "fe-week" }, [
      h("caption", { class: "fe-sr", text: t("hours.weekly") }),
      h("tbody", null, order.map(function (dow) {
        const isToday = dow === todayDow;
        // Today's row shows today's real hours, also when a special date changes them
        const sp = isToday ? specialFor(now.date) : null;
        const rs = sp ? (sp.closed ? [] : ranges0(sp.ranges)) : ranges0(S.hours.weekly[DAY_KEYS[dow]]);
        return h("tr", { class: isToday ? "is-today" : null, "aria-current": isToday ? "date" : null }, [
          h("th", { scope: "row" }, [t("day." + DAY_KEYS[dow]), isToday ? h("span", { class: "fe-week__today", text: t("hours.today") }) : null]),
          h("td", { class: rs.length ? null : "is-closed" }, [
            rs.length ? listJoin(rs.map(rangeText)) : t("hours.closed"),
            sp ? h("small", { class: "fe-week__note", text: L(sp.label) || t("hours.special") }) : null
          ])
        ]);
      }))
    ]);
    const specials = S.hours.special.filter(function (x) {
      return isObj(x) && /^\d{4}-\d{2}-\d{2}$/.test(x.date) && ((/^\d{4}-\d{2}-\d{2}$/.test(x.to || "") ? x.to : x.date) >= now.date);
    }).sort(function (a, b) { return a.date.localeCompare(b.date); }).slice(0, 8);
    const opts = { weekday: "short", day: "numeric", month: "short" };
    const specialBox = specials.length ? h("div", { class: "fe-special" }, [
      h("h3", { class: "fe-special__title" }, [icon("calendar"), t("hours.special")]),
      h("ul", { class: "fe-special__list" }, specials.map(function (x) {
        const rs = ranges0(x.ranges);
        const when = fmtDate(x.date, opts) + (x.to && x.to !== x.date && /^\d{4}-\d{2}-\d{2}$/.test(x.to) ? " – " + fmtDate(x.to, opts) : "");
        return h("li", null, [
          h("span", { class: "fe-special__when" }, [h("strong", { text: when }), L(x.label) ? h("span", { text: L(x.label) }) : null]),
          h("span", { class: "fe-special__hours" + (x.closed || !rs.length ? " is-closed" : ""),
            text: x.closed || !rs.length ? t("hours.closed") : listJoin(rs.map(rangeText)) })
        ]);
      }))
    ]) : null;
    const maps = safeUrl(S.contact.mapsUrl);
    const visit = h("div", { class: "fe-visit fe-frame fe-reveal" }, [
      h("h3", { class: "fe-visit__title", text: t("visit.title") }),
      h("p", { class: "fe-visit__line" }, [icon("pin"), h("span", { text: L(S.contact.address) })]),
      h("p", { class: "fe-visit__line" }, [icon("parking"), h("span", { text: t("visit.parking") })]),
      maps ? h("a", { class: "fe-btn fe-btn--primary", href: maps, target: "_blank", rel: "noopener" }, [icon("pin"), t("visit.directions")]) : null
    ]);
    append(box, [
      sectionHead("hours", "hours.title", null),
      h("div", { class: "fe-hours__grid" }, [
        h("div", { class: "fe-hours__card fe-frame fe-reveal" }, [statusBadge(true), h("h3", { class: "fe-hours__sub", text: t("hours.weekly") }), table, specialBox]),
        visit
      ])
    ]);
  }

  /* ---------------------------------------------------------------------------
     12. REVIEWS AND THE "WRITE A REVIEW" FORM
  --------------------------------------------------------------------------- */
  const REVIEWS_STEP = 6;
  let reviewsShown = REVIEWS_STEP;
  function starsEl(n, cls) {
    const v = clamp(isNum(n) ? n : 0, 0, 5);
    const row = function (c) { return h("span", { class: c }, [1, 2, 3, 4, 5].map(function () { return icon("star"); })); };
    return h("span", { class: "fe-stars" + (cls ? " " + cls : ""), role: "img", "aria-label": t("a11y.stars", { n: numFmt.format(Math.round(v * 10) / 10) }),
      style: { "--v": (v / 5 * 100).toFixed(1) + "%" } }, [row("fe-stars__base"), row("fe-stars__fill")]);
  }
  function reviewList() {
    return DATA.reviews.filter(function (r) { return isObj(r) && isNum(r.stars) && r.stars >= 1 && r.stars <= 5 && str(r.text).trim(); });
  }
  function reviewFormOn() {
    return !!(DATA.reviewForm && DATA.reviewForm.enabled && DATA.reviewForm.siteKey && S.features.reviewForm !== false);
  }
  function reviewCard(r, i) {
    const g = r.gameId ? gameById(r.gameId) : null;
    const src = ["google", "site", "instagram"].indexOf(r.source) !== -1 ? r.source : "site";
    const name = Array.from(str(r.name).trim()).slice(0, 40).join("");   // whole letters, also emoji
    const photo = isRealMedia(r.photo) ? r.photo : null;
    return h("article", { class: "fe-review fe-reveal", style: { "--i": i % REVIEWS_STEP } }, [
      h("div", { class: "fe-review__top" }, [
        starsEl(r.stars),
        h("span", { class: "fe-review__src fe-review__src--" + src }, [icon(src === "instagram" ? "instagram" : src === "google" ? "pin" : "star"), t("reviews.source." + src)])
      ]),
      h("blockquote", { class: "fe-review__text", lang: r.lang === "ar" ? "ar" : "en", dir: "auto" },
        str(r.text).split(/\n+/).filter(Boolean).map(function (p) { return h("p", { text: p }); })),
      photo ? h("button", { class: "fe-review__photo", type: "button", "data-review-photo": photo, "aria-label": t("reviews.photo", { name: name || t("reviews.guest") }) },
        img({ type: "image", src: photo, thumb: null, poster: null, w: null, h: null, alt: null }, { alt: "" })) : null,
      h("footer", { class: "fe-review__foot" }, [
        h("span", { class: "fe-review__avatar", "aria-hidden": "true", text: Array.from(name || "★")[0].toUpperCase() }),
        h("span", { class: "fe-review__who" }, [
          h("strong", { class: "fe-review__name", text: name || t("reviews.guest") }),
          h("span", { class: "fe-review__meta" }, [
            /^\d{4}-\d{2}-\d{2}$/.test(str(r.date)) ? h("time", { datetime: r.date, text: fmtDate(r.date, { month: "short", year: "numeric" }) }) : null,
            g ? h("span", { class: "fe-review__game", text: L(g.name) }) : null
          ])
        ])
      ])
    ]);
  }
  function renderReviews() {
    const section = $("#reviews");
    const box = clear($('[data-fe="reviews"]'));
    if (!box || !section) return;
    const on = S.features.showReviews !== false;
    section.hidden = !on;
    if (!on) return;
    const list = reviewList();
    const google = safeUrl(S.contact.googleReviewsUrl);
    const writeBtn = reviewFormOn() ? h("button", { class: "fe-btn fe-btn--solid", type: "button", "data-action": "write-review" }, [icon("star"), t("reviews.write")]) : null;
    const googleBtn = google ? h("a", { class: "fe-btn fe-btn--ghost", href: google, target: "_blank", rel: "noopener" }, [icon("pin"), t("reviews.google")]) : null;
    let summary = null;
    if (list.length) {
      const avg = list.reduce(function (s, r) { return s + r.stars; }, 0) / list.length;
      const avgText = numFmt.format(Math.round(avg * 10) / 10);
      summary = h("div", { class: "fe-rsum fe-frame fe-reveal" }, [
        h("p", { class: "fe-rsum__avg fe-neon", "aria-hidden": "true", text: avgText }),
        h("div", { class: "fe-rsum__info" }, [starsEl(avg, "fe-stars--lg"), h("p", { class: "fe-rsum__text", text: t("reviews.average", { avg: avgText, count: list.length }) })]),
        h("div", { class: "fe-rsum__actions" }, [writeBtn, googleBtn])
      ]);
    }
    // Written reviews and review screenshots are shown together, as one set of reviews
    const shots = reviewShots();
    const entries = mixReviews(list, shots);
    let cards;
    if (entries.length) cards = h("div", { class: "fe-reviews__grid", id: "fe-reviews-grid" }, entries.slice(0, reviewsShown).map(function (x, i) {
      return x.shot ? shotCard(x.shot, x.n, i) : reviewCard(x.review, i);
    }));
    else cards = h("div", { class: "fe-empty fe-frame fe-reveal" }, [
      h("span", { class: "fe-empty__icon" }, icon("star")),
      h("p", { text: t("reviews.empty") }),
      h("div", { class: "fe-empty__actions" }, [writeBtn, googleBtn])
    ]);
    append(box, [
      sectionHead("reviews", "reviews.title", "reviews.subtitle"),
      summary,
      // Only screenshots (no written reviews yet): the buttons go above them
      !list.length && shots.length && (writeBtn || googleBtn) ? h("div", { class: "fe-rsum__actions fe-reveal" }, [writeBtn, googleBtn]) : null,
      cards,
      entries.length > reviewsShown ? h("div", { class: "fe-more" },
        h("button", { class: "fe-btn fe-btn--ghost", type: "button", "data-action": "more-reviews" }, t("reviews.more"))) : null
    ]);
  }

  // Screenshots of reviews (from Google, Instagram, WhatsApp…). Each one is a review card of its own;
  // pressing it shows it full screen.
  function reviewShots() {
    return arr(S.reviewShots.images).filter(function (m) { return isObj(m) && m.type === "image" && isRealMedia(m.src); });
  }
  function shotAlt(m, i) { return L(m.alt).trim() || t("reviews.shotAlt", { n: i + 1 }); }
  // Spread the screenshots evenly between the written reviews (the first one after the 2nd review)
  function mixReviews(list, shots) {
    const out = list.map(function (r) { return { review: r }; });
    const gap = shots.length ? Math.max(2, Math.round(list.length / (shots.length + 1))) : 0;
    shots.forEach(function (m, k) {
      out.splice(Math.min(out.length, (k + 1) * gap + k), 0, { shot: m, n: k });
    });
    return out;
  }
  function shotCard(m, n, i) {
    const alt = shotAlt(m, n);
    // Column width: the whole screen on phones, half from 700 px, a third from 1100 px (max ~400 px)
    return h("article", { class: "fe-review fe-review--shot fe-reveal", style: { "--i": i % REVIEWS_STEP } },
      h("button", { class: "fe-review__shot", type: "button", "data-action": "review-shot", "data-i": n, "aria-label": t("game.fullscreen") + ": " + alt }, [
        img(m, { alt: alt, sizes: "(min-width: 1100px) 400px, (min-width: 700px) 50vw, 100vw" }),
        h("span", { class: "fe-review__zoom", "aria-hidden": "true" }, icon("expand"))
      ]));
  }
  function openShot(btn) {
    const i = +btn.getAttribute("data-i");
    const m = reviewShots()[i];
    if (!m) return;
    // Safari doesn't focus a clicked button: do it, so focus comes back here when the picture closes
    try { btn.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    openPicture(m, shotAlt(m, i));
  }
  function moreReviews() {
    const before = reviewsShown;
    reviewsShown += REVIEWS_STEP;
    const y = window.pageYOffset;
    renderReviews();
    observeReveals(true);
    window.scrollTo(0, y);
    // Move keyboard focus to the first new review
    const cards = $$(".fe-review");
    const first = cards[before];
    if (first) { first.setAttribute("tabindex", "-1"); first.focus({ preventScroll: true }); }
  }

  // No phone numbers or emails in reviews (Arabic digits are checked too)
  function westernDigits(s) {
    return str(s).replace(/[\u0660-\u0669]/g, function (d) { return String(d.charCodeAt(0) - 0x660); })
      .replace(/[\u06F0-\u06F9]/g, function (d) { return String(d.charCodeAt(0) - 0x6F0); });
  }
  function hasContact(s) {
    const x = westernDigits(str(s).normalize("NFKC"));
    if (/[^\s@]+\s*(@|\(at\))\s*[^\s@]+\.[a-z]{2,}/i.test(x)) return true;
    const runs = x.match(/\+?\d[\d\s().\-]{5,}\d/g) || [];
    return runs.some(function (r) { return r.replace(/\D/g, "").length >= 7; });
  }

  // Make the photo smaller (max 1600 px) as a JPEG. Drawing it again removes hidden data such as location.
  function resizePhoto(file) {
    return new Promise(function (resolve, reject) {
      if (!file || !/^image\//.test(file.type || "image/") || file.size > 40 * 1024 * 1024) { reject(new Error("type")); return; }
      const url = URL.createObjectURL(file);
      const pic = new Image();
      pic.decoding = "async";
      pic.addEventListener("load", function () {
        const w0 = pic.naturalWidth, h0 = pic.naturalHeight;
        if (!w0 || !h0) { URL.revokeObjectURL(url); reject(new Error("size")); return; }
        const scale = Math.min(1, 1600 / Math.max(w0, h0));
        const cw = Math.max(1, Math.round(w0 * scale)), ch = Math.max(1, Math.round(h0 * scale));
        const c = doc.createElement("canvas");
        c.width = cw; c.height = ch;
        const ctx = c.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, cw, ch);
        ctx.drawImage(pic, 0, 0, cw, ch);
        URL.revokeObjectURL(url);
        c.toBlob(function (b) { if (b) resolve(b); else reject(new Error("encode")); }, "image/jpeg", 0.82);
      });
      pic.addEventListener("error", function () { URL.revokeObjectURL(url); reject(new Error("decode")); });
      pic.src = url;
    });
  }

  // Cloudflare Turnstile (the "are you a person" check), loaded only when the form opens
  const TURNSTILE_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
  let tsPromise = null;
  function loadTurnstile() {
    if (window.turnstile) return Promise.resolve(window.turnstile);
    if (tsPromise) return tsPromise;
    tsPromise = new Promise(function (resolve, reject) {
      const s = doc.createElement("script");
      s.src = TURNSTILE_SRC;
      s.async = true;
      if (NONCE) s.nonce = NONCE;
      s.addEventListener("load", function () { if (window.turnstile) resolve(window.turnstile); else { tsPromise = null; reject(new Error("turnstile")); } });
      s.addEventListener("error", function () { tsPromise = null; s.remove(); reject(new Error("turnstile")); });
      doc.head.appendChild(s);
    });
    return tsPromise;
  }

  function openReviewForm() {
    if (!reviewFormOn()) return;
    const st = { stars: 0, photo: null, preview: "", token: "", widget: null, busy: false, done: false };
    const status = h("p", { class: "fe-rform__status", id: "fe-r-status", role: "status", "aria-live": "polite" });
    const say = function (text, kind) { status.textContent = text || ""; status.className = "fe-rform__status" + (kind ? " is-" + kind : ""); };

    const stars = h("div", { class: "fe-rate__stars" }, [1, 2, 3, 4, 5].map(function (n) {
      return h("label", { class: "fe-rate__star", "data-n": n }, [
        h("input", { type: "radio", name: "stars", value: String(n), class: "fe-sr-input" }),
        icon("star"),
        h("span", { class: "fe-sr", text: t("a11y.stars", { n: n }) })
      ]);
    }));
    const paint = function (v) { $$(".fe-rate__star", stars).forEach(function (l) { l.classList.toggle("is-on", +l.getAttribute("data-n") <= v); }); };
    stars.addEventListener("pointerover", function (e) { const l = e.target.closest(".fe-rate__star"); if (l) paint(+l.getAttribute("data-n")); });
    stars.addEventListener("pointerleave", function () { paint(st.stars); });
    stars.addEventListener("change", function (e) { st.stars = +e.target.value || 0; paint(st.stars); if (st.stars) markField(starsBox, false); });

    const text = h("textarea", { id: "fe-r-text", class: "fe-input fe-textarea", name: "text", rows: 5, maxlength: 1000, required: true, dir: "auto",
      "aria-describedby": "fe-r-text-hint fe-r-nocontact", "data-describedby": "fe-r-text-hint fe-r-nocontact" });
    const count = h("span", { class: "fe-count", "aria-hidden": "true", text: "0 / 1000" });
    const name = h("input", { id: "fe-r-name", class: "fe-input", name: "name", type: "text", maxlength: 40, autocomplete: "given-name", dir: "auto",
      "aria-describedby": "fe-r-nocontact", "data-describedby": "fe-r-nocontact" });
    const game = h("select", { id: "fe-r-game", class: "fe-input fe-select", name: "gameId" }, [h("option", { value: "", text: t("form.gameNone") })]
      .concat(DATA.games.map(function (g) { return h("option", { value: g.id, text: L(g.name) || g.id }); })));
    const file = h("input", { id: "fe-r-photo", class: "fe-sr-input", type: "file", accept: "image/*", name: "photo" });
    const preview = h("div", { class: "fe-rform__preview", hidden: true });
    const warn = h("p", { class: "fe-rform__warn", id: "fe-r-nocontact" }, [icon("shield"), t("form.noContact")]);
    const tsBox = h("div", { class: "fe-rform__check" }, loader());
    const submit = h("button", { class: "fe-btn fe-btn--solid", type: "submit" }, [icon("check"), h("span", { text: t("form.submit") })]);

    // Mark a field as wrong (or right again). A wrong field also points screen readers to the message.
    function markField(el, bad) {
      const base = el.getAttribute("data-describedby") || "";
      if (bad) el.setAttribute("aria-invalid", "true"); else el.removeAttribute("aria-invalid");
      const ids = (base + (bad ? " fe-r-status" : "")).trim();
      if (ids) el.setAttribute("aria-describedby", ids); else el.removeAttribute("aria-describedby");
    }
    function checkContact() {
      const bad = hasContact(text.value) || hasContact(name.value);
      warn.classList.toggle("is-bad", bad);
      markField(text, hasContact(text.value) || text.getAttribute("data-short") === "1");
      markField(name, hasContact(name.value));
      return bad;
    }
    // Letters are counted as you see them (an emoji counts as one)
    const letters = function (v) { return Array.from(v).length; };
    text.addEventListener("input", function () {
      count.textContent = letters(text.value) + " / 1000";
      if (letters(text.value.trim()) >= 3) text.removeAttribute("data-short");
      checkContact();
    });
    name.addEventListener("input", checkContact);
    function clearPhoto() {
      if (st.preview) URL.revokeObjectURL(st.preview);
      st.photo = null; st.preview = "";
      clear(preview); preview.hidden = true;
      file.value = "";
    }
    file.addEventListener("change", function () {
      const f = file.files && file.files[0];
      if (!f) return;
      say("");
      clear(preview); preview.hidden = false; preview.appendChild(loader());
      resizePhoto(f).then(function (blob) {
        if (st.preview) URL.revokeObjectURL(st.preview);
        st.photo = blob;
        st.preview = URL.createObjectURL(blob);
        clear(preview);
        append(preview, [
          h("img", { src: st.preview, alt: "", class: "fe-rform__thumb" }),
          h("button", { class: "fe-btn fe-btn--ghost fe-btn--sm", type: "button", "data-action": "remove-photo" }, [icon("close"), t("form.removePhoto")])
        ]);
      }, function () { clearPhoto(); say(t("form.photoError"), "error"); });
    });
    preview.addEventListener("click", function (e) {
      if (e.target.closest('[data-action="remove-photo"]')) { clearPhoto(); file.focus(); }
    });

    const starsBox = h("fieldset", { class: "fe-field fe-rate" }, [h("legend", { class: "fe-label", text: t("form.stars") }), stars]);
    const form = h("form", { class: "fe-rform", novalidate: true }, [
      h("h2", { class: "fe-rform__title fe-neon", id: "fe-rform-title", text: t("form.title") }),
      starsBox,
      h("div", { class: "fe-field" }, [
        h("label", { class: "fe-label", for: "fe-r-text", text: t("form.text") }),
        text,
        h("p", { class: "fe-hint fe-hint--split" }, [h("span", { id: "fe-r-text-hint", text: t("form.textHint") }), count])
      ]),
      h("div", { class: "fe-field-row" }, [
        h("div", { class: "fe-field" }, [h("label", { class: "fe-label", for: "fe-r-name", text: t("form.name") }), name]),
        h("div", { class: "fe-field" }, [h("label", { class: "fe-label", for: "fe-r-game", text: t("form.game") }), game])
      ]),
      h("div", { class: "fe-field" }, [
        file,
        h("label", { class: "fe-btn fe-btn--ghost fe-rform__pick", for: "fe-r-photo" }, [icon("camera"), t("form.photo")]),
        h("p", { class: "fe-hint", text: t("form.photoHint") }),
        preview
      ]),
      warn,
      tsBox,
      status,
      h("div", { class: "fe-rform__actions" }, [
        submit,
        h("button", { class: "fe-btn fe-btn--ghost", type: "button", "data-action": "modal-close" }, t("form.cancel"))
      ])
    ]);

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (st.busy || st.done) return;
      if (!st.stars) { say(t("form.starsNeeded"), "error"); markField(starsBox, true); const r = $("input", stars); if (r) r.focus(); return; }
      if (letters(text.value.trim()) < 3) { say(t("form.textNeeded"), "error"); text.setAttribute("data-short", "1"); markField(text, true); text.focus(); return; }
      if (checkContact()) { say(t("form.contactFound"), "error"); (hasContact(text.value) ? text : name).focus(); return; }
      if (IS_FILE) { say(t("form.offline"), "error"); return; }
      if (!st.token) { say(t("form.check"), "error"); return; }
      const fd = new FormData();
      fd.append("stars", String(st.stars));
      fd.append("text", Array.from(text.value.trim()).slice(0, 1000).join(""));
      if (name.value.trim()) fd.append("name", Array.from(name.value.trim()).slice(0, 40).join(""));
      if (game.value) fd.append("gameId", game.value);
      if (st.photo) fd.append("photo", st.photo, "photo.jpg");
      fd.append("cf-turnstile-response", st.token);
      st.busy = true;
      submit.disabled = true;
      $("span", submit).textContent = t("form.sending");
      say(t("form.sending"));
      fetch("/api/reviews", { method: "POST", body: fd, credentials: "same-origin", headers: { Accept: "application/json" } })
        .then(function (res) {
          return res.json().catch(function () { return {}; }).then(function (j) { return { status: res.status, j: j || {} }; });
        })
        .then(function (r) {
          if (r.status >= 200 && r.status < 300 && r.j.ok !== false) {
            st.done = true;
            clear(form);
            append(form, h("div", { class: "fe-rform__done" }, [
              h("span", { class: "fe-rform__doneicon" }, icon("check")),
              h("h2", { class: "fe-rform__title fe-neon", id: "fe-rform-title", text: t("form.thanks") }),
              h("button", { class: "fe-btn fe-btn--primary", type: "button", "data-action": "modal-close" }, t("a11y.close"))
            ]));
            const b = $("button", form);
            if (b) b.focus();
            return;
          }
          // A clear message in the visitor's language for each kind of problem
          let msg = t("form.error");
          if (r.status === 429) msg = t("form.tooMany");
          else if (r.status === 413) msg = t("form.photoTooBig");
          else if (r.status === 415) msg = t("form.photoError");
          else if (r.status === 403) msg = t("form.checkFailed");
          else if (r.status === 503) msg = t("form.closed");
          else if (r.status === 400 && LANG === "en" && typeof r.j.error === "string" && r.j.error) msg = r.j.error.slice(0, 200);
          fail(msg);
        }, function () { fail(t("form.error")); });
    });
    function fail(msg) {
      st.busy = false;
      submit.disabled = false;
      $("span", submit).textContent = t("form.submit");
      say(msg, "error");
      st.token = "";
      if (window.turnstile && st.widget !== null) { try { window.turnstile.reset(st.widget); } catch (e) { /* ignore */ } }
    }

    openModal(form, {
      kind: "review", labelledBy: "fe-rform-title", className: "fe-modal--form",
      onClose: function () {
        if (st.preview) URL.revokeObjectURL(st.preview);
        if (window.turnstile && st.widget !== null) { try { window.turnstile.remove(st.widget); } catch (e) { /* ignore */ } }
      }
    });
    loadTurnstile().then(function (ts) {
      clear(tsBox);
      try {
        st.widget = ts.render(tsBox, {
          sitekey: DATA.reviewForm.siteKey, action: "review", theme: "dark", language: LANG,
          // a new check is done: remove only the "please do the check" message, not a server error shown after a failed send
          callback: function (tok) { st.token = tok; if (status.textContent === t("form.check")) say(""); },
          "expired-callback": function () { st.token = ""; },
          "error-callback": function () { st.token = ""; }
        });
      } catch (e) { say(t("form.error"), "error"); }
    }, function () { clear(tsBox); say(t("form.error"), "error"); });
  }

  /* ---------------------------------------------------------------------------
     13. HOW TO BOOK, FAQ, CONTACT AND FOOTER
  --------------------------------------------------------------------------- */
  const STEP_ICONS = { choose: "arcade", message: "whatsapp", confirm: "check", play: "bolt" };
  function renderBook() {
    const box = clear($('[data-fe="book"]'));
    if (!box) return;
    const steps = S.steps.filter(function (s) { return isObj(s) && L(s.title); });
    append(box, [
      sectionHead("book", "book.title", "book.subtitle"),
      steps.length ? h("ol", { class: "fe-steps" }, steps.map(function (s, i) {
        return h("li", { class: "fe-step fe-frame fe-reveal", style: { "--i": i } }, [
          h("span", { class: "fe-step__n", "aria-hidden": "true", text: String(i + 1).padStart(2, "0") }),
          h("span", { class: "fe-step__icon" }, icon(STEP_ICONS[s.id] || "sparkle")),
          h("h3", { class: "fe-step__title", text: L(s.title) }),
          L(s.text) ? h("p", { class: "fe-step__text", text: L(s.text) }) : null
        ]);
      })) : null,
      h("div", { class: "fe-cta-row fe-reveal" }, [
        h("a", { class: "fe-btn fe-btn--solid", href: waLink(t("wa.general")), target: "_blank", rel: "noopener" }, [icon("whatsapp"), t("game.book")]),
        DATA.packages.length ? h("a", { class: "fe-btn fe-btn--ghost", href: sectionHref("planner"), "data-scroll": "planner" }, [icon("cake"), t("planner.title")]) : null
      ])
    ]);
  }
  function faqItems() { return S.faq.filter(function (f) { return isObj(f) && L(f.q) && L(f.a); }); }
  function renderFaq() {
    const section = $("#faq");
    const box = clear($('[data-fe="faq"]'));
    if (!box || !section) return;
    const items = faqItems();
    section.hidden = !items.length;
    append(box, [
      sectionHead("faq", "faq.title", null),
      h("div", { class: "fe-faq__list" }, items.map(function (f, i) {
        return h("details", { class: "fe-faq__item fe-reveal", id: f.id && /^[a-z0-9-]{1,60}$/.test(f.id) ? "faq-" + f.id : null, style: { "--i": i % 6 } }, [
          // Questions and answers may say {time} and {hours}: filled in from the planner settings
          h("summary", { class: "fe-faq__q" }, [h("span", { text: Lp(f.q) }), h("span", { class: "fe-faq__icon", "aria-hidden": "true" }, icon("plus"))]),
          h("div", { class: "fe-faq__a" }, Lp(f.a).split(/\n+/).filter(Boolean).map(function (p) { return h("p", { text: p }); }))
        ]);
      }))
    ]);
  }
  function contactButtons(cls) {
    const tel = telLink(), ig = igLink();
    return h("div", { class: "fe-contact__btns" + (cls ? " " + cls : "") }, [
      h("a", { class: "fe-cbtn fe-cbtn--wa", href: waLink(t("wa.general")), target: "_blank", rel: "noopener" }, [
        h("span", { class: "fe-cbtn__icon" }, icon("whatsapp")), h("span", { class: "fe-cbtn__text" }, [h("strong", { text: t("contact.whatsapp") }), h("small", { dir: "ltr", text: str(S.contact.phoneDisplay) })])
      ]),
      tel ? h("a", { class: "fe-cbtn fe-cbtn--call", href: tel }, [
        h("span", { class: "fe-cbtn__icon" }, icon("phone")), h("span", { class: "fe-cbtn__text" }, [h("strong", { text: t("contact.call") }), h("small", { dir: "ltr", text: str(S.contact.phoneDisplay) })])
      ]) : null,
      ig ? h("a", { class: "fe-cbtn fe-cbtn--ig", href: ig, target: "_blank", rel: "noopener" }, [
        h("span", { class: "fe-cbtn__icon" }, icon("instagram")), h("span", { class: "fe-cbtn__text" }, [h("strong", { text: t("contact.instagram") }), h("small", { dir: "ltr", text: "@" + igName() })])
      ]) : null,
      facebookLink() ? h("a", { class: "fe-cbtn fe-cbtn--fb", href: facebookLink(), target: "_blank", rel: "noopener" }, [
        h("span", { class: "fe-cbtn__icon" }, icon("facebook")), h("span", { class: "fe-cbtn__text" }, [h("strong", { text: t("contact.facebook") }), h("small", { text: L(S.brand.name) || "Fresheye" })])
      ]) : null,
      tiktokLink() ? h("a", { class: "fe-cbtn fe-cbtn--tt", href: tiktokLink(), target: "_blank", rel: "noopener" }, [
        h("span", { class: "fe-cbtn__icon" }, icon("tiktok")), h("span", { class: "fe-cbtn__text" }, [h("strong", { text: t("contact.tiktok") }), h("small", { dir: "ltr", text: "@" + tiktokName() })])
      ]) : null
    ]);
  }
  // WhatsApp, Instagram, Facebook and TikTok at the bottom of every page
  function socialRow() {
    const list = socialLinks();
    if (!list.length) return null;
    return h("div", { class: "fe-social" }, [
      h("p", { class: "fe-social__title", text: t("footer.follow") }),
      h("ul", { class: "fe-social__list" }, list.map(function (x) {
        return h("li", null, h("a", { class: "fe-social__link fe-social__link--" + x.id, href: x.href, target: "_blank", rel: "noopener" }, [
          h("span", { class: "fe-social__icon" }, icon(x.icon)),
          h("span", { class: "fe-social__name", text: t(x.key) })
        ]));
      }))
    ]);
  }
  function renderContact() {
    const box = clear($('[data-fe="contact"]'));
    if (!box) return;
    const maps = safeUrl(S.contact.mapsUrl);
    append(box, [
      sectionHead("contact", "contact.title", null),
      h("div", { class: "fe-contact__grid fe-reveal" }, [
        contactButtons(),
        h("div", { class: "fe-contact__info fe-frame" }, [
          statusBadge(),
          h("p", { class: "fe-visit__line" }, [icon("pin"), h("span", { text: L(S.contact.address) })]),
          maps ? h("a", { class: "fe-link", href: maps, target: "_blank", rel: "noopener" }, [t("visit.directions"), icon("arrow")]) : null
        ])
      ])
    ]);
  }
  function renderFooter() {
    const f = clear($("#footer"));
    if (!f) return;
    const logo = mediaUrl(S.brand.logo);
    const year = ammanNow().y;
    append(f, h("div", { class: "fe-footer__in fe-wrap" }, [
      h("div", { class: "fe-footer__brand" }, [
        logo !== PLACEHOLDER ? h("img", { src: logo, alt: L(S.brand.fullName) || "Fresheye", width: 161, height: 40, loading: "lazy", decoding: "async", class: "fe-footer__logo" }) : null,
        L(S.brand.tagline) ? h("p", { class: "fe-footer__tag", text: L(S.brand.tagline) }) : null,
        socialRow()
      ]),
      h("nav", { class: "fe-footer__nav", "aria-label": t("a11y.footerNav") }, h("ul", null, navItems().map(function (n) {
        return h("li", null, navLink(n, null, n.id === "hours" ? t("footer.hoursLink") : t(n.key)));
      }))),
      h("div", { class: "fe-footer__end" }, [
        langButton("fe-lang--footer"),
        h("p", { class: "fe-footer__rights", text: t("footer.rights", { year: year }) })
      ])
    ]));
  }

  /* ---------------------------------------------------------------------------
     13b. THE "ALL GAMES" PAGE (/games): every game with its photos, full text and prices
  --------------------------------------------------------------------------- */
  // The games in the same order as the scroll hero: first its order from the admin, then the others
  function gamesInOrder() {
    const out = [], used = {};
    arr(S.hero.games).concat(DATA.games.map(function (g) { return g.id; })).forEach(function (id) {
      const g = gameById(id);
      if (g && !used[id]) { used[id] = true; out.push(g); }
    });
    return out;
  }
  let gamesFilter = "all";
  function renderAllGames() {
    const section = $("#all-games");
    const box = clear($('[data-fe="allgames"]'));
    if (!section || !box) return;
    section.hidden = false;
    const games = gamesInOrder();
    const cats = CATS.filter(function (c) { return games.some(function (g) { return g.category === c; }); });
    if (gamesFilter !== "all" && cats.indexOf(gamesFilter) === -1) gamesFilter = "all";
    const chip = function (c) {
      const n = c === "all" ? games.length : games.filter(function (g) { return g.category === c; }).length;
      return h("button", { class: "fe-chip", type: "button", "data-filter": c, "aria-pressed": gamesFilter === c ? "true" : "false" }, [
        c === "all" ? icon("grid") : icon(c),
        h("span", { text: c === "all" ? t("allgames.all") : catName(c) }),
        h("span", { class: "fe-chip__n", text: String(n) })
      ]);
    };
    const fin = S.hero.final || {};
    append(box, [
      h("nav", { class: "fe-crumbs", "aria-label": t("a11y.breadcrumb") }, h("ol", null, [
        h("li", null, h("a", { href: homeHref(), text: t("allgames.home") })),
        h("li", null, h("span", { "aria-current": "page", text: t("allgames.title") }))
      ])),
      h("div", { class: "fe-head" }, [
        h("h1", { class: "fe-title fe-neon", id: "all-games-title", text: t("allgames.title") }),
        h("p", { class: "fe-sub", text: t("allgames.subtitle") })
      ]),
      cats.length > 1 ? h("div", { class: "fe-filters", role: "group", "aria-label": t("allgames.filter") }, ["all"].concat(cats).map(chip)) : null,
      cats.length > 1 ? h("p", { class: "fe-allgames__count", role: "status" }) : null,
      games.length ? h("div", { class: "fe-allgames__list" }, games.map(gameRow))
        : h("p", { class: "fe-allgames__empty" }, [h("a", { class: "fe-link", href: waLink(t("wa.general")), target: "_blank", rel: "noopener", text: t("allgames.empty") })]),
      partiesOn() ? h("aside", { class: "fe-allgames__party fe-frame fe-reveal" }, [
        h("span", { class: "fe-allgames__partyicon" }, icon("cake")),
        h("div", null, [
          h("h2", { class: "fe-allgames__partytitle", text: L(fin.title) || t("nav.parties") }),
          L(fin.text) ? h("p", { text: L(fin.text) }) : null
        ]),
        h("a", { class: "fe-btn fe-btn--solid", href: sectionHref("parties"), "data-scroll": "parties" }, [icon("cake"), L(fin.button) || t("header.book")])
      ]) : null
    ]);
    applyGamesFilter(false);
  }
  // One game: big photo (+ a few small ones) beside its name, full description, prices and buttons
  function gameRow(g) {
    const name = L(g.name) || g.id;
    const items = galleryItems(g.media);
    const titleId = "game-" + g.id + "-title";
    const main = items.length ? h("button", { class: "fe-gd__main", type: "button", "data-game-open": g.id, "data-i": "0",
        "aria-label": t("game.fullscreen") + ": " + name }, [
        img(items[0], { alt: L(items[0].alt) || name, sizes: "(min-width: 900px) 420px, 100vw" }),
        items.length > 1 ? h("span", { class: "fe-gd__count", "aria-hidden": "true" }, [icon("camera"), String(items.length)]) : null,
        items[0].type === "video" ? h("span", { class: "fe-gd__play", "aria-hidden": "true" }, icon("play")) : null
      ])
      : h("div", { class: "fe-gd__main fe-gd__main--empty" }, artPanel(g.category, t("game.noMedia")));
    const thumbs = items.slice(1, 4);
    return h("article", { class: "fe-gd fe-reveal", id: "game-" + g.id, "data-cat": g.category || "", "aria-labelledby": titleId }, [
      h("div", { class: "fe-gd__media" }, [
        main,
        thumbs.length ? h("ul", { class: "fe-gd__thumbs" }, thumbs.map(function (m, k) {
          return h("li", null, h("button", { class: "fe-gd__thumb", type: "button", "data-game-open": g.id, "data-i": String(k + 1),
            "aria-label": (m.type === "video" ? t("game.video") : t("game.photo", { n: k + 2, total: items.length })) + ": " + name }, [
            img(m, { alt: "", sizes: "160px" }),
            m.type === "video" ? h("span", { class: "fe-gd__play", "aria-hidden": "true" }, icon("play")) : null
          ]));
        })) : null
      ]),
      h("div", { class: "fe-gd__body" }, [
        gameMeta(g),
        h("h2", { class: "fe-gd__name fe-neon", id: titleId, text: name }),
        L(g.short) ? h("p", { class: "fe-gd__short", text: L(g.short) }) : null,
        h("div", { class: "fe-gd__price" }, gamePrices(g)),
        gameActions(g, items.length > 1 ? h("button", { class: "fe-btn fe-btn--ghost", type: "button", "data-game-open": g.id, "data-i": "0" },
          [icon("camera"), t("allgames.photos", { n: items.length })]) : null),
        h("div", { class: "fe-gd__desc" }, gameParas(g))
      ])
    ]);
  }
  function setGamesFilter(c) {
    if (c === gamesFilter) return;
    gamesFilter = c;
    applyGamesFilter(true);
  }
  // Show only the games of the chosen type. Every other shown game has its photo on the other side.
  function applyGamesFilter(announce) {
    let n = 0;
    const rows = $$(".fe-gd");
    rows.forEach(function (row) {
      const on = gamesFilter === "all" || row.getAttribute("data-cat") === gamesFilter;
      row.hidden = !on;
      if (on) { row.classList.toggle("is-flip", n % 2 === 1); n++; }
    });
    $$("[data-filter]").forEach(function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-filter") === gamesFilter ? "true" : "false"); });
    const c = $(".fe-allgames__count");
    if (c) c.textContent = announce || gamesFilter !== "all" ? t("allgames.count", { n: n, total: rows.length }) : "";
  }

  /* ---------------------------------------------------------------------------
     14. FLOATING WHATSAPP BUTTON AND TOAST MESSAGES
  --------------------------------------------------------------------------- */
  function renderFab() {
    let fab = $(".fe-fab");
    if (!fab) { fab = h("a", { class: "fe-fab", target: "_blank", rel: "noopener" }); doc.body.appendChild(fab); }
    fab.setAttribute("href", waLink(t("wa.general")));
    fab.setAttribute("aria-label", t("a11y.whatsapp"));
    clear(fab);
    append(fab, [icon("whatsapp"), h("span", { class: "fe-fab__label", text: t("contact.whatsapp") })]);
  }
  let toastTimer = 0;
  // The message box exists (empty) from the start, so screen readers notice when text appears in it
  function toastEl() {
    let el = $(".fe-toast");
    if (!el) { el = h("div", { class: "fe-toast", role: "status", "aria-live": "polite" }); doc.body.appendChild(el); }
    return el;
  }
  function toast(text) {
    const el = toastEl();
    el.textContent = str(text);
    el.classList.remove("is-on");
    void el.offsetWidth;
    el.classList.add("is-on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove("is-on"); }, 2600);
  }

  /* ---------------------------------------------------------------------------
     15. ROUTING: /g/<id> opens a game, /party/<id> picks a package, Back closes popups.
         When the page is opened from the files (file://), #g/<id> and #party/<id> are used.
  --------------------------------------------------------------------------- */
  function parseRoute() {
    let m;
    let hash = location.hash || "";
    try { hash = decodeURIComponent(hash); } catch (e) { /* a broken link: use it as it is */ }
    hash = hash.replace(/^#\/?/, "");
    if ((m = /^g\/([a-z0-9]+(?:-[a-z0-9]+)*)$/.exec(hash))) return { type: "game", id: m[1] };
    if ((m = /^party\/([a-z0-9]+(?:-[a-z0-9]+)*)$/.exec(hash))) return { type: "party", id: m[1] };
    if (!IS_FILE) {
      const p = location.pathname;
      if ((m = /^\/g\/([a-z0-9]+(?:-[a-z0-9]+)*)\/?$/.exec(p))) return { type: "game", id: m[1] };
      if ((m = /^\/party\/([a-z0-9]+(?:-[a-z0-9]+)*)\/?$/.exec(p))) return { type: "party", id: m[1] };
    }
    return { type: "home" };
  }
  function routeUrl(path) { return IS_FILE ? location.href.split("#")[0] + "#" + path : "/" + path + location.search; }
  function homeUrl() { return IS_FILE ? location.href.split("#")[0] : "/" + location.search; }
  function applyRoute(first) {
    // Back while a game's photo is full screen: leave full screen, keep the game popup open
    if (activeModal && activeModal.lightboxPushed && !(history.state && history.state.feLightbox)) {
      activeModal.lightboxPushed = false;
      setLightbox(activeModal.el, false);
    }
    const r = parseRoute();
    if (r.type === "game") {
      if (gameById(r.id)) {
        if (!(activeModal && activeModal.kind === "game" && activeGameId === r.id)) openGame(r.id, { push: false });
      } else if (first) {
        try { history.replaceState(null, "", homeUrl()); } catch (e) { /* ignore */ }
      }
      return;
    }
    if (activeModal && !(history.state && history.state.feModal === activeModal.kind)) closeModal(true);
    if (r.type === "party" && first) {
      if (packageById(r.id)) choosePackage(r.id, false);
      // Wait for the hero to size itself, then go to the parties
      requestAnimationFrame(function () { requestAnimationFrame(function () { scrollToId("parties", false); }); });
    }
  }
  window.addEventListener("popstate", function () { applyRoute(false); });

  /* ---------------------------------------------------------------------------
     16. START: build every section, wire up the clicks, start the hero
  --------------------------------------------------------------------------- */
  function safe(fn) { try { fn(); } catch (e) { console.error("Fresheye:", e); } }
  let rendered = false;
  // What is on screen at the very start (header and announcement; the hero builds itself),
  // and everything further down the page
  const RENDER_FIRST = [updateMeta, renderHeader, renderAnnouncement];
  const RENDER_REST = PAGE === "games"
    ? [renderAllGames, renderBook, renderContact, renderFooter, renderFab]
    : [renderTrust, renderParties, renderPlanner, renderHours, renderReviews, renderBook, renderFaq, renderContact, renderFooter, renderFab];
  function renderAll() {
    RENDER_FIRST.concat(RENDER_REST).forEach(safe);
    updateStatus();
    observeReveals(rendered);
    rendered = true;
  }

  // Fade sections in as they scroll into view
  let revealIO = null, revealSeen = false;
  function observeReveals(again) {
    const els = $$(".fe-reveal:not(.is-in)");
    if (!window.IntersectionObserver || reducedMotion()) { els.forEach(function (el) { el.classList.add("is-in"); }); return; }
    if (!revealIO) {
      revealIO = new IntersectionObserver(function (entries) {
        revealSeen = true;
        entries.forEach(function (en) {
          if (en.isIntersecting) { en.target.classList.add("is-in"); revealIO.unobserve(en.target); }
        });
      }, { rootMargin: "0px 0px -8% 0px", threshold: 0.01 });
    }
    const vh = again ? window.innerHeight || 800 : 0;   // read only when needed (it can cost a layout)
    els.forEach(function (el) {
      // After a language switch, what is already on screen appears at once (no second animation)
      if (again && el.getBoundingClientRect().top < vh) { el.classList.add("is-in", "is-seen"); return; }
      revealIO.observe(el);
    });
    // Safety net: the observer always answers at once; if it stays silent, show everything
    if (!revealSeen && els.length) setTimeout(function () {
      if (!revealSeen) $$(".fe-reveal:not(.is-in)").forEach(function (el) { el.classList.add("is-in", "is-seen"); });
    }, 2000);
  }

  let heroApi = null;
  function startHero() {
    if (PAGE !== "home") return;           // the games page has no scroll hero
    if (heroApi && typeof heroApi.destroy === "function") { try { heroApi.destroy(); } catch (e) { console.error(e); } }
    heroApi = null;
    const hero = $("#hero");
    if (typeof initHero === "function") {
      try { heroApi = initHero(FE) || null; } catch (e) { console.error("Fresheye hero:", e); }
    }
    // The page keeps room for the hero before it starts; if it couldn't start, give that room back
    if (hero) hero.classList.toggle("fe-hero--failed", !heroApi);
  }

  // One click handler for the whole page
  doc.addEventListener("click", function (e) {
    const el = e.target.closest ? e.target : e.target.parentElement;
    if (!el || !el.closest) return;
    let x;
    if ((x = el.closest("[data-action]"))) {
      const a = x.getAttribute("data-action");
      const modal = x.closest(".fe-modal");
      if (a === "lang") { setLang(LANG === "en" ? "ar" : "en", x.classList.contains("fe-lang--footer") ? ".fe-lang--footer" : ".fe-header .fe-lang"); return; }
      if (a === "menu") { e.stopPropagation(); setMenu(!menuOpen); return; }
      if (a === "announce-close") { closeAnnouncement(); return; }
      if (a === "modal-close") { e.preventDefault(); requestClose(); return; }
      if (a === "lightbox" && modal && !modal.classList.contains("is-lightbox")) { enterLightbox(modal); return; }
      if (a === "lightbox-exit") { if (activeModal && activeModal.kind === "picture") requestClose(); else if (modal) exitLightbox(modal); return; }
      if (a === "share") { shareGame(x.getAttribute("data-id"), x); return; }
      if (a === "poster") {
        openPicture({ type: "image", src: S.party.poster, thumb: null, poster: null, w: null, h: null, alt: null }, t("party.poster.title"));
        return;
      }
      if (a === "write-review") { openReviewForm(); return; }
      if (a === "more-reviews") { moreReviews(); return; }
      if (a === "review-shot") { openShot(x); return; }
      if (a === "party-pick") { pickPartyPhoto(+x.getAttribute("data-i")); return; }
      if (a === "party-photo") { openPartyPhotos(); return; }
      return;
    }
    if ((x = el.closest("[data-scroll]"))) {
      const id = x.getAttribute("data-scroll");
      setMenu(false);
      if (!onThisPage(id)) return;          // a part of the home page: the link itself goes there
      e.preventDefault();
      scrollToId(id);
      return;
    }
    if ((x = el.closest("[data-game-open]"))) {
      openGame(x.getAttribute("data-game-open"), { push: true, index: +x.getAttribute("data-i") || 0 });
      return;
    }
    if ((x = el.closest("[data-filter]"))) { setGamesFilter(x.getAttribute("data-filter")); return; }
    if ((x = el.closest("[data-game]"))) { openGame(x.getAttribute("data-game"), { push: true }); return; }
    if ((x = el.closest("[data-package]"))) { choosePackage(x.getAttribute("data-package"), true); return; }
    if ((x = el.closest("[data-kids]"))) {
      const lim = kidsLimits();
      planner.kids = clamp(planner.kids + (+x.getAttribute("data-kids")), lim.min, lim.max);
      const inp = $("#fe-kids");
      if (inp) inp.value = String(planner.kids);
      updatePlanner();
      return;
    }
    if ((x = el.closest("[data-step]"))) { const g = x.closest(".fe-gallery"); if (g) galleryStep(g, +x.getAttribute("data-step")); return; }
    if ((x = el.closest("[data-goto]"))) { const g = x.closest(".fe-gallery"); if (g) galleryGo(g, +x.getAttribute("data-goto")); return; }
    if ((x = el.closest("#fe-send"))) { onSendClick(e); return; }
    if ((x = el.closest("[data-review-photo]"))) {
      openPicture({ type: "image", src: x.getAttribute("data-review-photo"), thumb: null, poster: null, w: null, h: null, alt: null }, t("nav.reviews"));
      return;
    }
    if ((x = el.closest(".fe-header__logo"))) {
      if (PAGE === "home" && parseRoute().type === "home") { e.preventDefault(); scrollPageTo(0); }
    }
  });
  doc.addEventListener("input", onPlannerInput);
  doc.addEventListener("change", onPlannerInput);
  doc.addEventListener("pointermove", onTiltMove, { passive: true });
  doc.addEventListener("pointerleave", resetTilt, { passive: true });
  // iPhones only show the "pressed" look of buttons (:active) when the page listens to touches
  doc.addEventListener("touchstart", function () { /* nothing to do */ }, { passive: true });
  doc.addEventListener("scroll", function () { if (tiltCard) resetTilt(); }, { passive: true });

  // The header gets a solid background once the page is scrolled
  // Read the scroll position in the scroll event itself and only write in the next frame: reading it inside
  // the frame (after the hero has moved things) would make the browser redo the layout early.
  let scrolled = null, wantScrolled = false, scrollRaf = 0;
  function onScrollHeader() {
    wantScrolled = window.pageYOffset > 8;
    if (scrollRaf || wantScrolled === scrolled) return;
    scrollRaf = requestAnimationFrame(function () {
      scrollRaf = 0;
      if (wantScrolled !== scrolled) { scrolled = wantScrolled; root.classList.toggle("fe-scrolled", scrolled); }
    });
  }
  window.addEventListener("scroll", onScrollHeader, { passive: true });

  // The floating WhatsApp button waits until the hero has scrolled by (the hero has its own Book buttons)
  function watchHeroForFab() {
    const hero = $("#hero");
    if (!hero || !window.IntersectionObserver) return;
    new IntersectionObserver(function (entries) {
      const en = entries[entries.length - 1];
      root.classList.toggle("fe-fab-off", en.isIntersecting && hero.offsetHeight > 0);
    }, { rootMargin: "0px 0px -45% 0px" }).observe(hero);
  }

  function init() {
    // First the top of the page and the hero, then (a moment later, so the phone can show the
    // first screen sooner) every section further down
    RENDER_FIRST.forEach(safe);
    startHero();
    onScrollHeader();
    setTimeout(function () {
      RENDER_REST.forEach(safe);
      toastEl();
      updateStatus();
      observeReveals(false);
      rendered = true;
      watchHeroForFab();
      applyRoute(true);
      // Opened with a link to a part of the page (e.g. /#parties from the games page, or /games#game-laser-tag):
      // the sections above it were only just built, so go there again
      const want = /^#([a-z][a-z0-9-]{0,60})$/.exec(location.hash || "");
      if (want && parseRoute().type === "home" && doc.getElementById(want[1] === "games" ? "hero" : want[1])) {
        requestAnimationFrame(function () { requestAnimationFrame(function () { scrollToId(want[1], false, true); }); });
      }
      root.classList.add("fe-ready");
      // Keep the "Open now" badge correct: every minute, and when the visitor comes back to the tab
      setInterval(updateStatus, 60 * 1000);
      doc.addEventListener("visibilitychange", function () { if (!doc.hidden) updateStatus(); });
      if (mqReduce && mqReduce.addEventListener) mqReduce.addEventListener("change", function () { observeReveals(true); });
    }, 0);
  }
  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", init);
  else init();
})();
