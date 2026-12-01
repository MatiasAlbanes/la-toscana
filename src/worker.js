/* =========================================================
   LA TOSCANA SL — servidor para Cloudflare Workers (plan gratis)
   - La tienda y el panel (carpeta public/) los sirve Cloudflare directamente.
   - Este archivo atiende /api/* (panel y catálogo) y /uploads/* (fotos).
   - Datos: base D1 "DB" (productos, combos, categorías, usuarios, actividad).
            Fotos: KV "IMAGES".
   Variables: ADMIN_USER (wrangler.jsonc) y ADMIN_PASSWORD (secreto).
   ========================================================= */
import "../public/js/data.js";

const BASE = globalThis.LT;
const CONFIG = { minorista: BASE.minorista, mayoristaMix: BASE.mayoristaMix, mayoristaBulto: BASE.mayoristaBulto, envioMinimo: BASE.envioMinimo };
const SESSION_HOURS = 8;
const LOCK_MS = 15 * 60 * 1000;
const MAX_TRIES = 6;
// PBKDF2-SHA256. El plan gratis de Workers limita el CPU por pedido, por eso no es más alto.
// El bloqueo tras 6 intentos y el mínimo de 8 caracteres completan la protección.
const PBKDF2_ITER = 20000;
const IMG_RE = /^[a-f0-9]{16,40}\.(jpg|png|webp)$/;
const IMG_TYPES = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };
const SEC_HEADERS = { "X-Content-Type-Options": "nosniff", "Referrer-Policy": "same-origin" };

/* ---------- Utilidades ---------- */
const enc = new TextEncoder();
const toHex = (u8) => Array.from(u8, (b) => b.toString(16).padStart(2, "0")).join("");
const fromHex = (s) => { const u = new Uint8Array(s.length / 2); for (let i = 0; i < u.length; i++) u[i] = parseInt(s.substr(i * 2, 2), 16); return u; };
const randBytes = (n) => crypto.getRandomValues(new Uint8Array(n));
const randHex = (n) => toHex(randBytes(n));
function b64urlEncode(u8) {
  let s = ""; for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function b64Decode(s) {
  if (typeof Uint8Array.fromBase64 === "function") return Uint8Array.fromBase64(s);
  const bin = atob(s); const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}
const b64urlDecode = (s) => b64Decode(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
function sameBytes(a, b) {
  if (a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}

/* ---------- Respuestas ---------- */
function httpError(status, message) { const e = new Error(message); e.status = status; return e; }
function json(status, obj, headers) {
  return new Response(JSON.stringify(obj), {
    status, headers: Object.assign({ "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }, SEC_HEADERS, headers)
  });
}
async function readBody(req, limit) {
  if (Number(req.headers.get("content-length") || 0) > limit) throw httpError(413, "El archivo es demasiado grande.");
  const t = await req.text();
  if (t.length > limit) throw httpError(413, "El archivo es demasiado grande.");
  if (!t) return {};
  try { return JSON.parse(t); } catch (e) { throw httpError(400, "Datos inválidos."); }
}
function parseCookies(req) {
  const out = {};
  (req.headers.get("cookie") || "").split(";").forEach((p) => {
    const i = p.indexOf("="); if (i > 0) { try { out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); } catch (e) {} }
  });
  return out;
}
const clientIp = (req) => req.headers.get("cf-connecting-ip") || "?";
const isHttps = (req) => new URL(req.url).protocol === "https:";

/* ---------- Base de datos ---------- */
let ready = null;
function init(env) {
  if (!ready) {
    ready = (async () => {
      const seedProducts = BASE.productos.map((p, i) => ({
        id: p.id,
        nombre: p.nombre,
        desc: p.desc || "",
        cat: p.cat,
        icon: p.icon || null,
        bg: p.bg || ["cream", "lime"][i % 2],
        img: p.img || null,
        imagenes: p.imagenes || (p.img ? [p.img] : []),
        unidadesBulto: p.unidadesBulto != null ? p.unidadesBulto : null,
        descuentoMin: p.descuentoMin != null ? Number(p.descuentoMin) : (p.descuento != null ? Number(p.descuento) : 0),
        descuentoMay: p.descuentoMay != null ? Number(p.descuentoMay) : 0,
        descuento: 0,
        may: p.may || null,
        tamanosMin: Array.isArray(p.tamanosMin) ? p.tamanosMin : [],
        tamanosMay: Array.isArray(p.tamanosMay) ? p.tamanosMay : [],
        minMayorista: p.minMayorista != null ? Number(p.minMayorista) : null,
        imgMay: p.imgMay || null,
        precio: p.precio || {},
        activo: p.activo !== false,
        orden: i
      }));
      const seedCats = BASE.categorias || [
        { id: "aceitunas", nombre: "Aceitunas", icon: "🫒" },
        { id: "aceites", nombre: "Aceites", icon: "🫒" },
        { id: "mieles", nombre: "Mieles", icon: "🍯" }
      ];
      const seedCombos = BASE.combos || [];

      await env.DB.batch([
        env.DB.prepare("CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL)"),
        env.DB.prepare("CREATE TABLE IF NOT EXISTS log (id INTEGER PRIMARY KEY AUTOINCREMENT, t TEXT, u TEXT, a TEXT, d TEXT)"),
        env.DB.prepare("CREATE TABLE IF NOT EXISTS attempts (k TEXT PRIMARY KEY, n INTEGER NOT NULL, first INTEGER NOT NULL)"),
        env.DB.prepare("INSERT OR IGNORE INTO kv (k, v) VALUES ('products', ?)").bind(JSON.stringify(seedProducts)),
        env.DB.prepare("INSERT OR IGNORE INTO kv (k, v) VALUES ('categories', ?)").bind(JSON.stringify(seedCats)),
        env.DB.prepare("INSERT OR IGNORE INTO kv (k, v) VALUES ('combos', ?)").bind(JSON.stringify(seedCombos)),
        env.DB.prepare("INSERT OR IGNORE INTO kv (k, v) VALUES ('secret', ?)").bind(JSON.stringify(randHex(48)))
      ]);
      const curProducts = await kvGet(env, "products", []);
      if (!curProducts.some(x => ["aceitunas", "aceites", "mieles"].includes(x.cat))) {
        await kvSet(env, "products", seedProducts);
      }
      const curCombos = await kvGet(env, "combos", []);
      if (!curCombos.length && seedCombos.length) {
        await kvSet(env, "combos", seedCombos);
      }
    })().catch((e) => { ready = null; throw e; });
  }
  return ready;
}

async function kvGet(env, k, fallback) {
  const r = await env.DB.prepare("SELECT v FROM kv WHERE k = ?").bind(k).first();
  if (!r) return fallback;
  try { return JSON.parse(r.v); } catch (e) { return fallback; }
}
async function kvSet(env, k, v) {
  await env.DB.prepare("INSERT INTO kv (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(k, JSON.stringify(v)).run();
}
async function log(env, user, action, detail) {
  try {
    await env.DB.prepare("INSERT INTO log (t, u, a, d) VALUES (?, ?, ?, ?)").bind(new Date().toISOString(), user, action, detail || "").run();
    if (Math.random() < 0.05) await env.DB.prepare("DELETE FROM log WHERE id <= (SELECT MAX(id) FROM log) - 2000").run();
  } catch (e) {}
}

/* ---------- Contraseñas ---------- */
async function pbkdf2(pw, salt, iter) {
  const key = await crypto.subtle.importKey("raw", enc.encode(pw), "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: iter }, key, 256));
}
async function hashPassword(pw) {
  const salt = randBytes(16);
  return `pbkdf2$${PBKDF2_ITER}$${toHex(salt)}$${toHex(await pbkdf2(pw, salt, PBKDF2_ITER))}`;
}
async function checkPassword(pw, stored) {
  try {
    const [alg, it, salt, h] = stored.split("$");
    if (alg !== "pbkdf2" || !pw) return false;
    return sameBytes(fromHex(h), await pbkdf2(pw, fromHex(salt), Number(it)));
  } catch (e) { return false; }
}
const DUMMY_HASH = `pbkdf2$${PBKDF2_ITER}${"0".repeat(32)}${"0".repeat(64)}`;

/* ---------- Usuarios ---------- */
const USER_RE = /^[a-z0-9._-]{3,30}$/;
const newPv = () => randHex(6);
async function loadUsers(env) {
  const users = await kvGet(env, "users", []);
  if (users.length) return users;
  if (!env.ADMIN_PASSWORD) return [];
  const name = String(env.ADMIN_USER || "admin").toLowerCase();
  const owner = [{ usuario: name, hash: await hashPassword(env.ADMIN_PASSWORD), rol: "owner", pv: newPv(), mustChange: true, creado: new Date().toISOString(), ultimoIngreso: null }];
  await kvSet(env, "users", owner);
  return owner;
}
const saveUsers = (env, u) => kvSet(env, "users", u);

/* ---------- Categorías ---------- */
async function loadCategories(env) {
  const c = await kvGet(env, "categories", null);
  if (c && Array.isArray(c) && c.length) return c;
  const def = BASE.categorias || [
    { id: "aceitunas", nombre: "Aceitunas", icon: "🫒" },
    { id: "aceites", nombre: "Aceites", icon: "🫒" },
    { id: "mieles", nombre: "Mieles", icon: "🍯" }
  ];
  await kvSet(env, "categories", def);
  return def;
}
const saveCategories = (env, c) => kvSet(env, "categories", c);

/* ---------- Combos ---------- */
async function loadCombos(env) {
  const c = await kvGet(env, "combos", null);
  if (c && Array.isArray(c)) return c;
  const def = BASE.combos || [];
  await kvSet(env, "combos", def);
  return def;
}
const saveCombos = (env, c) => kvSet(env, "combos", c);

/* ---------- Productos ---------- */
const clampDisc = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.min(99, Math.round(n * 100) / 100) : 0;
};
async function loadProducts(env) {
  const p = await kvGet(env, "products", []);
  return p.map((item) => {
    const hasSep = item.descuentoMin !== undefined || item.descuentoMay !== undefined;
    const descuentoMin = hasSep ? clampDisc(item.descuentoMin) : clampDisc(item.descuento);
    const descuentoMay = hasSep ? clampDisc(item.descuentoMay) : clampDisc(item.descuento);
    return {
      ...item,
      imagenes: Array.isArray(item.imagenes) ? item.imagenes : (item.img ? [item.img] : []),
      unidadesBulto: item.unidadesBulto != null ? item.unidadesBulto : null,
      descuentoMin,
      descuentoMay,
      descuento: hasSep ? 0 : clampDisc(item.descuento),
      tamanosMin: Array.isArray(item.tamanosMin) ? item.tamanosMin : [],
      tamanosMay: Array.isArray(item.tamanosMay) ? item.tamanosMay : [],
      minMayorista: item.minMayorista != null ? Number(item.minMayorista) : null,
      imgMay: item.imgMay || null
    };
  });
}
const saveProducts = (env, p) => kvSet(env, "products", p);

const OIL_OLIVE = ["aceites", "aceitunas"];
const is250 = (s) => /^250\s*(g|gr|gramos)\.?$/i.test(String(s).trim());
const defaultMinorista = (cat) => {
  const base = [...CONFIG.minorista];
  return OIL_OLIVE.includes(cat) ? base.filter((s) => !is250(s)) : base;
};
const minSizesOf = (p) => (Array.isArray(p.tamanosMin) && p.tamanosMin.length ? p.tamanosMin : defaultMinorista(p.cat));
const maySizesOf = (p) => (Array.isArray(p.tamanosMay) && p.tamanosMay.length ? p.tamanosMay : (p.may || CONFIG.mayoristaBulto));
const sizesOf = (p) => [...minSizesOf(p), ...maySizesOf(p)];

const publicProduct = (p) => {
  const hasSep = p.descuentoMin !== undefined || p.descuentoMay !== undefined;
  return {
    id: p.id,
    nombre: p.nombre,
    desc: p.desc,
    cat: p.cat,
    icon: p.icon,
    bg: p.bg,
    img: p.img || (p.imagenes && p.imagenes[0]) || null,
    imagenes: p.imagenes && p.imagenes.length ? p.imagenes : (p.img ? [p.img] : []),
    unidadesBulto: p.unidadesBulto != null ? p.unidadesBulto : null,
    descuentoMin: hasSep ? clampDisc(p.descuentoMin) : clampDisc(p.descuento),
    descuentoMay: hasSep ? clampDisc(p.descuentoMay) : clampDisc(p.descuento),
    may: p.may,
    tamanosMin: minSizesOf(p),
    tamanosMay: maySizesOf(p),
    minMayorista: p.minMayorista != null ? Number(p.minMayorista) : null,
    imgMay: p.imgMay || null,
    precio: p.precio
  };
};
const byOrder = (a, b) => (a.orden ?? 0) - (b.orden ?? 0);

function slug(s) {
  return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "item";
}
function cleanText(v, max) { return String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max); }
function cleanPrices(map, validSizes) {
  const out = {};
  if (!map || typeof map !== "object") return out;
  for (const s of validSizes) {
    const v = map[s];
    if (v === null || v === "" || v === undefined) continue;
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0 || n > 99999999) throw httpError(400, `El precio de “${s}” no es válido.`);
    out[s] = Math.round(n * 100) / 100;
  }
  return out;
}
function cleanSizeList(v) {
  if (!Array.isArray(v)) return [];
  const out = [];
  for (const s of v) {
    const t = cleanText(s, 28);
    if (t && !out.includes(t)) out.push(t);
  }
  return out;
}
async function validImg(env, v) {
  if (v === null || v === "" || v === undefined) return null;
  if (typeof v === "string") {
    if (v.startsWith("assets/")) return v;
    if (v.startsWith("/uploads/") && IMG_RE.test(v.slice(9))) return v;
  }
  throw httpError(400, "La foto no es válida. Volvé a subirla.");
}
async function cleanImgArray(env, arr) {
  if (!Array.isArray(arr)) return [];
  const out = [];
  for (const item of arr) {
    const v = await validImg(env, item);
    if (v && !out.includes(v)) out.push(v);
  }
  return out;
}
async function removeImageIfUnused(env, url, products, combos) {
  if (!url || !url.startsWith("/uploads/") || !IMG_RE.test(url.slice(9))) return;
  const inProds = (products || []).some((p) => p.img === url || p.imgMay === url || (p.imagenes && p.imagenes.includes(url)));
  const inCombos = (combos || []).some((c) => c.img === url || (c.imagenes && c.imagenes.includes(url)));
  if (inProds || inCombos) return;
  try { await env.IMAGES.delete(url.slice(9)); } catch (e) {}
}

/* ---------- Sesiones firmadas ---------- */
let hmacKey = null;
async function getKey(env) {
  if (!hmacKey) {
    const s = await kvGet(env, "secret", null);
    if (!s) throw new Error("Falta el secreto de sesión");
    hmacKey = await crypto.subtle.importKey("raw", fromHex(s), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
  }
  return hmacKey;
}
async function signToken(env, payload) {
  const body = b64urlEncode(enc.encode(JSON.stringify(payload)));
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", await getKey(env), enc.encode(body)));
  return body + "." + b64urlEncode(sig);
}
async function readToken(env, token) {
  if (!token || typeof token !== "string") return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  try {
    if (!(await crypto.subtle.verify("HMAC", await getKey(env), b64urlDecode(sig), enc.encode(body)))) return null;
    const p = JSON.parse(new TextDecoder().decode(b64urlDecode(body)));
    return p.exp > Date.now() ? p : null;
  } catch (e) { return null; }
}
async function currentUser(env, req) {
  const p = await readToken(env, parseCookies(req).lt_session);
  if (!p) return null;
  const u = (await kvGet(env, "users", [])).find((x) => x.usuario === p.u);
  return u && u.pv === p.v ? u : null;
}
async function sessionCookie(env, req, user) {
  const token = await signToken(env, { u: user.usuario, v: user.pv, exp: Date.now() + SESSION_HOURS * 3600 * 1000 });
  return `lt_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_HOURS * 3600}${isHttps(req) ? "; Secure" : ""}`;
}
const clearCookie = (req) => `lt_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${isHttps(req) ? "; Secure" : ""}`;

/* ---------- Límite de intentos de login ---------- */
async function tooMany(env, key) {
  const a = await env.DB.prepare("SELECT n, first FROM attempts WHERE k = ?").bind(key).first();
  if (!a) return false;
  if (Date.now() - a.first > LOCK_MS) return false;
  return a.n >= MAX_TRIES;
}
async function failed(env, key) {
  await env.DB.prepare(
    `INSERT INTO attempts (k, n, first) VALUES (?1, 1, ?2)
     ON CONFLICT(k) DO UPDATE SET
       n = CASE WHEN ?2 - attempts.first > ?3 THEN 1 ELSE attempts.n + 1 END,
       first = CASE WHEN ?2 - attempts.first > ?3 THEN ?2 ELSE attempts.first END`
  ).bind(key, Date.now(), LOCK_MS).run();
}
async function clearAttempts(env, keys) {
  await env.DB.batch([
    ...keys.map((k) => env.DB.prepare("DELETE FROM attempts WHERE k = ?").bind(k)),
    env.DB.prepare("DELETE FROM attempts WHERE first < ?").bind(Date.now() - LOCK_MS)
  ]);
}

/* ---------- Ajuste porcentual de precios ---------- */
function adjustPrice(n, pct, roundTo) {
  let v = n * (1 + pct / 100);
  v = roundTo > 1 ? Math.round(v / roundTo) * roundTo : Math.round(v * 100) / 100;
  return Math.max(0, v);
}

/* ---------- API Handler ---------- */
async function handleApi(req, env, url) {
  const m = req.method, p = url.pathname;

  // Protección CSRF para métodos que modifican
  if (m !== "GET" && m !== "HEAD") {
    if (req.headers.get("x-requested-with") !== "fetch") throw httpError(403, "Solicitud no permitida.");
    const origin = req.headers.get("origin");
    if (origin) { let ok = false; try { ok = new URL(origin).host === url.host; } catch (e) {} if (!ok) throw httpError(403, "Origen no permitido."); }
  }

  /* --- Público: Catálogo completo --- */
  if (m === "GET" && p === "/api/catalog") {
    const prods = (await loadProducts(env)).filter((x) => x.activo).sort(byOrder).map(publicProduct);
    const combos = (await loadCombos(env)).filter((x) => x.activo).sort(byOrder);
    const categorias = await loadCategories(env);
    return json(200, {
      productos: prods,
      combos,
      categorias,
      config: CONFIG
    });
  }

  /* --- Login / Logout --- */
  if (m === "POST" && p === "/api/login") {
    const body = await readBody(req, 4096);
    const name = cleanText(body.usuario, 40).toLowerCase(), pw = String(body.password || "").slice(0, 200);
    const keyIp = "ip:" + clientIp(req), keyUser = "u:" + name;
    if ((await tooMany(env, keyIp)) || (await tooMany(env, keyUser))) throw httpError(429, "Demasiados intentos. Esperá 15 minutos y probá de nuevo.");
    const users = await loadUsers(env);
    if (!users.length) throw httpError(503, "El panel todavía no está configurado (falta ADMIN_PASSWORD).");
    const u = users.find((x) => x.usuario === name);
    const ok = (await checkPassword(pw, u ? u.hash : DUMMY_HASH)) && !!u;
    if (!ok) { await failed(env, keyIp); await failed(env, keyUser); await log(env, name || "?", "login-fallido", clientIp(req)); throw httpError(401, "Usuario o contraseña incorrectos."); }
    await clearAttempts(env, [keyIp, keyUser]);
    u.ultimoIngreso = new Date().toISOString(); await saveUsers(env, users);
    await log(env, u.usuario, "login");
    return json(200, { usuario: u.usuario, rol: u.rol, mustChange: !!u.mustChange }, { "Set-Cookie": await sessionCookie(env, req, u) });
  }
  if (m === "POST" && p === "/api/logout") return json(200, { ok: true }, { "Set-Cookie": clearCookie(req) });

  /* --- Desde acá: requiere sesión de administrador --- */
  const user = await currentUser(env, req);
  if (p === "/api/me" && m === "GET") {
    if (!user) throw httpError(401, "No autorizado");
    return json(200, { usuario: user.usuario, rol: user.rol, mustChange: !!user.mustChange });
  }
  if (!user) throw httpError(401, "Tu sesión venció. Ingresá de nuevo.");

  if (m === "POST" && p === "/api/account/password") {
    const b = await readBody(req, 4096);
    if (!(await checkPassword(String(b.actual || ""), user.hash))) throw httpError(400, "La contraseña actual no es correcta.");
    const nueva = String(b.nueva || "");
    if (nueva.length < 8) throw httpError(400, "La contraseña nueva debe tener al menos 8 caracteres.");
    if (nueva === b.actual) throw httpError(400, "La contraseña nueva tiene que ser distinta a la actual.");
    const users = await kvGet(env, "users", []); const u = users.find((x) => x.usuario === user.usuario);
    u.hash = await hashPassword(nueva); u.mustChange = false; u.pv = newPv(); await saveUsers(env, users);
    await log(env, u.usuario, "cambio-contraseña");
    return json(200, { ok: true }, { "Set-Cookie": await sessionCookie(env, req, u) });
  }
  if (user.mustChange) throw httpError(403, "Primero tenés que cambiar tu contraseña.");

  const owner = () => { if (user.rol !== "owner") throw httpError(403, "Solo la persona dueña puede hacer esto."); };
  let mm;

  /* =========================================================
     ADMIN: CATEGORÍAS
     ========================================================= */
  if (p === "/api/admin/categories" && m === "GET") {
    const cats = await loadCategories(env);
    return json(200, { categorias: cats });
  }
  if (p === "/api/admin/categories" && m === "POST") {
    const b = await readBody(req, 16384);
    const nombre = cleanText(b.nombre, 40);
    if (!nombre) throw httpError(400, "Escribí el nombre de la categoría.");
    const cats = await loadCategories(env);
    let id = slug(b.id || nombre);
    if (cats.some((c) => c.id === id)) id = id + "-" + randHex(2);
    const nueva = { id, nombre, icon: cleanText(b.icon || "🏷️", 10), desc: cleanText(b.desc, 120) };
    cats.push(nueva);
    await saveCategories(env, cats);
    await log(env, user.usuario, "categoria-nueva", nombre);
    return json(201, { categoria: nueva, categorias: cats });
  }
  if ((mm = p.match(/^\/api\/admin\/categories\/([a-z0-9-]+)$/))) {
    const id = mm[1];
    const cats = await loadCategories(env);
    const idx = cats.findIndex((c) => c.id === id);
    if (idx < 0) throw httpError(404, "No encontramos esa categoría.");
    if (m === "PUT") {
      const b = await readBody(req, 16384);
      if (b.nombre) cats[idx].nombre = cleanText(b.nombre, 40);
      if (b.icon !== undefined) cats[idx].icon = cleanText(b.icon, 10);
      if (b.desc !== undefined) cats[idx].desc = cleanText(b.desc, 120);
      await saveCategories(env, cats);
      await log(env, user.usuario, "categoria-editada", cats[idx].nombre);
      return json(200, { categoria: cats[idx], categorias: cats });
    }
    if (m === "DELETE") {
      if (cats.length <= 1) throw httpError(400, "Debe quedar al menos una categoría.");
      const [gone] = cats.splice(idx, 1);
      await saveCategories(env, cats);
      await log(env, user.usuario, "categoria-eliminada", gone.nombre);
      return json(200, { ok: true, categorias: cats });
    }
  }

  /* =========================================================
     ADMIN: COMBOS Y PROMOCIONES
     ========================================================= */
  if (p === "/api/admin/combos" && m === "GET") {
    const list = await loadCombos(env);
    return json(200, { combos: list.sort(byOrder) });
  }
  if (p === "/api/admin/combos" && m === "POST") {
    const b = await readBody(req, 64 * 1024);
    const nombre = cleanText(b.nombre, 60);
    if (!nombre) throw httpError(400, "Escribí el nombre del combo.");
    const list = await loadCombos(env);
    let id = slug(nombre);
    while (list.some((x) => x.id === id)) id = slug(nombre).slice(0, 24) + "-" + randHex(2);
    const incluye = Array.isArray(b.incluye) ? b.incluye.map((i) => cleanText(i, 80)).filter(Boolean) : [];
    const precio = Number(b.precio) || 0;
    const precioAnterior = b.precioAnterior ? Number(b.precioAnterior) : null;
    const descuento = b.descuento != null ? Number(b.descuento) : 0;
    const img = await validImg(env, b.img);
    const imagenes = await cleanImgArray(env, b.imagenes || (img ? [img] : []));
    const combo = {
      id,
      nombre,
      etiqueta: cleanText(b.etiqueta, 30),
      descripcion: cleanText(b.descripcion, 180),
      incluye,
      precio,
      precioAnterior,
      descuento,
      img: img || imagenes[0] || null,
      imagenes,
      activo: b.activo !== false,
      orden: list.reduce((n, x) => Math.max(n, x.orden ?? 0), -1) + 1
    };
    list.push(combo);
    await saveCombos(env, list);
    await log(env, user.usuario, "combo-nuevo", nombre);
    return json(201, { combo, combos: list.sort(byOrder) });
  }
  if (p === "/api/admin/combos/reorder" && m === "POST") {
    const b = await readBody(req, 16384);
    if (!Array.isArray(b.ids)) throw httpError(400, "Lista de IDs requerida.");
    const list = await loadCombos(env);
    b.ids.forEach((id, idx) => {
      const it = list.find((x) => x.id === id);
      if (it) it.orden = idx;
    });
    await saveCombos(env, list);
    return json(200, { ok: true, combos: list.sort(byOrder) });
  }
  if ((mm = p.match(/^\/api\/admin\/combos\/([a-z0-9-]+)$/))) {
    const id = mm[1];
    const list = await loadCombos(env);
    const idx = list.findIndex((x) => x.id === id);
    if (idx < 0) throw httpError(404, "No encontramos ese combo.");
    if (m === "PUT") {
      const b = await readBody(req, 64 * 1024);
      const c = list[idx];
      if (b.nombre) c.nombre = cleanText(b.nombre, 60);
      if (b.etiqueta !== undefined) c.etiqueta = cleanText(b.etiqueta, 30);
      if (b.descripcion !== undefined) c.descripcion = cleanText(b.descripcion, 180);
      if (b.incluye !== undefined) c.incluye = Array.isArray(b.incluye) ? b.incluye.map((i) => cleanText(i, 80)).filter(Boolean) : [];
      if (b.precio !== undefined) c.precio = Number(b.precio) || 0;
      if (b.precioAnterior !== undefined) c.precioAnterior = b.precioAnterior ? Number(b.precioAnterior) : null;
      if (b.descuento !== undefined) c.descuento = Number(b.descuento) || 0;
      if (b.activo !== undefined) c.activo = !!b.activo;
      if (b.img !== undefined) c.img = await validImg(env, b.img);
      if (b.imagenes !== undefined) c.imagenes = await cleanImgArray(env, b.imagenes);
      if (c.imagenes && c.imagenes.length && !c.img) c.img = c.imagenes[0];
      await saveCombos(env, list);
      await log(env, user.usuario, "combo-editado", c.nombre);
      return json(200, { combo: c, combos: list.sort(byOrder) });
    }
    if (m === "DELETE") {
      const [gone] = list.splice(idx, 1);
      await saveCombos(env, list);
      const prods = await loadProducts(env);
      if (gone.img) await removeImageIfUnused(env, gone.img, prods, list);
      if (gone.imagenes) for (const url of gone.imagenes) await removeImageIfUnused(env, url, prods, list);
      await log(env, user.usuario, "combo-eliminado", gone.nombre);
      return json(200, { ok: true, combos: list.sort(byOrder) });
    }
  }

  /* =========================================================
     ADMIN: PRODUCTOS
     ========================================================= */
  if (m === "GET" && p === "/api/admin/products") {
    const list = await loadProducts(env);
    const cats = await loadCategories(env);
    const combos = await loadCombos(env);
    return json(200, { productos: list.sort(byOrder), categorias: cats, combos: combos.sort(byOrder), config: CONFIG });
  }

  if (m === "POST" && p === "/api/admin/products") {
    const b = await readBody(req, 64 * 1024);
    const nombre = cleanText(b.nombre, 60);
    if (!nombre) throw httpError(400, "Escribí el nombre del producto.");
    const cats = await loadCategories(env);
    const catExists = cats.some((c) => c.id === b.cat);
    if (!catExists) throw httpError(400, "Elegí una categoría válida.");
    const list = await loadProducts(env);
    let id = slug(nombre);
    while (list.some((x) => x.id === id)) id = slug(nombre).slice(0, 24) + "-" + randHex(2);
    const may = b.tipo === "mix" ? CONFIG.mayoristaMix : null;
    const img = await validImg(env, b.img);
    const imgMay = await validImg(env, b.imgMay);
    const imagenes = await cleanImgArray(env, b.imagenes || (img ? [img] : []));
    const unidadesBulto = b.unidadesBulto != null && b.unidadesBulto !== "" ? Number(b.unidadesBulto) : null;
    const hasSep = b.descuentoMin !== undefined || b.descuentoMay !== undefined;
    const descuentoMin = hasSep ? clampDisc(b.descuentoMin) : clampDisc(b.descuento);
    const descuentoMay = hasSep ? clampDisc(b.descuentoMay) : clampDisc(b.descuento);
    const minMayorista = b.minMayorista != null && b.minMayorista !== "" ? Math.min(999, Math.max(1, Math.floor(Number(b.minMayorista)) || 1)) : null;
    const tamanosMin = cleanSizeList(b.tamanosMin);
    const tamanosMay = cleanSizeList(b.tamanosMay);

    const prod = {
      id,
      nombre,
      desc: cleanText(b.desc, 180),
      cat: b.cat,
      icon: null,
      bg: ["cream", "lime"][list.length % 2],
      img: img || imagenes[0] || null,
      imagenes,
      imgMay,
      unidadesBulto,
      descuentoMin,
      descuentoMay,
      descuento: 0,
      minMayorista,
      tamanosMin,
      tamanosMay,
      may,
      precio: {},
      activo: b.activo !== false,
      orden: list.reduce((n, x) => Math.max(n, x.orden ?? 0), -1) + 1
    };
    prod.precio = cleanPrices(b.precio, sizesOf(prod));
    list.push(prod);
    await saveProducts(env, list);
    await log(env, user.usuario, "producto-nuevo", nombre);
    return json(201, { producto: prod });
  }

  if ((mm = p.match(/^\/api\/admin\/products\/([a-z0-9-]+)$/))) {
    const id = mm[1];
    const list = await loadProducts(env);
    const idx = list.findIndex((x) => x.id === id);
    if (idx < 0) throw httpError(404, "No encontramos ese producto.");
    const prod = list[idx];

    if (m === "PUT") {
      const b = await readBody(req, 64 * 1024);
      const oldImg = prod.img;
      const oldMay = prod.imgMay;
      const oldImages = prod.imagenes || [];

      if (b.nombre !== undefined) {
        const n = cleanText(b.nombre, 60);
        if (!n) throw httpError(400, "El nombre no puede quedar vacío.");
        prod.nombre = n;
      }
      if (b.desc !== undefined) prod.desc = cleanText(b.desc, 180);
      if (b.cat !== undefined) {
        const cats = await loadCategories(env);
        if (!cats.some((c) => c.id === b.cat)) throw httpError(400, "Categoría inválida.");
        prod.cat = b.cat;
      }
      if (b.activo !== undefined) prod.activo = !!b.activo;
      if (b.tipo !== undefined) prod.may = b.tipo === "mix" ? CONFIG.mayoristaMix : null;
      if (b.unidadesBulto !== undefined) {
        prod.unidadesBulto = b.unidadesBulto != null && b.unidadesBulto !== "" ? Number(b.unidadesBulto) : null;
      }
      if (b.descuentoMin !== undefined || b.descuentoMay !== undefined) {
        if (b.descuentoMin !== undefined) prod.descuentoMin = clampDisc(b.descuentoMin);
        if (b.descuentoMay !== undefined) prod.descuentoMay = clampDisc(b.descuentoMay);
        prod.descuento = 0;
      } else if (b.descuento !== undefined) {
        const d = clampDisc(b.descuento);
        prod.descuentoMin = d;
        prod.descuentoMay = d;
        prod.descuento = 0;
      }
      if (b.img !== undefined) prod.img = await validImg(env, b.img);
      if (b.imgMay !== undefined) prod.imgMay = await validImg(env, b.imgMay);
      if (b.tamanosMin !== undefined) prod.tamanosMin = cleanSizeList(b.tamanosMin);
      if (b.tamanosMay !== undefined) prod.tamanosMay = cleanSizeList(b.tamanosMay);
      if (b.minMayorista !== undefined) {
        prod.minMayorista = b.minMayorista != null && b.minMayorista !== "" ? Math.min(999, Math.max(1, Math.floor(Number(b.minMayorista)) || 1)) : null;
      }
      if (b.imagenes !== undefined) {
        prod.imagenes = await cleanImgArray(env, b.imagenes);
        if (prod.imagenes.length && (!prod.img || !prod.imagenes.includes(prod.img))) {
          prod.img = prod.imagenes[0];
        }
      }
      if (b.precio !== undefined) prod.precio = cleanPrices(b.precio, sizesOf(prod));
      else prod.precio = cleanPrices(prod.precio, sizesOf(prod));

      await saveProducts(env, list);

      // Limpieza de fotos viejas ya no referenciadas
      const combos = await loadCombos(env);
      if (oldImg && oldImg !== prod.img) await removeImageIfUnused(env, oldImg, list, combos);
      if (oldMay && oldMay !== prod.imgMay) await removeImageIfUnused(env, oldMay, list, combos);
      for (const u of oldImages) {
        if (!prod.imagenes.includes(u) && u !== prod.img) {
          await removeImageIfUnused(env, u, list, combos);
        }
      }

      await log(env, user.usuario, "producto-editado", prod.nombre);
      return json(200, { producto: prod });
    }

    if (m === "DELETE") {
      const [gone] = list.splice(idx, 1);
      await saveProducts(env, list);
      const combos = await loadCombos(env);
      if (gone.img) await removeImageIfUnused(env, gone.img, list, combos);
      if (gone.imgMay) await removeImageIfUnused(env, gone.imgMay, list, combos);
      if (gone.imagenes) for (const u of gone.imagenes) await removeImageIfUnused(env, u, list, combos);
      await log(env, user.usuario, "producto-eliminado", gone.nombre);
      return json(200, { ok: true });
    }
  }

  // Guardado masivo de precios
  if (m === "POST" && p === "/api/admin/prices") {
    const b = await readBody(req, 256 * 1024);
    if (!Array.isArray(b.updates)) throw httpError(400, "Datos inválidos.");
    const list = await loadProducts(env);
    let n = 0;
    for (const u of b.updates) {
      const prod = list.find((x) => x.id === u.id);
      if (!prod) continue;
      prod.precio = cleanPrices(u.precio, sizesOf(prod));
      n++;
    }
    await saveProducts(env, list);
    await log(env, user.usuario, "precios-editados", n === 1 ? "1 producto" : n + " productos");
    return json(200, { ok: true, productos: list.sort(byOrder) });
  }

  // Subir / bajar todos los precios un %
  if (m === "POST" && p === "/api/admin/prices/adjust") {
    const b = await readBody(req, 4096);
    const pct = Number(b.percent);
    if (!Number.isFinite(pct) || pct < -90 || pct > 500 || pct === 0) throw httpError(400, "Porcentaje inválido.");
    const roundTo = [0, 1, 10, 50, 100].includes(Number(b.roundTo)) ? Number(b.roundTo) : 0;
    const scope = ["all", "min", "may"].includes(b.scope) ? b.scope : "all";
    const list = await loadProducts(env);
    let changed = 0;
    for (const prod of list) {
      const min = minSizesOf(prod), may = maySizesOf(prod);
      for (const s of Object.keys(prod.precio)) {
        const isMin = min.includes(s), isMay = may.includes(s);
        if ((scope === "min" && !isMin) || (scope === "may" && !isMay)) continue;
        prod.precio[s] = adjustPrice(prod.precio[s], pct, roundTo);
        changed++;
      }
    }
    await saveProducts(env, list);
    await log(env, user.usuario, "precios-ajustados", `${pct > 0 ? "subió" : "bajó"} ${Math.abs(pct)}% (${{ all: "todos los precios", min: "solo minorista", may: "solo mayorista" }[scope]}) · ${changed} precios`);
    return json(200, { ok: true, changed, productos: list.sort(byOrder) });
  }

  // Subir foto (llega ya reducida desde el navegador)
  if (m === "POST" && p === "/api/admin/upload") {
    const b = await readBody(req, 7 * 1024 * 1024);
    const mt = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(b.dataUrl || ""));
    if (!mt) throw httpError(400, "Subí una imagen JPG, PNG o WEBP.");
    let buf;
    try { buf = b64Decode(mt[2]); } catch (e) { throw httpError(400, "El archivo no es una imagen válida."); }
    if (buf.length < 100 || buf.length > 4 * 1024 * 1024) throw httpError(400, "La imagen debe pesar menos de 4 MB.");
    const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    const ascii = (a, z) => String.fromCharCode(...buf.subarray(a, z));
    let ext = null;
    if (buf[0] === 0xff && buf[1] === 0xd8) ext = "jpg";
    else if (PNG.every((v, i) => buf[i] === v)) ext = "png";
    else if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") ext = "webp";
    if (!ext) throw httpError(400, "El archivo no es una imagen válida.");
    const name = randHex(12) + "." + ext;
    await env.IMAGES.put(name, buf);
    return json(201, { url: "/uploads/" + name });
  }

  // Personas con acceso (solo dueña/o)
  if (p === "/api/admin/users" && m === "GET") {
    owner();
    const users = await kvGet(env, "users", []);
    return json(200, { usuarios: users.map((u) => ({ usuario: u.usuario, rol: u.rol, creado: u.creado, ultimoIngreso: u.ultimoIngreso })) });
  }
  if (p === "/api/admin/users" && m === "POST") {
    owner();
    const b = await readBody(req, 4096);
    const name = cleanText(b.usuario, 30).toLowerCase(); const pw = String(b.password || "");
    if (!USER_RE.test(name)) throw httpError(400, "El usuario debe tener entre 3 y 30 letras o números (sin espacios ni tildes).");
    if (pw.length < 8) throw httpError(400, "La contraseña temporal debe tener al menos 8 caracteres.");
    const users = await kvGet(env, "users", []); if (users.some((u) => u.usuario === name)) throw httpError(409, "Ya existe una persona con ese usuario.");
    users.push({ usuario: name, hash: await hashPassword(pw), rol: "editor", pv: newPv(), mustChange: true, creado: new Date().toISOString(), ultimoIngreso: null });
    await saveUsers(env, users); await log(env, user.usuario, "acceso-agregado", name);
    return json(201, { ok: true });
  }
  if ((mm = p.match(/^\/api\/admin\/users\/([a-z0-9._-]+)$/)) && m === "DELETE") {
    owner();
    const users = await kvGet(env, "users", []); const t = users.find((u) => u.usuario === mm[1]);
    if (!t) throw httpError(404, "No encontramos a esa persona.");
    if (t.rol === "owner") throw httpError(400, "No se puede quitar a la persona dueña.");
    await saveUsers(env, users.filter((u) => u.usuario !== t.usuario)); await log(env, user.usuario, "acceso-quitado", t.usuario);
    return json(200, { ok: true });
  }
  if ((mm = p.match(/^\/api\/admin\/users\/([a-z0-9._-]+)\/password$/)) && m === "POST") {
    owner();
    const b = await readBody(req, 4096); const pw = String(b.password || "");
    if (pw.length < 8) throw httpError(400, "La contraseña temporal debe tener al menos 8 caracteres.");
    const users = await kvGet(env, "users", []); const t = users.find((u) => u.usuario === mm[1]);
    if (!t) throw httpError(404, "No encontramos a esa persona.");
    if (t.rol === "owner" && t.usuario !== user.usuario) throw httpError(403, "No permitido.");
    t.hash = await hashPassword(pw); t.mustChange = t.usuario !== user.usuario; t.pv = newPv(); await saveUsers(env, users);
    await log(env, user.usuario, "contraseña-restablecida", t.usuario);
    return json(200, { ok: true });
  }
  if (p === "/api/admin/log" && m === "GET") {
    owner();
    const { results } = await env.DB.prepare("SELECT t, u, a, d FROM log ORDER BY id DESC LIMIT 60").all();
    return json(200, { items: results });
  }

  throw httpError(404, "No encontrado");
}

/* ---------- Fotos subidas ---------- */
async function serveUpload(req, env, ctx, url) {
  const name = url.pathname.slice("/uploads/".length);
  if (!IMG_RE.test(name)) return new Response("No encontrado", { status: 404, headers: SEC_HEADERS });
  const cache = caches.default;
  const cacheKey = new Request(url.toString(), { method: "GET" });
  let res = await cache.match(cacheKey);
  if (!res) {
    const body = await env.IMAGES.get(name, "stream");
    if (!body) return new Response("No encontrado", { status: 404, headers: SEC_HEADERS });
    res = new Response(body, {
      headers: Object.assign({ "Content-Type": IMG_TYPES[name.split(".").pop()], "Cache-Control": "public, max-age=2592000, immutable" }, SEC_HEADERS)
    });
    ctx.waitUntil(cache.put(cacheKey, res.clone()));
  }
  return req.method === "HEAD" ? new Response(null, res) : res;
}

/* ---------- Entrada ---------- */
export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    try {
      // /panel es un alias de /admin/ (el panel se sirve desde public/admin/)
      if (url.pathname === "/panel" || url.pathname.startsWith("/panel/")) {
        const rest = url.pathname.slice("/panel".length);
        const target = new URL(url.toString());
        target.pathname = `/admin${rest || "/"}`;
        const init = { method: req.method, headers: req.headers, redirect: req.redirect };
        if (req.method !== "GET" && req.method !== "HEAD") init.body = req.body;
        return env.ASSETS.fetch(new Request(target.toString(), init));
      }
      if (url.pathname.startsWith("/api/")) { await init(env); return await handleApi(req, env, url); }
      if (url.pathname.startsWith("/uploads/")) {
        if (req.method !== "GET" && req.method !== "HEAD") return new Response("Método no permitido", { status: 405 });
        return await serveUpload(req, env, ctx, url);
      }
      return env.ASSETS.fetch(req);
    } catch (e) {
      if (!e.status) console.error(e);
      return json(e.status || 500, { error: e.status ? e.message : "Ocurrió un error. Probá de nuevo." });
    }
  }
};
