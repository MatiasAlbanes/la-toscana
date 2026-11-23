/* =========================================================
   LA TOSCANA SL — servidor (sin dependencias, solo Node 18+)
   - Sirve la tienda y el panel de administración
   - Guarda productos, precios, fotos y usuarios en la carpeta /data
   Uso:  node server.js      →  http://localhost:3000
   ========================================================= */
"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const vm = require("vm");

const ROOT = __dirname;
const DATA = path.join(ROOT, "data");
const UPLOADS = path.join(DATA, "uploads");
const F_PRODUCTS = path.join(DATA, "products.json");
const F_USERS = path.join(DATA, "users.json");
const F_SECRET = path.join(DATA, "secret.key");
const F_LOG = path.join(DATA, "actividad.log");
const F_CREDS = path.join(DATA, "CREDENCIALES-INICIALES.txt");
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || "0.0.0.0";
const TRUST_PROXY = process.env.TRUST_PROXY === "1";
const SESSION_HOURS = 8;

fs.mkdirSync(UPLOADS, { recursive: true });

/* ---------- Config base (presentaciones) tomada de js/data.js ---------- */
function loadBase() {
  const sandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, "js", "data.js"), "utf8"), sandbox, { timeout: 1000 });
  return sandbox.window.LT;
}
const BASE = loadBase();
const CONFIG = { minorista: BASE.minorista, mayoristaMix: BASE.mayoristaMix, mayoristaBulto: BASE.mayoristaBulto };
const CATS = ["secos", "deshidratados", "mixes"];

/* ---------- Utilidades de archivos ---------- */
function readJSON(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch (e) { return fallback; }
}
function writeJSON(file, obj) {
  const tmp = file + "." + process.pid + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2));
  fs.renameSync(tmp, file);
}
function log(user, action, detail) {
  try { fs.appendFileSync(F_LOG, JSON.stringify({ t: new Date().toISOString(), u: user, a: action, d: detail || "" }) + "\n"); } catch (e) {}
}

/* ---------- Secreto de sesión ---------- */
let SECRET;
if (fs.existsSync(F_SECRET)) SECRET = fs.readFileSync(F_SECRET);
else { SECRET = crypto.randomBytes(48); fs.writeFileSync(F_SECRET, SECRET, { mode: 0o600 }); }

/* ---------- Contraseñas ---------- */
function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString("hex");
  const h = crypto.scryptSync(pw, salt, 64).toString("hex");
  return "scrypt$" + salt + "$" + h;
}
function checkPassword(pw, stored) {
  try {
    const [, salt, h] = stored.split("$");
    const test = crypto.scryptSync(pw, salt, 64);
    const real = Buffer.from(h, "hex");
    return real.length === test.length && crypto.timingSafeEqual(real, test);
  } catch (e) { return false; }
}
const DUMMY_HASH = hashPassword(crypto.randomBytes(8).toString("hex"));
function randomPassword() {
  const al = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let s = ""; for (let i = 0; i < 12; i++) s += al[crypto.randomInt(al.length)];
  return s;
}

/* ---------- Usuarios ---------- */
function loadUsers() { return readJSON(F_USERS, []); }
function saveUsers(u) { writeJSON(F_USERS, u); }
const USER_RE = /^[a-z0-9._-]{3,30}$/;
const newPv = () => crypto.randomBytes(6).toString("hex");

function ensureOwner() {
  if (loadUsers().length) return;
  const name = (process.env.ADMIN_USER || "admin").toLowerCase();
  const given = process.env.ADMIN_PASSWORD;
  const pw = given || randomPassword();
  saveUsers([{ usuario: name, hash: hashPassword(pw), rol: "owner", pv: newPv(), mustChange: !given, creado: new Date().toISOString(), ultimoIngreso: null }]);
  const msg = `\n==============================================\n  PRIMER INGRESO AL PANEL DE ADMINISTRACIÓN\n  Usuario:    ${name}\n  Contraseña: ${pw}\n  (el sistema te va a pedir cambiarla al entrar)\n==============================================\n`;
  console.log(msg);
  if (!given) fs.writeFileSync(F_CREDS, msg.trim() + "\n\nEste archivo se borra solo cuando cambies la contraseña.\n", { mode: 0o600 });
}
ensureOwner();

/* ---------- Productos ---------- */
function seedProducts() {
  if (fs.existsSync(F_PRODUCTS)) return;
  const bgs = ["cream", "lime"];
  const list = BASE.productos.map((p, i) => ({
    id: p.id, nombre: p.nombre, desc: p.desc || "", cat: p.cat, icon: p.icon || null, bg: p.bg || bgs[i % 2],
    img: null, may: p.may || null, precio: {}, activo: true, orden: i
  }));
  writeJSON(F_PRODUCTS, list);
}
seedProducts();
const loadProducts = () => readJSON(F_PRODUCTS, []);
const saveProducts = (p) => writeJSON(F_PRODUCTS, p);
const sizesOf = (p) => [...CONFIG.minorista, ...(p.may || CONFIG.mayoristaBulto)];
const publicProduct = (p) => ({ id: p.id, nombre: p.nombre, desc: p.desc, cat: p.cat, icon: p.icon, bg: p.bg, img: p.img, may: p.may, precio: p.precio });

function slug(s) {
  return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "producto";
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
function validImg(v) {
  if (v === null || v === "" || v === undefined) return null;
  if (typeof v === "string" && /^\/uploads\/[a-f0-9]{16,40}\.(jpg|png|webp)$/.test(v) && fs.existsSync(path.join(UPLOADS, path.basename(v)))) return v;
  throw httpError(400, "La foto no es válida. Volvé a subirla.");
}
function removeImageIfUnused(url, products) {
  if (!url || !/^\/uploads\/[a-f0-9]{16,40}\.(jpg|png|webp)$/.test(url)) return;
  if (products.some(p => p.img === url)) return;
  try { fs.unlinkSync(path.join(UPLOADS, path.basename(url))); } catch (e) {}
}

/* ---------- HTTP helpers ---------- */
function httpError(status, message) { const e = new Error(message); e.status = status; return e; }
function send(res, status, body, headers) {
  res.writeHead(status, Object.assign({ "X-Content-Type-Options": "nosniff", "Referrer-Policy": "same-origin" }, headers));
  res.end(body);
}
function json(res, status, obj, headers) {
  send(res, status, JSON.stringify(obj), Object.assign({ "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }, headers));
}
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on("data", c => { size += c.length; if (size > limit) { reject(httpError(413, "El archivo es demasiado grande.")); req.destroy(); } else chunks.push(c); });
    req.on("end", () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8"))); } catch (e) { reject(httpError(400, "Datos inválidos.")); }
    });
    req.on("error", reject);
  });
}
function parseCookies(req) {
  const out = {};
  (req.headers.cookie || "").split(";").forEach(p => { const i = p.indexOf("="); if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); });
  return out;
}
const clientIp = (req) => (TRUST_PROXY && req.headers["x-forwarded-for"] ? String(req.headers["x-forwarded-for"]).split(",")[0].trim() : req.socket.remoteAddress) || "?";
const isHttps = (req) => req.socket.encrypted || (TRUST_PROXY && req.headers["x-forwarded-proto"] === "https");

/* ---------- Sesiones firmadas ---------- */
const b64 = (b) => Buffer.from(b).toString("base64url");
function signToken(payload) {
  const body = b64(JSON.stringify(payload));
  const sig = crypto.createHmac("sha256", SECRET).update(body).digest("base64url");
  return body + "." + sig;
}
function readToken(token) {
  if (!token || typeof token !== "string") return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const good = crypto.createHmac("sha256", SECRET).update(body).digest("base64url");
  const a = Buffer.from(sig), b = Buffer.from(good);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    return p.exp > Date.now() ? p : null;
  } catch (e) { return null; }
}
function currentUser(req) {
  const p = readToken(parseCookies(req).lt_session);
  if (!p) return null;
  const u = loadUsers().find(x => x.usuario === p.u);
  return u && u.pv === p.v ? u : null;
}
function sessionCookie(req, user) {
  const token = signToken({ u: user.usuario, v: user.pv, exp: Date.now() + SESSION_HOURS * 3600 * 1000 });
  return `lt_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_HOURS * 3600}${isHttps(req) ? "; Secure" : ""}`;
}
const clearCookie = (req) => `lt_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${isHttps(req) ? "; Secure" : ""}`;

/* ---------- Límite de intentos de login ---------- */
const attempts = new Map();
function tooMany(key) {
  const a = attempts.get(key);
  if (!a) return false;
  if (Date.now() - a.first > 15 * 60 * 1000) { attempts.delete(key); return false; }
  return a.n >= 6;
}
function failed(key) {
  const a = attempts.get(key);
  if (!a || Date.now() - a.first > 15 * 60 * 1000) attempts.set(key, { n: 1, first: Date.now() }); else a.n++;
}
setInterval(() => { const now = Date.now(); for (const [k, a] of attempts) if (now - a.first > 15 * 60 * 1000) attempts.delete(k); }, 5 * 60 * 1000).unref();

/* ---------- Ajuste porcentual de precios (misma cuenta que usa el panel) ---------- */
function adjustPrice(n, pct, roundTo) {
  let v = n * (1 + pct / 100);
  v = roundTo > 1 ? Math.round(v / roundTo) * roundTo : Math.round(v * 100) / 100;
  return Math.max(0, v);
}

/* ---------- API ---------- */
async function handleApi(req, res, url) {
  const m = req.method, p = url.pathname;

  // Protección CSRF para métodos que modifican
  if (m !== "GET" && m !== "HEAD") {
    if (req.headers["x-requested-with"] !== "fetch") throw httpError(403, "Solicitud no permitida.");
    const origin = req.headers.origin;
    if (origin) { let ok = false; try { ok = new URL(origin).host === req.headers.host; } catch (e) {} if (!ok) throw httpError(403, "Origen no permitido."); }
  }

  /* --- Público --- */
  if (m === "GET" && p === "/api/catalog") {
    const list = loadProducts().filter(x => x.activo).sort((a, b) => a.orden - b.orden).map(publicProduct);
    return json(res, 200, { productos: list, config: CONFIG });
  }

  if (m === "POST" && p === "/api/login") {
    const body = await readBody(req, 4096);
    const name = cleanText(body.usuario, 40).toLowerCase(), pw = String(body.password || "").slice(0, 200);
    const keyIp = "ip:" + clientIp(req), keyUser = "u:" + name;
    if (tooMany(keyIp) || tooMany(keyUser)) throw httpError(429, "Demasiados intentos. Esperá 15 minutos y probá de nuevo.");
    const user = loadUsers().find(u => u.usuario === name);
    const ok = checkPassword(pw, user ? user.hash : DUMMY_HASH) && !!user;
    if (!ok) { failed(keyIp); failed(keyUser); log(name || "?", "login-fallido", clientIp(req)); throw httpError(401, "Usuario o contraseña incorrectos."); }
    attempts.delete(keyIp); attempts.delete(keyUser);
    const users = loadUsers(); const u = users.find(x => x.usuario === name); u.ultimoIngreso = new Date().toISOString(); saveUsers(users);
    log(u.usuario, "login");
    return json(res, 200, { usuario: u.usuario, rol: u.rol, mustChange: !!u.mustChange }, { "Set-Cookie": sessionCookie(req, u) });
  }
  if (m === "POST" && p === "/api/logout") return json(res, 200, { ok: true }, { "Set-Cookie": clearCookie(req) });

  /* --- Desde acá: requiere sesión --- */
  const user = currentUser(req);
  if (p === "/api/me" && m === "GET") {
    if (!user) throw httpError(401, "No autorizado");
    return json(res, 200, { usuario: user.usuario, rol: user.rol, mustChange: !!user.mustChange });
  }
  if (!user) throw httpError(401, "Tu sesión venció. Ingresá de nuevo.");

  // Cambiar mi contraseña
  if (m === "POST" && p === "/api/account/password") {
    const b = await readBody(req, 4096);
    if (!checkPassword(String(b.actual || ""), user.hash)) throw httpError(400, "La contraseña actual no es correcta.");
    const nueva = String(b.nueva || "");
    if (nueva.length < 8) throw httpError(400, "La contraseña nueva debe tener al menos 8 caracteres.");
    if (nueva === b.actual) throw httpError(400, "La contraseña nueva tiene que ser distinta a la actual.");
    const users = loadUsers(); const u = users.find(x => x.usuario === user.usuario);
    u.hash = hashPassword(nueva); u.mustChange = false; u.pv = newPv(); saveUsers(users);
    try { fs.unlinkSync(F_CREDS); } catch (e) {}
    log(u.usuario, "cambio-contraseña");
    return json(res, 200, { ok: true }, { "Set-Cookie": sessionCookie(req, u) });
  }
  if (user.mustChange) throw httpError(403, "Primero tenés que cambiar tu contraseña.");

  const owner = () => { if (user.rol !== "owner") throw httpError(403, "Solo la persona dueña puede hacer esto."); };

  // Productos
  if (m === "GET" && p === "/api/admin/products") {
    return json(res, 200, { productos: loadProducts().sort((a, b) => a.orden - b.orden), config: CONFIG });
  }
  if (m === "POST" && p === "/api/admin/products") {
    const b = await readBody(req, 64 * 1024);
    const nombre = cleanText(b.nombre, 60);
    if (!nombre) throw httpError(400, "Escribí el nombre del producto.");
    if (!CATS.includes(b.cat)) throw httpError(400, "Elegí una categoría.");
    const list = loadProducts();
    let id = slug(nombre); while (list.some(x => x.id === id)) id = slug(nombre).slice(0, 24) + "-" + crypto.randomBytes(2).toString("hex");
    const may = b.tipo === "mix" ? CONFIG.mayoristaMix : null;
    const prod = {
      id, nombre, desc: cleanText(b.desc, 140), cat: b.cat, icon: null, bg: ["cream", "lime"][list.length % 2],
      img: validImg(b.img), may, precio: {}, activo: b.activo !== false, orden: list.reduce((n, x) => Math.max(n, x.orden), -1) + 1
    };
    prod.precio = cleanPrices(b.precio, sizesOf(prod));
    list.push(prod); saveProducts(list);
    log(user.usuario, "producto-nuevo", nombre);
    return json(res, 201, { producto: prod });
  }
  let mm;
  if ((mm = p.match(/^\/api\/admin\/products\/([a-z0-9-]+)$/))) {
    const id = mm[1]; const list = loadProducts(); const idx = list.findIndex(x => x.id === id);
    if (idx < 0) throw httpError(404, "No encontramos ese producto.");
    if (m === "PUT") {
      const b = await readBody(req, 64 * 1024); const prod = list[idx]; const oldImg = prod.img;
      if (b.nombre !== undefined) { const n = cleanText(b.nombre, 60); if (!n) throw httpError(400, "El nombre no puede quedar vacío."); prod.nombre = n; }
      if (b.desc !== undefined) prod.desc = cleanText(b.desc, 140);
      if (b.cat !== undefined) { if (!CATS.includes(b.cat)) throw httpError(400, "Categoría inválida."); prod.cat = b.cat; }
      if (b.activo !== undefined) prod.activo = !!b.activo;
      if (b.tipo !== undefined) prod.may = b.tipo === "mix" ? CONFIG.mayoristaMix : null;
      if (b.img !== undefined) prod.img = validImg(b.img);
      if (b.precio !== undefined) prod.precio = cleanPrices(b.precio, sizesOf(prod));
      else prod.precio = cleanPrices(prod.precio, sizesOf(prod));
      saveProducts(list);
      if (oldImg !== prod.img) removeImageIfUnused(oldImg, list);
      log(user.usuario, "producto-editado", prod.nombre);
      return json(res, 200, { producto: prod });
    }
    if (m === "DELETE") {
      const [gone] = list.splice(idx, 1); saveProducts(list); removeImageIfUnused(gone.img, list);
      log(user.usuario, "producto-eliminado", gone.nombre);
      return json(res, 200, { ok: true });
    }
  }

  // Guardado masivo de precios
  if (m === "POST" && p === "/api/admin/prices") {
    const b = await readBody(req, 256 * 1024);
    if (!Array.isArray(b.updates)) throw httpError(400, "Datos inválidos.");
    const list = loadProducts(); let n = 0;
    for (const u of b.updates) {
      const prod = list.find(x => x.id === u.id); if (!prod) continue;
      prod.precio = cleanPrices(u.precio, sizesOf(prod)); n++;
    }
    saveProducts(list); log(user.usuario, "precios-editados", n === 1 ? "1 producto" : n + " productos");
    return json(res, 200, { ok: true, productos: list.sort((a, b) => a.orden - b.orden) });
  }
  // Subir / bajar todos los precios un %
  if (m === "POST" && p === "/api/admin/prices/adjust") {
    const b = await readBody(req, 4096);
    const pct = Number(b.percent); if (!Number.isFinite(pct) || pct < -90 || pct > 500 || pct === 0) throw httpError(400, "Porcentaje inválido.");
    const roundTo = [0, 1, 10, 50, 100].includes(Number(b.roundTo)) ? Number(b.roundTo) : 0;
    const scope = ["all", "min", "may"].includes(b.scope) ? b.scope : "all";
    const list = loadProducts(); let changed = 0;
    for (const prod of list) for (const s of Object.keys(prod.precio)) {
      const isMin = CONFIG.minorista.includes(s);
      if ((scope === "min" && !isMin) || (scope === "may" && isMin)) continue;
      prod.precio[s] = adjustPrice(prod.precio[s], pct, roundTo); changed++;
    }
    saveProducts(list); log(user.usuario, "precios-ajustados", `${pct > 0 ? "subió" : "bajó"} ${Math.abs(pct)}% (${{ all: "todos los precios", min: "solo minorista", may: "solo mayorista" }[scope]}) · ${changed} precios`);
    return json(res, 200, { ok: true, changed, productos: list.sort((a, b) => a.orden - b.orden) });
  }

  // Subir foto (llega ya reducida desde el navegador)
  if (m === "POST" && p === "/api/admin/upload") {
    const b = await readBody(req, 7 * 1024 * 1024);
    const mt = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(b.dataUrl || ""));
    if (!mt) throw httpError(400, "Subí una imagen JPG, PNG o WEBP.");
    const buf = Buffer.from(mt[2], "base64");
    if (buf.length < 100 || buf.length > 4 * 1024 * 1024) throw httpError(400, "La imagen debe pesar menos de 4 MB.");
    let ext = null;
    if (buf[0] === 0xff && buf[1] === 0xd8) ext = "jpg";
    else if (buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) ext = "png";
    else if (buf.slice(0, 4).toString() === "RIFF" && buf.slice(8, 12).toString() === "WEBP") ext = "webp";
    if (!ext) throw httpError(400, "El archivo no es una imagen válida.");
    const name = crypto.randomBytes(12).toString("hex") + "." + ext;
    fs.writeFileSync(path.join(UPLOADS, name), buf);
    return json(res, 201, { url: "/uploads/" + name });
  }

  // Personas con acceso (solo dueña/o)
  if (p === "/api/admin/users" && m === "GET") {
    owner();
    return json(res, 200, { usuarios: loadUsers().map(u => ({ usuario: u.usuario, rol: u.rol, creado: u.creado, ultimoIngreso: u.ultimoIngreso })) });
  }
  if (p === "/api/admin/users" && m === "POST") {
    owner();
    const b = await readBody(req, 4096);
    const name = cleanText(b.usuario, 30).toLowerCase(); const pw = String(b.password || "");
    if (!USER_RE.test(name)) throw httpError(400, "El usuario debe tener entre 3 y 30 letras o números (sin espacios ni tildes).");
    if (pw.length < 8) throw httpError(400, "La contraseña temporal debe tener al menos 8 caracteres.");
    const users = loadUsers(); if (users.some(u => u.usuario === name)) throw httpError(409, "Ya existe una persona con ese usuario.");
    users.push({ usuario: name, hash: hashPassword(pw), rol: "editor", pv: newPv(), mustChange: true, creado: new Date().toISOString(), ultimoIngreso: null });
    saveUsers(users); log(user.usuario, "acceso-agregado", name);
    return json(res, 201, { ok: true });
  }
  if ((mm = p.match(/^\/api\/admin\/users\/([a-z0-9._-]+)$/)) && m === "DELETE") {
    owner();
    const users = loadUsers(); const t = users.find(u => u.usuario === mm[1]);
    if (!t) throw httpError(404, "No encontramos a esa persona.");
    if (t.rol === "owner") throw httpError(400, "No se puede quitar a la persona dueña.");
    saveUsers(users.filter(u => u.usuario !== t.usuario)); log(user.usuario, "acceso-quitado", t.usuario);
    return json(res, 200, { ok: true });
  }
  if ((mm = p.match(/^\/api\/admin\/users\/([a-z0-9._-]+)\/password$/)) && m === "POST") {
    owner();
    const b = await readBody(req, 4096); const pw = String(b.password || "");
    if (pw.length < 8) throw httpError(400, "La contraseña temporal debe tener al menos 8 caracteres.");
    const users = loadUsers(); const t = users.find(u => u.usuario === mm[1]);
    if (!t) throw httpError(404, "No encontramos a esa persona.");
    if (t.rol === "owner" && t.usuario !== user.usuario) throw httpError(403, "No permitido.");
    t.hash = hashPassword(pw); t.mustChange = t.usuario !== user.usuario; t.pv = newPv(); saveUsers(users);
    log(user.usuario, "contraseña-restablecida", t.usuario);
    return json(res, 200, { ok: true });
  }
  if (p === "/api/admin/log" && m === "GET") {
    owner();
    let lines = []; try { lines = fs.readFileSync(F_LOG, "utf8").trim().split("\n").slice(-60); } catch (e) {}
    const items = lines.map(l => { try { return JSON.parse(l); } catch (e) { return null; } }).filter(Boolean).reverse();
    return json(res, 200, { items });
  }

  throw httpError(404, "No encontrado");
}

/* ---------- Archivos estáticos ---------- */
const MIME = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".webp": "image/webp", ".mp4": "video/mp4", ".otf": "font/otf", ".woff2": "font/woff2", ".ico": "image/x-icon", ".txt": "text/plain; charset=utf-8"
};
const PUBLIC_FILES = new Set(["index.html"]);
const PUBLIC_DIRS = ["css", "js", "assets", "admin"];

function serveStatic(req, res, url) {
  let rel = decodeURIComponent(url.pathname);
  if (rel.includes("\0")) return send(res, 400, "Bad request");
  if (rel === "/admin") return send(res, 301, "", { Location: "/admin/" });
  if (rel.endsWith("/")) rel += "index.html";
  let file;
  if (rel.startsWith("/uploads/")) file = path.join(UPLOADS, path.basename(rel));
  else {
    const clean = path.normalize(rel).replace(/^([/\\])+/, "");
    const top = clean.split(path.sep)[0];
    if (!(PUBLIC_FILES.has(clean) || PUBLIC_DIRS.includes(top))) return send(res, 404, "No encontrado");
    file = path.join(ROOT, clean);
    if (!file.startsWith(ROOT + path.sep)) return send(res, 403, "Prohibido");
  }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, "No encontrado");
    const ext = path.extname(file).toLowerCase();
    const headers = { "Content-Type": MIME[ext] || "application/octet-stream" };
    if (rel.startsWith("/uploads/")) headers["Cache-Control"] = "public, max-age=2592000, immutable";
    else if ([".html", ".js", ".css"].includes(ext)) headers["Cache-Control"] = "no-cache";
    else headers["Cache-Control"] = "public, max-age=3600";
    if (rel.startsWith("/admin/")) { headers["X-Frame-Options"] = "DENY"; headers["Cache-Control"] = "no-store"; }
    headers["Content-Length"] = st.size;
    res.writeHead(200, Object.assign({ "X-Content-Type-Options": "nosniff", "Referrer-Policy": "same-origin" }, headers));
    if (req.method === "HEAD") return res.end();
    fs.createReadStream(file).pipe(res);
  });
}

/* ---------- Servidor ---------- */
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname.startsWith("/api/")) return await handleApi(req, res, url);
    if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, "Método no permitido");
    serveStatic(req, res, url);
  } catch (e) {
    if (!e.status) console.error(e);
    if (res.headersSent) return res.end();
    json(res, e.status || 500, { error: e.status ? e.message : "Ocurrió un error. Probá de nuevo." });
  }
});
server.listen(PORT, HOST, () => {
  console.log(`La Toscana SL → http://localhost:${PORT}   (panel: http://localhost:${PORT}/admin/)`);
});
