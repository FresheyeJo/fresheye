// Everything that reads or writes the D1 database.
// The starting content (data/*.js) is bundled into the Worker so it can be copied into D1
// ("Copy my current website content") and used as the default settings.
import "../data/config.js";
import "../data/games.js";
import "../data/packages.js";
import "../data/reviews.js";
import { HttpError } from "./http.js";

// ---------- Bundled starting content ----------
export function bundled() {
  const g = globalThis;
  return {
    defaults: isPlain(g.FRESHEYE_DEFAULTS) ? g.FRESHEYE_DEFAULTS : {},
    games: Array.isArray(g.FRESHEYE_GAMES) ? g.FRESHEYE_GAMES : [],
    packages: Array.isArray(g.FRESHEYE_PACKAGES) ? g.FRESHEYE_PACKAGES : [],
    reviews: Array.isArray(g.FRESHEYE_REVIEWS) ? g.FRESHEYE_REVIEWS : [],
  };
}

export const KINDS = ["games", "packages", "reviews"];
// Table names come only from this fixed list (never from the request).
const TABLES = { games: "games", packages: "packages", reviews: "reviews" };

function table(kind) {
  const t = TABLES[kind];
  if (!t) throw new HttpError(404, "Unknown kind of item.");
  return t;
}

// ---------- Database changes ("migrations") ----------
// APPEND ONLY: never edit or remove an entry, only add new ones at the end.
// Each entry is a list of SQL statements that run together in one batch.
const MIGRATIONS = [
  // 1. First version of the database.
  [
    "CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)",
    "CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL)",
    "CREATE TABLE IF NOT EXISTS games (id TEXT PRIMARY KEY, position INTEGER NOT NULL DEFAULT 0, visible INTEGER NOT NULL DEFAULT 1, data TEXT NOT NULL, updated_at TEXT NOT NULL)",
    "CREATE TABLE IF NOT EXISTS packages (id TEXT PRIMARY KEY, position INTEGER NOT NULL DEFAULT 0, visible INTEGER NOT NULL DEFAULT 1, data TEXT NOT NULL, updated_at TEXT NOT NULL)",
    "CREATE TABLE IF NOT EXISTS reviews (id TEXT PRIMARY KEY, position INTEGER NOT NULL DEFAULT 0, visible INTEGER NOT NULL DEFAULT 1, data TEXT NOT NULL, updated_at TEXT NOT NULL)",
    "CREATE TABLE IF NOT EXISTS submissions (id TEXT PRIMARY KEY, created_at TEXT NOT NULL, flags TEXT NOT NULL DEFAULT '[]', data TEXT NOT NULL)",
    "CREATE TABLE IF NOT EXISTS review_limits (visitor TEXT NOT NULL, day TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (visitor, day))",
  ],
];

let schemaReady = false;

// Makes sure the tables exist. Runs once per Worker instance (cheap after that).
export async function ensureSchema(db) {
  if (schemaReady) return;
  await db.prepare("CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)").run();
  const row = await db.prepare("SELECT value FROM meta WHERE key = 'schema_version'").first();
  const version = row ? parseInt(row.value, 10) || 0 : 0;
  for (let i = version; i < MIGRATIONS.length; i++) {
    const statements = MIGRATIONS[i].map((sql) => db.prepare(sql));
    statements.push(
      db
        .prepare("INSERT INTO meta (key, value) VALUES ('schema_version', ?1) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
        .bind(String(i + 1)),
    );
    await db.batch(statements);
  }
  schemaReady = true;
}

// Returns the database, or throws a friendly 503 when it isn't connected.
export async function requireDb(env) {
  if (!env.DB) throw new HttpError(503, "The database isn't connected yet.");
  await ensureSchema(env.DB);
  return env.DB;
}

export async function isInitialised(db) {
  const row = await db.prepare("SELECT value FROM meta WHERE key = 'initialised'").first();
  return !!row && row.value === "1";
}

// ---------- Settings ----------
function isPlain(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

// Objects merge; lists and single values replace.
export function deepMerge(base, over) {
  if (over === undefined) return base;
  if (!isPlain(base) || !isPlain(over)) return over;
  const out = { ...base };
  for (const key of Object.keys(over)) {
    if (UNSAFE_KEYS.has(key)) continue;
    out[key] = isPlain(base[key]) && isPlain(over[key]) ? deepMerge(base[key], over[key]) : over[key];
  }
  return out;
}

export function mergeSettings(saved) {
  let merged = structuredClone(bundled().defaults);
  for (const key of Object.keys(saved || {})) {
    if (UNSAFE_KEYS.has(key)) continue;
    merged = deepMerge(merged, { [key]: saved[key] });
  }
  return merged;
}

function parseJson(text, fallback) {
  try {
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

function settingsFromRows(rows) {
  const saved = {};
  for (const r of rows || []) {
    const v = parseJson(r.value, undefined);
    if (v !== undefined && !UNSAFE_KEYS.has(r.key)) saved[r.key] = v;
  }
  return saved;
}

export async function getSaved(db) {
  const { results } = await db.prepare("SELECT key, value FROM settings ORDER BY key").all();
  return settingsFromRows(results);
}

export async function putSetting(db, key, value) {
  await db
    .prepare("INSERT INTO settings (key, value, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at")
    .bind(key, JSON.stringify(value), new Date().toISOString())
    .run();
}

export async function deleteSetting(db, key) {
  await db.prepare("DELETE FROM settings WHERE key = ?1").bind(key).run();
}

// ---------- Items (games, packages, reviews) ----------
function rowToItem(row) {
  const data = parseJson(row.data, {});
  return { ...data, id: row.id, visible: row.visible === 1, position: row.position };
}

function itemsFromRows(rows) {
  return (rows || []).map(rowToItem);
}

// Newest first (by date), then by position.
export function sortReviews(list) {
  return list.slice().sort((a, b) => {
    const da = a.date || "";
    const dbb = b.date || "";
    if (da !== dbb) return da < dbb ? 1 : -1;
    return (a.position || 0) - (b.position || 0);
  });
}

export async function listItems(db, kind) {
  const t = table(kind);
  const { results } = await db.prepare(`SELECT id, position, visible, data FROM ${t} ORDER BY position, id`).all();
  const items = itemsFromRows(results);
  return kind === "reviews" ? sortReviews(items) : items;
}

export async function getItem(db, kind, id) {
  const t = table(kind);
  const row = await db.prepare(`SELECT id, position, visible, data FROM ${t} WHERE id = ?1`).bind(id).first();
  return row ? rowToItem(row) : null;
}

export async function itemExists(db, kind, id) {
  const t = table(kind);
  const row = await db.prepare(`SELECT 1 AS x FROM ${t} WHERE id = ?1`).bind(id).first();
  return !!row;
}

function storedData(item) {
  const copy = { ...item };
  delete copy.position;
  return JSON.stringify(copy);
}

// Adds an item at the end of the list. Throws 409 if the id is taken.
export async function insertItem(db, kind, item) {
  const t = table(kind);
  try {
    await db
      .prepare(`INSERT INTO ${t} (id, position, visible, data, updated_at) SELECT ?1, COALESCE(MAX(position), -1) + 1, ?2, ?3, ?4 FROM ${t}`)
      .bind(item.id, item.visible ? 1 : 0, storedData(item), new Date().toISOString())
      .run();
  } catch (err) {
    if (/UNIQUE|PRIMARY KEY|constraint/i.test(String(err && err.message))) {
      throw new HttpError(409, "Something with that web name already exists. Please choose another one.");
    }
    throw err;
  }
  return getItem(db, kind, item.id);
}

export async function updateItem(db, kind, item) {
  const t = table(kind);
  const res = await db
    .prepare(`UPDATE ${t} SET visible = ?2, data = ?3, updated_at = ?4 WHERE id = ?1`)
    .bind(item.id, item.visible ? 1 : 0, storedData(item), new Date().toISOString())
    .run();
  if (!res.meta || res.meta.changes === 0) throw new HttpError(404, "That item doesn't exist any more. Please reload the page.");
  return getItem(db, kind, item.id);
}

export async function deleteItem(db, kind, id) {
  const t = table(kind);
  const res = await db.prepare(`DELETE FROM ${t} WHERE id = ?1`).bind(id).run();
  return !!res.meta && res.meta.changes > 0;
}

// Saves a new order in ONE batch. ids must be exactly all ids of that kind.
export async function reorderItems(db, kind, ids) {
  const t = table(kind);
  if (!Array.isArray(ids) || ids.some((x) => typeof x !== "string")) {
    throw new HttpError(400, "The new order isn't in the right format.");
  }
  const { results } = await db.prepare(`SELECT id FROM ${t}`).all();
  const existing = new Set((results || []).map((r) => r.id));
  const unique = new Set(ids);
  if (unique.size !== ids.length || unique.size !== existing.size || ids.some((id) => !existing.has(id))) {
    throw new HttpError(409, "The list has changed since you opened it. Please reload the page and try again.");
  }
  if (!ids.length) return;
  await db.batch(ids.map((id, i) => db.prepare(`UPDATE ${t} SET position = ?1 WHERE id = ?2`).bind(i, id)));
}

// ---------- Everything at once (one round trip) ----------
export async function loadAll(db) {
  const [meta, settings, games, packages, reviews] = await db.batch([
    db.prepare("SELECT key, value FROM meta"),
    db.prepare("SELECT key, value FROM settings ORDER BY key"),
    db.prepare("SELECT id, position, visible, data FROM games ORDER BY position, id"),
    db.prepare("SELECT id, position, visible, data FROM packages ORDER BY position, id"),
    db.prepare("SELECT id, position, visible, data FROM reviews ORDER BY position, id"),
  ]);
  const metaMap = {};
  for (const r of meta.results || []) metaMap[r.key] = r.value;
  return {
    initialised: metaMap.initialised === "1",
    saved: settingsFromRows(settings.results),
    games: itemsFromRows(games.results),
    packages: itemsFromRows(packages.results),
    reviews: sortReviews(itemsFromRows(reviews.results)),
  };
}

// ---------- Review submissions ----------
export async function listSubmissions(db) {
  const { results } = await db.prepare("SELECT id, created_at, flags, data FROM submissions ORDER BY created_at DESC").all();
  return (results || []).map((r) => ({
    id: r.id,
    createdAt: r.created_at,
    flags: parseJson(r.flags, []),
    data: parseJson(r.data, {}),
  }));
}

export async function getSubmission(db, id) {
  const r = await db.prepare("SELECT id, created_at, flags, data FROM submissions WHERE id = ?1").bind(id).first();
  if (!r) return null;
  return { id: r.id, createdAt: r.created_at, flags: parseJson(r.flags, []), data: parseJson(r.data, {}) };
}

// ---------- First-time copy of data/*.js into D1 ----------
// items: { games, packages, reviews } already checked by validate.js.
export async function importContent(db, items, { clearSettings }) {
  const now = new Date().toISOString();
  const statements = [];
  for (const kind of KINDS) {
    const t = table(kind);
    statements.push(db.prepare(`DELETE FROM ${t}`));
    items[kind].forEach((item, i) => {
      statements.push(
        db
          .prepare(`INSERT INTO ${t} (id, position, visible, data, updated_at) VALUES (?1, ?2, ?3, ?4, ?5)`)
          .bind(item.id, i, item.visible ? 1 : 0, storedData(item), now),
      );
    });
  }
  if (clearSettings) statements.push(db.prepare("DELETE FROM settings"));
  statements.push(
    db.prepare("INSERT INTO meta (key, value) VALUES ('initialised', '1') ON CONFLICT(key) DO UPDATE SET value = excluded.value"),
  );
  statements.push(
    db
      .prepare("INSERT INTO meta (key, value) VALUES ('imported_at', ?1) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
      .bind(now),
  );
  await db.batch(statements);
}
