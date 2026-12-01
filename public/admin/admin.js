/* =========================================================
   Panel de administración — La Toscana SL
   Gestión completa de productos, precios, fotos, categorías y combos
   ========================================================= */

(function () {
  "use strict";

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const app = $("#app");

  const ACTIONS = {
    "login": "ingresó al panel",
    "login-fallido": "tuvo un intento de ingreso fallido",
    "producto-nuevo": "agregó el producto",
    "producto-editado": "editó el producto",
    "producto-eliminado": "eliminó el producto",
    "categoria-nueva": "creó la categoría",
    "categoria-editada": "editó la categoría",
    "categoria-eliminada": "eliminó la categoría",
    "combo-nuevo": "creó el combo",
    "combo-editado": "editó el combo",
    "combo-eliminado": "eliminó el combo",
    "precios-editados": "actualizó precios de",
    "precios-ajustados": "ajustó los precios:",
    "acceso-agregado": "dio acceso a",
    "acceso-quitado": "quitó el acceso a",
    "cambio-contraseña": "cambió su contraseña",
    "contraseña-restablecida": "restableció la contraseña de"
  };

  const S = {
    me: null,
    products: [],
    categories: [],
    combos: [],
    config: null,
    tab: "productos",
    q: "",
    dirty: new Map(),
    users: [],
    log: []
  };

  /* ---------- Comunicación con el servidor ---------- */
  async function api(method, url, body) {
    let r;
    try {
      r = await fetch(url, {
        method,
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-Requested-With": "fetch" },
        body: body ? JSON.stringify(body) : undefined
      });
    } catch (e) {
      throw new Error("No hay conexión con el servidor. Revisá tu internet e intentá de nuevo.");
    }
    let j = {};
    try { j = await r.json(); } catch (e) {}
    if (!r.ok) {
      const err = new Error(j.error || "Ocurrió un error. Probá de nuevo.");
      err.status = r.status;
      if (r.status === 401 && S.me && url !== "/api/login") {
        S.me = null;
        showLogin("Tu sesión venció. Ingresá de nuevo.");
      }
      throw err;
    }
    return j;
  }

  let toastT;
  function toast(msg) {
    const t = $("#toast");
    if (!t) return;
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastT);
    toastT = setTimeout(() => t.classList.remove("show"), 2800);
  }

  /* ---------- Utilidades ---------- */
  const fmtNum = (n) => Number(n).toLocaleString("es-AR", Number.isInteger(Number(n)) ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtMoney = (n) => "$ " + fmtNum(n);
  // Las rutas del catálogo ("assets/…") son relativas a la raíz del sitio.
  // El panel vive en /admin/, así que hay que ajustarlas para mostrarlas.
  const mediaUrl = (u) => {
    if (!u) return "";
    if (/^(https?:|data:|blob:|\/)/.test(u)) return u;
    return "../" + u.replace(/^\.\//, "");
  };

  function parseNum(s) {
    s = String(s == null ? "" : s).replace(/[^\d,]/g, "").replace(",", ".");
    if (!s || s === ".") return null;
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }

  const OIL_OLIVE = ["aceites", "aceitunas"];
  const isOilOlive = (cat) => OIL_OLIVE.includes(cat);
  const is250 = (s) => /^250\s*(g|gr|gramos)\.?$/i.test(String(s).trim());

  const sizesOf = (p) => {
    p = p || {};
    let min = Array.isArray(p.tamanosMin) && p.tamanosMin.length
      ? p.tamanosMin.slice()
      : (S.config?.minorista || ["250 g", "500 g", "1 kg"]).slice();
    if (isOilOlive(p.cat)) min = min.filter(s => !is250(s));
    if (!min.length) min = ["500 g", "1 kg"];

    const may = Array.isArray(p.tamanosMay) && p.tamanosMay.length
      ? p.tamanosMay.slice()
      : (p.may || S.config?.mayoristaBulto || ["Bulto cerrado 7 kg", "Bulto cerrado 10 kg"]).slice();

    return { min, may };
  };

  const minMayDefault = (cat) => isOilOlive(cat) ? 6 : "";
  const minMayOf = (p) => {
    const n = Number(p && p.minMayorista);
    if (Number.isFinite(n) && n > 1) return Math.floor(n);
    return isOilOlive(p && p.cat) ? 6 : 1;
  };
  const discountOf = (p, mode) => {
    if (!p) return 0;
    const hasSep = p.descuentoMin !== undefined || p.descuentoMay !== undefined;
    const raw = hasSep ? (mode === "may" ? p.descuentoMay : p.descuentoMin) : p.descuento;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? Math.min(99, Math.round(n * 100) / 100) : 0;
  };

  const pwGen = () => {
    const al = "abcdefghjkmnpqrstuvwxyz23456789";
    let s = "";
    const a = new Uint8Array(10);
    crypto.getRandomValues(a);
    a.forEach(v => s += al[v % al.length]);
    return s;
  };

  const when = (iso) => {
    const d = new Date(iso);
    return d.toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit" }) + " " + d.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" });
  };

  function adjustPrice(n, pct, roundTo) {
    let v = n * (1 + pct / 100);
    v = roundTo > 1 ? Math.round(v / roundTo) * roundTo : Math.round(v * 100) / 100;
    return Math.max(0, v);
  }

  function processImage(file) {
    return new Promise((resolve, reject) => {
      if (!file || !/^image\//.test(file.type)) return reject(new Error("Elegí un archivo de imagen (JPG, PNG o WEBP)."));
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = () => {
        const max = 1000;
        let w = img.naturalWidth, h = img.naturalHeight;
        const k = Math.min(1, max / Math.max(w, h));
        w = Math.round(w * k);
        h = Math.round(h * k);
        const c = document.createElement("canvas");
        c.width = w; c.height = h;
        const x = c.getContext("2d");
        x.fillStyle = "#fff";
        x.fillRect(0, 0, w, h);
        x.drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url);
        resolve(c.toDataURL("image/jpeg", 0.86));
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error("No pudimos leer esa imagen. Probá con otra (JPG o PNG)."));
      };
      img.src = url;
    });
  }

  /* ---------- Modales ---------- */
  function openModal(html) {
    closeModal();
    const m = document.createElement("div");
    m.className = "a-modal";
    m.id = "modal";
    m.innerHTML = html;
    document.body.appendChild(m);
    document.body.style.overflow = "hidden";
    m.addEventListener("mousedown", (e) => { if (e.target === m) closeModal(); });
    return m;
  }
  function closeModal() {
    const m = $("#modal");
    if (m) m.remove();
    document.body.style.overflow = "";
  }
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeModal(); });

  function confirmBox(title, text, okLabel, danger) {
    return new Promise((resolve) => {
      const m = openModal(`
        <div class="a-modal__card" style="max-width:480px" role="dialog" aria-modal="true">
          <div class="a-modal__head"><h2>${esc(title)}</h2></div>
          <div class="a-modal__body"><p style="margin:0;font-weight:600">${text}</p></div>
          <div class="a-modal__foot"><span></span>
            <div class="right">
              <button class="btn btn--plain" data-no type="button">Cancelar</button>
              <button class="btn ${danger ? "btn--danger" : ""}" data-yes type="button">${esc(okLabel)}</button>
            </div>
          </div>
        </div>`);
      $("[data-no]", m).onclick = () => { closeModal(); resolve(false); };
      $("[data-yes]", m).onclick = () => { closeModal(); resolve(true); };
    });
  }

  /* =========================================================
     LOGIN & ACCESOS
     ========================================================= */
  function showLogin(message) {
    closeModal();
    S.dirty.clear();
    app.innerHTML = `
      <div class="a-login">
        <div class="a-login__card">
          <img class="logo" src="../assets/ardilla.png" alt="">
          <h1>Panel de<br>administración</h1>
          <p class="sub">La Toscana SL · Solo personas autorizadas</p>
          <form class="a-form" id="loginForm" autocomplete="on">
            <div class="a-msg a-msg--err a-hidden" id="loginErr" role="alert"></div>
            ${message ? `<div class="a-msg a-msg--info">${esc(message)}</div>` : ""}
            <label>Usuario<input type="text" id="lUser" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required></label>
            <label>Contraseña
              <span class="a-pw">
                <input type="password" id="lPass" name="password" autocomplete="current-password" required>
                <button type="button" data-toggle="#lPass">Mostrar</button>
              </span>
            </label>
            <button class="btn" type="submit" id="lBtn">Ingresar</button>
          </form>
          <a class="a-back" href="/">← Volver a la tienda</a>
        </div>
      </div>`;
    $("#lUser").focus();
    $("[data-toggle]").onclick = togglePw;
    $("#loginForm").onsubmit = async (e) => {
      e.preventDefault();
      const btn = $("#lBtn"), err = $("#loginErr");
      btn.disabled = true;
      btn.textContent = "Ingresando…";
      err.classList.add("a-hidden");
      try {
        S.me = await api("POST", "/api/login", { usuario: $("#lUser").value, password: $("#lPass").value });
        await boot();
      } catch (ex) {
        err.textContent = ex.message;
        err.classList.remove("a-hidden");
        btn.disabled = false;
        btn.textContent = "Ingresar";
        $("#lPass").select();
      }
    };
  }

  function togglePw(e) {
    const btn = e.currentTarget, inp = $(btn.dataset.toggle);
    const show = inp.type === "password";
    inp.type = show ? "text" : "password";
    btn.textContent = show ? "Ocultar" : "Mostrar";
  }

  function showForceChange() {
    app.innerHTML = `
      <div class="a-login">
        <div class="a-login__card">
          <img class="logo" src="../assets/mani.png" alt="" style="width:90px;margin-top:-52px">
          <h1>Elegí tu<br>contraseña</h1>
          <p class="sub">Hola <b>${esc(S.me.usuario)}</b>. Por seguridad, cambiá la contraseña temporal por una tuya.</p>
          ${passwordForm("forceForm", true)}
        </div>
      </div>`;
    bindPasswordForm("#forceForm", async () => {
      S.me.mustChange = false;
      await boot();
      toast("✔ Contraseña cambiada. ¡Listo!");
    });
  }

  function passwordForm(id) {
    return `
      <form class="a-form" id="${id}" autocomplete="off">
        <div class="a-msg a-msg--err a-hidden" role="alert"></div>
        <label>Contraseña actual (la temporal)
          <span class="a-pw">
            <input type="password" name="actual" autocomplete="current-password" required>
            <button type="button" data-toggle="#${id} [name=actual]">Mostrar</button>
          </span>
        </label>
        <label>Contraseña nueva <small class="a-hint">(mínimo 8 caracteres)</small>
          <span class="a-pw">
            <input type="password" name="nueva" autocomplete="new-password" minlength="8" required>
            <button type="button" data-toggle="#${id} [name=nueva]">Mostrar</button>
          </span>
        </label>
        <label>Repetí la contraseña nueva
          <input type="password" name="repetir" autocomplete="new-password" minlength="8" required>
        </label>
        <button class="btn" type="submit">Guardar contraseña</button>
      </form>`;
  }

  function bindPasswordForm(sel, onOk) {
    const f = $(sel);
    $$("[data-toggle]", f).forEach(b => b.onclick = togglePw);
    f.onsubmit = async (e) => {
      e.preventDefault();
      const err = $(".a-msg", f);
      err.classList.add("a-hidden");
      const d = Object.fromEntries(new FormData(f));
      if (d.nueva !== d.repetir) {
        err.textContent = "Las dos contraseñas nuevas no coinciden.";
        err.classList.remove("a-hidden");
        return;
      }
      const btn = $("button[type=submit]", f);
      btn.disabled = true;
      try {
        await api("POST", "/api/account/password", { actual: d.actual, nueva: d.nueva });
        f.reset();
        await onOk();
      } catch (ex) {
        err.textContent = ex.message;
        err.classList.remove("a-hidden");
      }
      btn.disabled = false;
    };
  }

  /* =========================================================
     INICIO Y SHELL DEL PANEL
     ========================================================= */
  async function boot() {
    if (!S.me) {
      try { S.me = await api("GET", "/api/me"); }
      catch (e) { return showLogin(); }
    }
    if (S.me.mustChange) return showForceChange();
    try {
      const d = await api("GET", "/api/admin/products");
      S.products = d.productos || [];
      S.categories = d.categorias || [];
      S.combos = d.combos || [];
      S.config = d.config || {};
    } catch (e) {
      return showLogin(e.message);
    }
    renderShell();
  }

  function renderShell() {
    const owner = S.me.rol === "owner";
    app.innerHTML = `
      <header class="a-head">
        <div class="a-head__in">
          <a class="brand" href="/admin/"><img src="../assets/sello.png" alt=""></a>
          <div class="a-head__title">Panel de control<small>La Toscana SL</small></div>
          <div class="a-head__right">
            <span class="a-user">👤 ${esc(S.me.usuario)}</span>
            <a class="btn btn--sm btn--plain" href="/" target="_blank" rel="noopener">Ver tienda ↗</a>
            <button class="btn btn--sm btn--plain" id="logout" type="button">Salir</button>
          </div>
        </div>
      </header>
      <nav class="a-tabs" role="tablist" aria-label="Secciones">
        <button class="a-tab" role="tab" data-tab="productos">📦 Productos y precios</button>
        <button class="a-tab" role="tab" data-tab="categorias">🏷️ Categorías</button>
        <button class="a-tab" role="tab" data-tab="combos">⭐ Combos y Promociones</button>
        <button class="a-tab" role="tab" data-tab="ajuste">📈 Subir o bajar precios</button>
        ${owner ? '<button class="a-tab" role="tab" data-tab="accesos">👥 Personas con acceso</button>' : ""}
        <button class="a-tab" role="tab" data-tab="cuenta">🔑 Mi cuenta</button>
      </nav>
      <main class="a-main" id="view"></main>
      <div class="a-savebar" id="saveBar" role="region" aria-label="Cambios sin guardar">
        <span id="saveTxt"></span>
        <div class="btns">
          <button class="btn btn--sm btn--plain" id="discard" type="button">Descartar</button>
          <button class="btn btn--sm" style="background:#5F752B;color:#fff" id="saveAll" type="button">Guardar cambios</button>
        </div>
      </div>`;

    $("#logout").onclick = async () => {
      if (S.dirty.size && !(await confirmBox("Hay cambios sin guardar", "Si salís ahora vas a perder los cambios de precios.", "Salir igual", true))) return;
      try { await api("POST", "/api/logout"); } catch (e) {}
      S.me = null;
      showLogin("Cerraste sesión. ¡Hasta pronto!");
    };

    $$(".a-tab").forEach(b => b.onclick = () => goTab(b.dataset.tab));
    $("#discard").onclick = () => { S.dirty.clear(); renderView(); updateBar(); };
    $("#saveAll").onclick = saveDirty;
    goTab(S.tab);
  }

  async function goTab(tab) {
    if (S.dirty.size && tab !== "productos" && !(await confirmBox("Hay cambios sin guardar", "Tenés precios modificados sin guardar. ¿Querés salir?", "Salir y perder", true))) return;
    if (tab !== "productos") { S.dirty.clear(); updateBar(); }
    S.tab = tab;
    $$(".a-tab").forEach(b => b.setAttribute("aria-selected", b.dataset.tab === tab));
    renderView();
  }

  function renderView() {
    const views = {
      productos: viewProducts,
      categorias: viewCategories,
      combos: viewCombos,
      ajuste: viewAdjust,
      accesos: viewAccess,
      cuenta: viewAccount
    };
    (views[S.tab] || viewProducts)();
  }

  /* ---------- Barra de cambios de precios sin guardar ---------- */
  function updateBar() {
    const bar = $("#saveBar");
    if (!bar) return;
    const n = S.dirty.size;
    $("#saveTxt").textContent = n === 1 ? "✏️ Cambiaste los precios de 1 producto" : `✏️ Cambiaste los precios de ${n} productos`;
    bar.classList.toggle("show", n > 0);
  }
  window.addEventListener("beforeunload", (e) => { if (S.dirty.size) { e.preventDefault(); e.returnValue = ""; } });

  async function saveDirty() {
    const updates = [...S.dirty].map(([id, precio]) => ({ id, precio }));
    const btn = $("#saveAll");
    btn.disabled = true;
    btn.textContent = "Guardando…";
    try {
      const d = await api("POST", "/api/admin/prices", { updates });
      S.products = d.productos;
      S.dirty.clear();
      renderView();
      updateBar();
      toast("✔ Precios guardados correctamente");
    } catch (e) {
      toast("⚠️ " + e.message);
    }
    btn.disabled = false;
    btn.textContent = "Guardar cambios";
  }

  /* =========================================================
     1. PESTAÑA: PRODUCTOS Y PRECIOS
     ========================================================= */
  const catLabel = (catId) => {
    const c = S.categories.find(x => x.id === catId);
    return c ? (c.icon ? c.icon + " " : "") + c.nombre : catId;
  };

  function priceInputs(p, kind, values) {
    const sizes = sizesOf(p)[kind];
    return sizes.map(s => `
      <label class="a-price">${esc(s)}
        <span class="a-input">
          <i>$</i>
          <input type="text" inputmode="numeric" data-size="${esc(s)}" value="${values[s] != null ? esc(fmtNum(values[s])) : ""}" placeholder="Sin precio">
        </span>
      </label>`).join("");
  }

  function rowHTML(p) {
    const vals = S.dirty.get(p.id) || p.precio || {};
    const imgUrl = (p.imagenes && p.imagenes[0]) || p.img;
    const thumb = imgUrl ? `<img src="${esc(mediaUrl(imgUrl))}" alt="">` : "🫒";
    const dMin = discountOf(p, "min");
    const dMay = discountOf(p, "may");

    return `
      <article class="a-row${S.dirty.has(p.id) ? " is-dirty" : ""}${p.activo ? "" : " is-off"}" data-id="${esc(p.id)}">
        <div class="a-thumb">${thumb}</div>
        <div>
          <div class="a-name">
            <b>${esc(p.nombre)}</b>
            <span class="a-chip">${esc(catLabel(p.cat))}</span>
            ${p.unidadesBulto ? `<span class="a-chip" style="background:var(--cream);border-color:var(--brown)">📦 ${esc(p.unidadesBulto)} un./bulto</span>` : ""}
            ${minMayOf(p) > 1 ? `<span class="a-chip" style="background:#FFF1D8;border-color:#E8C98A;color:#8A4A12">Mayorista desde ${minMayOf(p)} u.</span>` : ""}
            ${p.imgMay ? '<span class="a-chip">📷 Foto mayorista</span>' : ""}
            ${dMin > 0 ? `<span class="a-chip" style="background:#FFE3DA;color:#8A2410;border-color:#D6452A">Minorista -${dMin}% OFF</span>` : ""}
            ${dMay > 0 ? `<span class="a-chip" style="background:#FFE3DA;color:#8A2410;border-color:#D6452A">Mayorista -${dMay}% OFF</span>` : ""}
            ${p.activo ? "" : '<span class="a-chip a-chip--off">Oculto</span>'}
          </div>
          <div class="a-prices">
            <div class="a-group"><span>Minorista</span><div class="a-group__in">${priceInputs(p, "min", vals)}</div></div>
            <div class="a-group"><span>Mayorista</span><div class="a-group__in">${priceInputs(p, "may", vals)}</div></div>
          </div>
        </div>
        <button class="btn btn--sm btn--plain" data-edit type="button">✏️ Editar producto</button>
      </article>`;
  }

  function viewProducts() {
    const v = $("#view");
    v.innerHTML = `
      <div class="a-intro">
        <b>¿Cómo gestionar tus productos?</b> Escribí los precios en las casillas y tocá <b>“Guardar cambios”</b>. En <b>“✏️ Editar producto”</b> configurás unidades por bulto, fotos (con foto aparte para mayorista), descuentos por separado para minorista y mayorista, mínimo de unidades mayoristas y presentaciones personalizadas de g/kg con el precio que quieras.
      </div>
      <div class="a-bar">
        <label class="search">
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="m20 20-4-4" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>
          <input id="aSearch" type="search" placeholder="Buscar producto por nombre…" value="${esc(S.q)}" aria-label="Buscar producto" autocomplete="off">
        </label>
        <button class="btn" id="newProd" type="button">＋ Agregar producto nuevo</button>
      </div>
      <div class="a-list" id="aList"></div>`;

    paintList();
    $("#aSearch").oninput = (e) => { S.q = e.target.value; paintList(); };
    $("#newProd").onclick = () => productModal(null);
    updateBar();
  }

  const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

  function paintList() {
    const q = norm(S.q.trim());
    const list = S.products.filter(p => !q || norm(p.nombre).includes(q));
    const box = $("#aList");
    box.innerHTML = list.length
      ? list.map(rowHTML).join("")
      : `<div class="a-empty">${S.products.length ? "No encontramos ese producto." : "Todavía no hay productos. ¡Agregá el primero!"}</div>`;
  }

  // Delegación de precios
  document.addEventListener("input", (e) => {
    const inp = e.target.closest(".a-row .a-input input");
    if (!inp) return;
    const row = inp.closest(".a-row"), id = row.dataset.id, p = S.products.find(x => x.id === id);
    const cur = {};
    $$(".a-input input", row).forEach(i => {
      const n = parseNum(i.value);
      if (n != null) cur[i.dataset.size] = n;
    });
    const same = JSON.stringify(sortObj(cur)) === JSON.stringify(sortObj(expectedPrices(p)));
    if (same) S.dirty.delete(id); else S.dirty.set(id, cur);
    row.classList.toggle("is-dirty", !same);
    updateBar();
  });
  document.addEventListener("focusout", (e) => {
    const inp = e.target.closest && e.target.closest(".a-input input");
    if (!inp) return;
    const n = parseNum(inp.value);
    inp.value = n == null ? "" : fmtNum(n);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.closest(".a-row .a-input input")) {
      e.preventDefault(); e.target.blur();
    }
  });
  function sortObj(o) { return Object.keys(o).sort().reduce((r, k) => (r[k] = o[k], r), {}); }
  function expectedPrices(p) {
    const { min, may } = sizesOf(p);
    const out = {};
    [...min, ...may].forEach(s => {
      if (p.precio && p.precio[s] != null) out[s] = p.precio[s];
    });
    return out;
  }

  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-edit]");
    if (!b) return;
    const p = S.products.find(x => x.id === b.closest(".a-row").dataset.id);
    if (p) productModal(p);
  });

  /* ---------- Ventana: Producto nuevo / Editar con Galería múltiple y Bulto ---------- */
  function productModal(p) {
    const isNew = !p;
    const existingImgs = p ? (p.imagenes && p.imagenes.length ? [...p.imagenes] : (p.img ? [p.img] : [])) : [];

    const fCat = p ? p.cat : (S.categories[0]?.id || "aceitunas");    const initialSizes = sizesOf(p || { cat: fCat });
    const dMinInit = p ? discountOf(p, "min") : "";
    const dMayInit = p ? discountOf(p, "may") : "";
    const f = {
      nombre: p ? p.nombre : "",
      desc: p ? p.desc : "",
      cat: fCat,
      tipo: p && p.may ? "mix" : "bulto",
      unidadesBulto: p && p.unidadesBulto != null ? p.unidadesBulto : "",
      descuentoMin: dMinInit || "",
      descuentoMay: dMayInit || "",
      activo: p ? p.activo : true,
      imagenes: existingImgs,
      tamanosMin: initialSizes.min,
      tamanosMay: initialSizes.may,
      minMayorista: p && p.minMayorista != null ? p.minMayorista : minMayDefault(fCat),
      imgMay: p && p.imgMay ? p.imgMay : "",
      precio: Object.assign({}, p ? p.precio : {})
    };

    const m = openModal(`
      <div class="a-modal__card" role="dialog" aria-modal="true" aria-labelledby="mTitle">
        <div class="a-modal__head">
          <h2 id="mTitle">${isNew ? "Producto nuevo" : "Editar producto"}</h2>
          <button class="x" data-close type="button" aria-label="Cerrar">✕</button>
        </div>
        <form class="a-modal__body" id="pForm" novalidate>
          <div class="a-msg a-msg--err a-hidden" id="pErr" role="alert"></div>

          <div class="a-field">
            <label for="pName">Nombre del producto *</label>
            <input id="pName" type="text" maxlength="60" placeholder="Ej: Aceitunas Verdes Descarozadas" value="${esc(f.nombre)}">
          </div>

          <div class="a-field">
            <label for="pDesc">Descripción corta <small class="a-hint">(opcional)</small></label>
            <textarea id="pDesc" rows="2" maxlength="180" placeholder="Ej: Elaboradas con frutos seleccionados de primera prensada.">${esc(f.desc)}</textarea>
          </div>

          <div class="a-two">
            <div class="a-field">
              <label for="pCat">Categoría</label>
              <select id="pCat">
                ${S.categories.map(c => `<option value="${esc(c.id)}"${c.id === f.cat ? " selected" : ""}>${esc((c.icon ? c.icon + " " : "") + c.nombre)}</option>`).join("")}
              </select>
            </div>
            <div class="a-field">
              <label for="pBulto">Unidades por bulto <small class="a-hint"></small></label>
              <input id="pBulto" type="number" min="1" step="1" placeholder="Ej: 12" value="${esc(f.unidadesBulto)}">
              <span class="a-hint">Configurá cuántas unidades trae cada bulto.</span>
            </div>
          </div>

          <div class="a-two">
            <div class="a-field">
              <label for="pDiscountMin">Descuento Minorista (%)</label>
              <input id="pDiscountMin" type="number" min="0" max="99" step="1" placeholder="Ej: 15 (solo minorista)" value="${esc(f.descuentoMin)}">
              <span class="a-hint">Se aplica únicamente en el sector Minorista. 0 o vacío = sin oferta.</span>
            </div>
            <div class="a-field">
              <label for="pDiscountMay">Descuento Mayorista (%)</label>
              <input id="pDiscountMay" type="number" min="0" max="99" step="1" placeholder="Ej: 10 (solo mayorista)" value="${esc(f.descuentoMay)}">
              <span class="a-hint">Se aplica únicamente en el sector Mayorista. 0 o vacío = sin oferta.</span>
            </div>
          </div>

          <div class="a-two">
            <div class="a-field">
              <label for="pMinMay">Mínimo de unidades en mayorista</label>
              <input id="pMinMay" type="number" min="1" step="1" placeholder="Ej: 6" value="${esc(f.minMayorista)}">
              <span class="a-hint">Aceites y aceitunas: desde 6 unidades por producto. Dejá 1 si no querés mínimo.</span>
            </div>
            <div class="a-field">
              <label>Venta mayorista</label>
              <div class="a-radio">
                <label><input type="radio" name="tipo" value="bulto"${f.tipo === "bulto" ? " checked" : ""}> Bulto cerrado</label>
                <label><input type="radio" name="tipo" value="mix"${f.tipo === "mix" ? " checked" : ""}> Mix de volumen</label>
              </div>
            </div>
          </div>

          <div id="pDiscountPreview" class="a-discount-preview a-hidden"></div>

          <!-- Requisito 6: Galería y Carrusel de Fotografías -->
          <div class="a-field">
            <label>Fotografías del producto (Carrusel si son 2 o más)</label>
            <div class="a-gallery" id="pGallery"></div>
            <div style="margin-top:10px;display:flex;gap:10px;align-items:center;flex-wrap:wrap">
              <button class="btn btn--sm" type="button" id="pAddPhotos">📷 Agregar foto(s)</button>
              <input type="file" id="pFileInput" accept="image/*" multiple hidden>
              <span class="a-hint">Si cargás 2 o más fotos se habilitará el carrusel con swipe en celulares.</span>
            </div>
          </div>

          <!-- Foto exclusiva para el sector mayorista -->
          <div class="a-field">
            <label>Foto para el sector mayorista <small class="a-hint">(opcional)</small></label>
            <div class="a-gallery a-gallery--may" id="pMayGallery"></div>
            <div style="margin-top:10px;display:flex;gap:10px;align-items:center;flex-wrap:wrap">
              <button class="btn btn--sm" type="button" id="pMayPhoto">📷 Elegir foto mayorista</button>
              <input type="file" id="pMayFile" accept="image/*" hidden>
              <span class="a-hint">Si no cargás una, el sector mayorista usa la foto principal.</span>
            </div>
          </div>

          <div class="a-sec">Precios por presentación <span class="a-hint" style="text-transform:none;letter-spacing:0">(dejá vacío si querés que diga “Consultar precio”)</span></div>
          <div id="pPrices" class="a-prices"></div>

          <label class="a-switch">
            <input type="checkbox" id="pActive"${f.activo ? " checked" : ""}>
            <span class="track"></span> Mostrar este producto en la tienda
          </label>
        </form>

        <div class="a-modal__foot">
          ${isNew ? "<span></span>" : '<button class="btn btn--sm btn--danger" id="pDelete" type="button">🗑️ Eliminar</button>'}
          <div class="right">
            <button class="btn btn--plain" data-close type="button">Cancelar</button>
            <button class="btn" id="pSave" type="button">${isNew ? "Agregar producto" : "Guardar cambios"}</button>
          </div>
        </div>
      </div>`);

    // Galería
    const paintGallery = () => {
      const gBox = $("#pGallery", m);
      if (!f.imagenes.length) {
        gBox.innerHTML = '<span class="a-hint">Sin fotos cargadas. (Se mostrará dibujo ilustrativo).</span>';
        return;
      }
      gBox.innerHTML = f.imagenes.map((src, idx) => `
        <div class="a-gallery-item">
          <img src="${esc(mediaUrl(src))}" alt="Foto ${idx + 1}">
          <button type="button" class="a-gallery-rm" data-rm-img="${idx}" title="Eliminar foto">✕</button>
          ${idx === 0 ? '<span class="a-gallery-tag">Principal</span>' : ""}
        </div>`).join("");

      $$("[data-rm-img]", gBox).forEach(btn => {
        btn.onclick = () => {
          f.imagenes.splice(Number(btn.dataset.rmImg), 1);
          paintGallery();
        };
      });
    };

    // Foto exclusiva del sector mayorista
    const paintMayPhoto = () => {
      const gBox = $("#pMayGallery", m);
      if (!f.imgMay) {
        gBox.innerHTML = '<span class="a-hint">Sin foto propia: el mayorista usa la principal.</span>';
        return;
      }
      gBox.innerHTML = `
        <div class="a-gallery-item">
          <img src="${esc(mediaUrl(f.imgMay))}" alt="Foto mayorista">
          <button type="button" class="a-gallery-rm" data-rm-may title="Eliminar foto mayorista">✕</button>
          <span class="a-gallery-tag">Mayorista</span>
        </div>`;
      $("[data-rm-may]", gBox).onclick = () => { f.imgMay = ""; paintMayPhoto(); };
    };

    // Precios, presentaciones personalizadas y vista previa de descuento
    const priceField = (s) => `
      <label class="a-price">
        <span class="a-price__name">${esc(s)}</span>
        <button type="button" class="a-size-rm" data-rm-size="${esc(s)}" title="Quitar presentación">✕</button>
        <span class="a-input">
          <i>$</i>
          <input type="text" inputmode="numeric" data-size="${esc(s)}" value="${f.precio[s] != null ? esc(fmtNum(f.precio[s])) : ""}" placeholder="Sin precio">
        </span>
      </label>`;

    const sizeAdder = (kind) => `
      <div class="a-size-add">
        <input type="text" maxlength="28" placeholder="${kind === "min" ? "Ej: 750 g" : "Ej: Bulto 15 kg"}" data-new-size="${kind}">
        <button type="button" class="btn btn--sm" data-add-size="${kind}">＋ Agregar</button>
      </div>`;

    const paintPrices = () => {
      $("#pPrices", m).innerHTML = `
        <div class="a-group" data-group="min">
          <span>Minorista</span>
          <div class="a-group__in">${f.tamanosMin.map(priceField).join("")}</div>
          ${sizeAdder("min")}
        </div>
        <div class="a-group" data-group="may">
          <span>Mayorista</span>
          <div class="a-group__in">${f.tamanosMay.map(priceField).join("")}</div>
          ${sizeAdder("may")}
        </div>`;
      wireSizeControls();
      updateDiscountPreview();
    };

    const wireSizeControls = () => {
      $$("[data-rm-size]", $("#pPrices", m)).forEach(btn => {
        btn.onclick = (e) => {
          e.preventDefault();
          const size = btn.dataset.rmSize;
          readPrices();
          f.tamanosMin = f.tamanosMin.filter(s => s !== size);
          f.tamanosMay = f.tamanosMay.filter(s => s !== size);
          if (!f.tamanosMin.includes(size) && !f.tamanosMay.includes(size)) delete f.precio[size];
          paintPrices();
        };
      });
      $$("[data-add-size]", $("#pPrices", m)).forEach(btn => {
        btn.onclick = () => {
          const kind = btn.dataset.addSize;
          const input = $(`[data-new-size="${kind}"]`, $("#pPrices", m));
          const size = (input.value || "").trim();
          if (!size) { input.focus(); return; }
          if (isOilOlive(f.cat) && is250(size)) {
            toast("⚠️ En aceites y aceitunas no se ofrece la presentación de 250 g");
            return;
          }
          if (f.tamanosMin.includes(size) || f.tamanosMay.includes(size)) {
            toast("⚠️ Esa presentación ya existe");
            return;
          }
          readPrices();
          (kind === "min" ? f.tamanosMin : f.tamanosMay).push(size);
          paintPrices();
          const newInput = [...$$("#pPrices .a-input input", m)].find(i => i.dataset.size === size);
          if (newInput) newInput.focus();
        };
      });
      $$("[data-new-size]", $("#pPrices", m)).forEach(inp => {
        inp.onkeydown = (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            $(`[data-add-size="${inp.dataset.newSize}"]`, $("#pPrices", m)).click();
          }
        };
      });
    };

    const readPrices = () => {
      $$("#pPrices .a-input input", m).forEach(i => {
        const n = parseNum(i.value);
        if (n == null) delete f.precio[i.dataset.size];
        else f.precio[i.dataset.size] = n;
      });
    };

    const updateDiscountPreview = () => {
      readPrices();
      const discMin = Math.max(0, Math.min(99, Number($("#pDiscountMin", m).value) || 0));
      const discMay = Math.max(0, Math.min(99, Number($("#pDiscountMay", m).value) || 0));
      const prevEl = $("#pDiscountPreview", m);
      const firstMin = f.tamanosMin.map(s => f.precio[s]).find(v => v != null && v > 0);
      const firstMay = f.tamanosMay.map(s => f.precio[s]).find(v => v != null && v > 0);
      const lines = [];
      if (discMin > 0 && firstMin) {
        const discounted = Math.round(firstMin * (1 - discMin / 100));
        lines.push(`🔥 <b>Minorista (-${discMin}% OFF):</b> ${fmtMoney(firstMin)} tachado → pagará <b>${fmtMoney(discounted)}</b>.`);
      } else if (discMin > 0) {
        lines.push(`🔥 <b>Minorista (-${discMin}% OFF):</b> Se aplicará solo en el sector minorista.`);
      }
      if (discMay > 0 && firstMay) {
        const discounted = Math.round(firstMay * (1 - discMay / 100));
        lines.push(`🔥 <b>Mayorista (-${discMay}% OFF):</b> ${fmtMoney(firstMay)} tachado → pagará <b>${fmtMoney(discounted)}</b>.`);
      } else if (discMay > 0) {
        lines.push(`🔥 <b>Mayorista (-${discMay}% OFF):</b> Se aplicará solo en el sector mayorista.`);
      }
      if (lines.length) {
        prevEl.innerHTML = lines.join("<br>");
        prevEl.classList.remove("a-hidden");
      } else {
        prevEl.classList.add("a-hidden");
      }
    };

    paintGallery();
    paintMayPhoto();
    paintPrices();

    $$("[data-close]", m).forEach(b => b.onclick = closeModal);
    $$("input[name=tipo]", m).forEach(r => r.onchange = () => {
      readPrices();
      f.tipo = r.value;
      f.tamanosMay = (r.value === "mix" ? (S.config.mayoristaMix || []) : (S.config.mayoristaBulto || [])).slice();
      paintPrices();
    });
    $("#pDiscountMin", m).oninput = updateDiscountPreview;
    $("#pDiscountMay", m).oninput = updateDiscountPreview;
    $("#pPrices", m).addEventListener("input", (e) => {
      if (e.target.matches(".a-input input")) updateDiscountPreview();
    });

    // Al cambiar de categoría, se actualizan las presentaciones por defecto
    // (aceites y aceitunas no muestran 250 g).
    $("#pCat", m).onchange = (e) => {
      readPrices();
      f.cat = e.target.value;
      const s = sizesOf({ cat: f.cat, tamanosMin: f.tamanosMin, tamanosMay: f.tamanosMay, may: f.tipo === "mix" ? S.config.mayoristaMix : null });
      f.tamanosMin = s.min;
      f.tamanosMay = s.may;
      if ($("#pMinMay", m) && !$("#pMinMay", m).value) $("#pMinMay", m).value = minMayDefault(f.cat);
      paintPrices();
    };

    $("#pAddPhotos", m).onclick = () => $("#pFileInput", m).click();
    $("#pFileInput", m).onchange = async (e) => {
      const files = [...e.target.files];
      if (!files.length) return;
      for (const file of files) {
        try {
          const dataUrl = await processImage(file);
          f.imagenes.push(dataUrl);
        } catch (ex) {
          showErr(ex.message);
        }
      }
      paintGallery();
      e.target.value = "";
    };

    $("#pMayPhoto", m).onclick = () => $("#pMayFile", m).click();
    $("#pMayFile", m).onchange = async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        f.imgMay = await processImage(file);
        paintMayPhoto();
      } catch (ex) {
        showErr(ex.message);
      }
      e.target.value = "";
    };

    const showErr = (t) => {
      const el = $("#pErr", m);
      el.textContent = t;
      el.classList.remove("a-hidden");
      el.scrollIntoView({ block: "center", behavior: "smooth" });
    };

    if (!isNew) $("#pDelete", m).onclick = async () => {
      if (!(await confirmBox("¿Eliminar este producto?", `Vas a eliminar <b>${esc(p.nombre)}</b> de la tienda.`, "Sí, eliminar", true))) return;
      try {
        await api("DELETE", "/api/admin/products/" + p.id);
        S.products = S.products.filter(x => x.id !== p.id);
        S.dirty.delete(p.id);
        closeModal();
        renderView();
        updateBar();
        toast("Producto eliminado");
      } catch (ex) { showErr(ex.message); }
    };

    $("#pSave", m).onclick = async () => {
      readPrices();
      const nombre = $("#pName", m).value.trim();
      if (!nombre) { showErr("Escribí el nombre del producto."); $("#pName", m).focus(); return; }

      const btn = $("#pSave", m);
      btn.disabled = true;
      btn.textContent = "Guardando…";

      try {
        // Subir imágenes nuevas en base64
        const finalImages = [];
        for (const img of f.imagenes) {
          if (img.startsWith("data:")) {
            const up = await api("POST", "/api/admin/upload", { dataUrl: img });
            finalImages.push(up.url);
          } else {
            finalImages.push(img);
          }
        }

        const unidadesBulto = $("#pBulto", m).value ? Number($("#pBulto", m).value) : null;
        const descuentoMin = $("#pDiscountMin", m).value ? Math.max(0, Math.min(99, Number($("#pDiscountMin", m).value) || 0)) : 0;
        const descuentoMay = $("#pDiscountMay", m).value ? Math.max(0, Math.min(99, Number($("#pDiscountMay", m).value) || 0)) : 0;
        const minMayorista = $("#pMinMay", m).value ? Number($("#pMinMay", m).value) : null;

        // Foto exclusiva del mayorista (se sube si es nueva)
        let finalMay = f.imgMay || null;
        if (finalMay && finalMay.startsWith("data:")) {
          const up = await api("POST", "/api/admin/upload", { dataUrl: finalMay });
          finalMay = up.url;
        }

        const body = {
          nombre,
          desc: $("#pDesc", m).value.trim(),
          cat: $("#pCat", m).value,
          tipo: f.tipo,
          unidadesBulto,
          descuentoMin,
          descuentoMay,
          minMayorista,
          activo: $("#pActive", m).checked,
          img: finalImages[0] || null,
          imagenes: finalImages,
          imgMay: finalMay,
          tamanosMin: f.tamanosMin,
          tamanosMay: f.tamanosMay,
          precio: f.precio
        };

        if (isNew) {
          const d = await api("POST", "/api/admin/products", body);
          S.products.push(d.producto);
          toast("✔ Producto agregado correctamente");
        } else {
          const d = await api("PUT", "/api/admin/products/" + p.id, body);
          const i = S.products.findIndex(x => x.id === p.id);
          S.products[i] = d.producto;
          S.dirty.delete(p.id);
          toast("✔ Cambios guardados");
        }
        closeModal();
        renderView();
        updateBar();
      } catch (ex) {
        showErr(ex.message);
        btn.disabled = false;
        btn.textContent = isNew ? "Agregar producto" : "Guardar cambios";
      }
    };

    setTimeout(() => $("#pName", m).focus(), 50);
  }

  /* =========================================================
     2. PESTAÑA: ADMINISTRACIÓN DE CATEGORÍAS (Requisito 3 y 8)
     ========================================================= */
  function viewCategories() {
    const v = $("#view");
    v.innerHTML = `
      <div class="a-intro">
        <b>Organización por categorías:</b> Administrá las categorías principales (Aceitunas, Aceites, Mieles) o creá nuevas categorías. Cada una permite filtrar exclusivamente sus productos en la tienda.
      </div>
      <div class="a-bar">
        <h2 class="a-title" style="margin:0;font-size:1.4rem">Categorías actuales</h2>
        <button class="btn" id="newCatBtn" type="button" style="margin-left:auto">＋ Nueva categoría</button>
      </div>
      <div class="a-cat-grid" id="catGrid"></div>`;

    paintCategories();
    $("#newCatBtn").onclick = () => categoryModal(null);
  }

  function paintCategories() {
    const box = $("#catGrid");
    if (!box) return;
    box.innerHTML = S.categories.map(c => {
      const prodCount = S.products.filter(p => p.cat === c.id).length;
      return `
        <article class="a-cat-row" data-id="${esc(c.id)}">
          <div class="a-cat-icon">${esc(c.icon || "🏷️")}</div>
          <div class="a-cat-info">
            <b>${esc(c.nombre)}</b>
            <span class="a-chip" style="margin-left:8px">${prodCount} ${prodCount === 1 ? "producto" : "productos"}</span>
            ${c.desc ? `<div class="a-hint" style="margin-top:4px">${esc(c.desc)}</div>` : ""}
          </div>
          <div class="acts" style="display:flex;gap:8px">
            <button class="btn btn--sm btn--plain" data-edit-cat="${esc(c.id)}" type="button">✏️ Editar</button>
            <button class="btn btn--sm btn--danger" data-del-cat="${esc(c.id)}" type="button">🗑️ Eliminar</button>
          </div>
        </article>`;
    }).join("");

    $$("[data-edit-cat]", box).forEach(b => {
      b.onclick = () => {
        const cat = S.categories.find(c => c.id === b.dataset.editCat);
        if (cat) categoryModal(cat);
      };
    });

    $$("[data-del-cat]", box).forEach(b => {
      b.onclick = async () => {
        const cat = S.categories.find(c => c.id === b.dataset.delCat);
        if (!cat) return;
        if (S.categories.length <= 1) { toast("Debe quedar al menos una categoría."); return; }
        if (!(await confirmBox("¿Eliminar categoría?", `Vas a eliminar <b>${esc(cat.nombre)}</b>. Los productos asignados a ella deberán reasignarse.`, "Sí, eliminar", true))) return;
        try {
          const d = await api("DELETE", "/api/admin/categories/" + cat.id);
          S.categories = d.categorias;
          paintCategories();
          toast("✔ Categoría eliminada");
        } catch (ex) { toast("⚠️ " + ex.message); }
      };
    });
  }

  function categoryModal(c) {
    const isNew = !c;
    const m = openModal(`
      <div class="a-modal__card" style="max-width:500px" role="dialog" aria-modal="true">
        <div class="a-modal__head">
          <h2>${isNew ? "Nueva categoría" : "Editar categoría"}</h2>
          <button class="x" data-close type="button">✕</button>
        </div>
        <form class="a-modal__body a-form" id="catForm">
          <div class="a-msg a-msg--err a-hidden" id="cErr"></div>
          <label>Nombre de la categoría *
            <input id="cName" type="text" maxlength="40" placeholder="Ej: Aceitunas" value="${c ? esc(c.nombre) : ""}" required>
          </label>
          <label>Emoji o icono
            <input id="cIcon" type="text" maxlength="10" placeholder="Ej: 🫒" value="${c ? esc(c.icon || "") : ""}">
          </label>
          <label>Descripción corta (opcional)
            <textarea id="cDesc" rows="2" maxlength="120" placeholder="Descripción de la categoría">${c ? esc(c.desc || "") : ""}</textarea>
          </label>
        </form>
        <div class="a-modal__foot">
          <span></span>
          <div class="right">
            <button class="btn btn--plain" data-close type="button">Cancelar</button>
            <button class="btn" id="cSave" type="button">Guardar categoría</button>
          </div>
        </div>
      </div>`);

    $$("[data-close]", m).forEach(b => b.onclick = closeModal);

    $("#cSave", m).onclick = async () => {
      const nombre = $("#cName", m).value.trim();
      if (!nombre) { $("#cErr", m).textContent = "Escribí el nombre."; $("#cErr", m).classList.remove("a-hidden"); return; }
      const icon = $("#cIcon", m).value.trim() || "🏷️";
      const desc = $("#cDesc", m).value.trim();

      const btn = $("#cSave", m);
      btn.disabled = true;
      try {
        if (isNew) {
          const d = await api("POST", "/api/admin/categories", { nombre, icon, desc });
          S.categories = d.categorias;
          toast("✔ Categoría creada");
        } else {
          const d = await api("PUT", "/api/admin/categories/" + c.id, { nombre, icon, desc });
          S.categories = d.categorias;
          toast("✔ Categoría actualizada");
        }
        closeModal();
        paintCategories();
      } catch (ex) {
        $("#cErr", m).textContent = ex.message;
        $("#cErr", m).classList.remove("a-hidden");
        btn.disabled = false;
      }
    };
  }

  /* =========================================================
     3. PESTAÑA: COMBOS Y PROMOCIONES (Requisito 4 y 8)
     ========================================================= */
  function viewCombos() {
    const v = $("#view");
    v.innerHTML = `
      <div class="a-intro">
        <b>Combos en portada:</b> Los combos aparecen primero en la tienda con un diseño destacado. Podés ordenar su posición con las flechas ▲ y ▼, editar qué productos incluyen, precios y promociones.
      </div>
      <div class="a-bar">
        <h2 class="a-title" style="margin:0;font-size:1.4rem">Combos y Promociones</h2>
        <button class="btn" id="newComboBtn" type="button" style="margin-left:auto">＋ Agregar combo nuevo</button>
      </div>
      <div class="a-combo-list" id="comboList"></div>`;

    paintCombos();
    $("#newComboBtn").onclick = () => comboModal(null);
  }

  function paintCombos() {
    const box = $("#comboList");
    if (!box) return;
    if (!S.combos.length) {
      box.innerHTML = '<div class="a-empty">No hay combos cargados. ¡Agregá el primero para destacarlo en la tienda!</div>';
      return;
    }

    box.innerHTML = S.combos.map((c, idx) => {
      const img = c.img || (c.imagenes && c.imagenes[0]) || "assets/hero-productos.webp";
      return `
        <article class="a-combo-row" data-id="${esc(c.id)}">
          <div class="a-combo-order">
            <button class="a-btn-arrow" data-up="${idx}" type="button" ${idx === 0 ? "disabled" : ""} title="Subir orden">▲</button>
            <button class="a-btn-arrow" data-down="${idx}" type="button" ${idx === S.combos.length - 1 ? "disabled" : ""} title="Bajar orden">▼</button>
          </div>
          <div class="thumb"><img src="${esc(mediaUrl(img))}" alt=""></div>
          <div class="a-combo-info">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <b>${esc(c.nombre)}</b>
              ${c.etiqueta ? `<span class="a-chip" style="background:var(--brown);color:var(--cream);border-color:var(--brown)">${esc(c.etiqueta)}</span>` : ""}
              ${c.descuento > 0 ? `<span class="a-chip" style="background:#FFE3DA;color:#8A2410">-${c.descuento}% OFF</span>` : ""}
              ${c.activo ? "" : '<span class="a-chip a-chip--off">Oculto</span>'}
            </div>
            <div style="margin-top:4px;font-size:.9rem">
              ${c.precioAnterior ? `<span style="text-decoration:line-through;color:var(--muted);margin-right:6px">${fmtMoney(c.precioAnterior)}</span>` : ""}
              <b style="color:var(--brown);font-size:1.1rem">${fmtMoney(c.precio)}</b>
            </div>
            ${c.incluye && c.incluye.length ? `<div class="a-hint" style="margin-top:4px">Incluye: ${c.incluye.map(esc).join(" · ")}</div>` : ""}
          </div>
          <div class="acts" style="display:flex;gap:8px">
            <button class="btn btn--sm btn--plain" data-edit-combo="${esc(c.id)}" type="button">✏️ Editar</button>
            <button class="btn btn--sm btn--danger" data-del-combo="${esc(c.id)}" type="button">🗑️</button>
          </div>
        </article>`;
    }).join("");

    // Reordenar
    $$("[data-up]", box).forEach(b => {
      b.onclick = async () => {
        const i = Number(b.dataset.up);
        if (i <= 0) return;
        const temp = S.combos[i];
        S.combos[i] = S.combos[i - 1];
        S.combos[i - 1] = temp;
        await saveComboOrder();
      };
    });
    $$("[data-down]", box).forEach(b => {
      b.onclick = async () => {
        const i = Number(b.dataset.down);
        if (i >= S.combos.length - 1) return;
        const temp = S.combos[i];
        S.combos[i] = S.combos[i + 1];
        S.combos[i + 1] = temp;
        await saveComboOrder();
      };
    });

    $$("[data-edit-combo]", box).forEach(b => {
      b.onclick = () => {
        const c = S.combos.find(x => x.id === b.dataset.editCombo);
        if (c) comboModal(c);
      };
    });

    $$("[data-del-combo]", box).forEach(b => {
      b.onclick = async () => {
        const c = S.combos.find(x => x.id === b.dataset.delCombo);
        if (!c) return;
        if (!(await confirmBox("¿Eliminar este combo?", `Vas a eliminar <b>${esc(c.nombre)}</b>.`, "Sí, eliminar", true))) return;
        try {
          const d = await api("DELETE", "/api/admin/combos/" + c.id);
          S.combos = d.combos;
          paintCombos();
          toast("✔ Combo eliminado");
        } catch (ex) { toast("⚠️ " + ex.message); }
      };
    });
  }

  async function saveComboOrder() {
    try {
      const ids = S.combos.map(c => c.id);
      const d = await api("POST", "/api/admin/combos/reorder", { ids });
      S.combos = d.combos;
      paintCombos();
      toast("✔ Orden actualizado");
    } catch (e) { toast("⚠️ " + e.message); }
  }

  function comboModal(c) {
    const isNew = !c;
    let pendingImg = null;
    let removeImg = false;

    const m = openModal(`
      <div class="a-modal__card" role="dialog" aria-modal="true">
        <div class="a-modal__head">
          <h2>${isNew ? "Agregar combo nuevo" : "Editar combo"}</h2>
          <button class="x" data-close type="button">✕</button>
        </div>
        <form class="a-modal__body a-form" id="comboForm">
          <div class="a-msg a-msg--err a-hidden" id="cbErr"></div>

          <div class="a-field">
            <label for="cbName">Nombre del combo *</label>
            <input id="cbName" type="text" maxlength="60" placeholder="Ej: Combo Degustación Mendoza" value="${c ? esc(c.nombre) : ""}" required>
          </div>

          <div class="a-two">
            <div class="a-field">
              <label for="cbTag">Etiqueta destacada <small class="a-hint">(opcional)</small></label>
              <input id="cbTag" type="text" maxlength="30" placeholder="Ej: MÁS ELEGIDO, OFERTA" value="${c ? esc(c.etiqueta || "") : ""}">
            </div>
            <div class="a-field">
              <label for="cbDiscount">Descuento (%) <small class="a-hint">(opcional)</small></label>
              <input id="cbDiscount" type="number" min="0" max="99" placeholder="Ej: 20" value="${c && c.descuento ? esc(c.descuento) : ""}">
            </div>
          </div>

          <div class="a-field">
            <label for="cbDesc">Descripción</label>
            <textarea id="cbDesc" rows="2" maxlength="180" placeholder="Descripción de la propuesta">${c ? esc(c.descripcion || "") : ""}</textarea>
          </div>

          <div class="a-field">
            <label for="cbItems">Qué incluye el combo <small class="a-hint">(1 ítem por línea)</small></label>
            <textarea id="cbItems" rows="4" placeholder="1 Aceite de Oliva 500 ml&#10;1 Aceitunas Verdes 500 g&#10;1 Miel Pura 500 g">${c && c.incluye ? esc(c.incluye.join("\n")) : ""}</textarea>
          </div>

          <div class="a-two">
            <div class="a-field">
              <label for="cbPrice">Precio final de venta ($) *</label>
              <input id="cbPrice" type="number" min="0" placeholder="Ej: 18500" value="${c ? esc(c.precio) : ""}" required>
            </div>
            <div class="a-field">
              <label for="cbPriceOrig">Precio anterior tachado ($) <small class="a-hint">(opcional)</small></label>
              <input id="cbPriceOrig" type="number" min="0" placeholder="Ej: 22000" value="${c && c.precioAnterior ? esc(c.precioAnterior) : ""}">
            </div>
          </div>

          <div class="a-field">
            <label>Foto del combo</label>
            <div class="a-photo">
              <div class="a-photo__prev" id="cbPrev"></div>
              <div class="a-photo__btns">
                <button class="btn btn--sm" type="button" id="cbPick">📷 Elegir foto</button>
                <button class="btn btn--sm btn--plain" type="button" id="cbRemove">Quitar foto</button>
                <input type="file" id="cbFile" accept="image/*" hidden>
              </div>
            </div>
          </div>

          <label class="a-switch">
            <input type="checkbox" id="cbActive"${!c || c.activo ? " checked" : ""}>
            <span class="track"></span> Mostrar combo en la tienda
          </label>
        </form>

        <div class="a-modal__foot">
          <span></span>
          <div class="right">
            <button class="btn btn--plain" data-close type="button">Cancelar</button>
            <button class="btn" id="cbSave" type="button">Guardar combo</button>
          </div>
        </div>
      </div>`);

    const paintCbPhoto = () => {
      const src = pendingImg || (!removeImg && c && c.img) || null;
      $("#cbPrev", m).innerHTML = src ? `<img src="${esc(mediaUrl(src))}" alt="">` : "Sin foto específica<br>(usa general)";
      $("#cbRemove", m).classList.toggle("a-hidden", !src);
    };
    paintCbPhoto();

    $$("[data-close]", m).forEach(b => b.onclick = closeModal);
    $("#cbPick", m).onclick = () => $("#cbFile", m).click();
    $("#cbFile", m).onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        pendingImg = await processImage(file);
        removeImg = false;
        paintCbPhoto();
      } catch (ex) {
        $("#cbErr", m).textContent = ex.message;
        $("#cbErr", m).classList.remove("a-hidden");
      }
      e.target.value = "";
    };
    $("#cbRemove", m).onclick = () => { pendingImg = null; removeImg = true; paintCbPhoto(); };

    $("#cbSave", m).onclick = async () => {
      const nombre = $("#cbName", m).value.trim();
      const precio = Number($("#cbPrice", m).value);
      if (!nombre) { $("#cbErr", m).textContent = "Escribí el nombre del combo."; $("#cbErr", m).classList.remove("a-hidden"); return; }
      if (!precio || precio <= 0) { $("#cbErr", m).textContent = "Ingresá un precio válido."; $("#cbErr", m).classList.remove("a-hidden"); return; }

      const incluye = $("#cbItems", m).value.split("\n").map(s => s.trim()).filter(Boolean);
      const precioAnterior = $("#cbPriceOrig", m).value ? Number($("#cbPriceOrig", m).value) : null;
      const descuento = $("#cbDiscount", m).value ? Number($("#cbDiscount", m).value) : 0;
      const etiqueta = $("#cbTag", m).value.trim();
      const descripcion = $("#cbDesc", m).value.trim();
      const activo = $("#cbActive", m).checked;

      const btn = $("#cbSave", m);
      btn.disabled = true;

      try {
        let img = removeImg ? null : (c ? c.img : null);
        if (pendingImg) {
          const up = await api("POST", "/api/admin/upload", { dataUrl: pendingImg });
          img = up.url;
        }

        const body = {
          nombre,
          etiqueta,
          descripcion,
          incluye,
          precio,
          precioAnterior,
          descuento,
          img,
          activo
        };

        if (isNew) {
          const d = await api("POST", "/api/admin/combos", body);
          S.combos = d.combos;
          toast("✔ Combo creado");
        } else {
          const d = await api("PUT", "/api/admin/combos/" + c.id, body);
          S.combos = d.combos;
          toast("✔ Combo actualizado");
        }
        closeModal();
        paintCombos();
      } catch (ex) {
        $("#cbErr", m).textContent = ex.message;
        $("#cbErr", m).classList.remove("a-hidden");
        btn.disabled = false;
      }
    };
  }

  /* =========================================================
     4. PESTAÑA: SUBIR O BAJAR PRECIOS MASIVAMENTE
     ========================================================= */
  function viewAdjust() {
    $("#view").innerHTML = `
      <div class="a-intro"><b>Ajuste masivo de precios:</b> Cambiá todos los precios de una sola vez con un porcentaje. Primero ves la vista previa y recién después lo aplicás.</div>
      <div class="a-card">
        <h3>1 · Elegí el cambio</h3>
        <div class="a-grid3 a-form">
          <div class="a-field"><label for="adjDir">¿Subir o bajar?</label><select id="adjDir"><option value="1">Subir precios</option><option value="-1">Bajar precios</option></select></div>
          <div class="a-field"><label for="adjPct">Porcentaje (%)</label><input id="adjPct" type="number" min="0.1" max="500" step="0.1" inputmode="decimal" placeholder="Ej: 10"></div>
          <div class="a-field"><label for="adjScope">¿Qué precios?</label><select id="adjScope"><option value="all">Todos los precios</option><option value="min">Solo minorista</option><option value="may">Solo mayorista</option></select></div>
          <div class="a-field"><label for="adjRound">Redondear a</label><select id="adjRound"><option value="0">No redondear</option><option value="10" selected>Múltiplos de $10</option><option value="50">Múltiplos de $50</option><option value="100">Múltiplos de $100</option></select></div>
        </div>
      </div>
      <div class="a-card">
        <h3>2 · Vista previa</h3>
        <div id="adjPreview"><div class="a-hint">Escribí un porcentaje para ver la vista previa.</div></div>
        <div><button class="btn" id="adjApply" type="button" disabled>Aplicar el cambio</button></div>
      </div>`;

    const calc = () => {
      const pct = parseFloat($("#adjPct").value) * Number($("#adjDir").value), scope = $("#adjScope").value, rt = Number($("#adjRound").value);
      const out = [];
      if (Number.isFinite(pct) && pct !== 0) {
        S.products.forEach(p => {
          const { min, may } = sizesOf(p);
          Object.keys(p.precio || {}).forEach(s => {
            const isMin = min.includes(s), isMay = may.includes(s);
            if ((scope === "min" && !isMin) || (scope === "may" && !isMay)) return;
            out.push({ nombre: p.nombre, size: s, antes: p.precio[s], despues: adjustPrice(p.precio[s], pct, rt) });
          });
        });
      }
      return { pct, scope, rt, out };
    };

    const paint = () => {
      const { pct, out } = calc(), box = $("#adjPreview"), btn = $("#adjApply");
      if (!Number.isFinite(pct) || pct === 0) { box.innerHTML = '<div class="a-hint">Escribí un porcentaje para ver la vista previa.</div>'; btn.disabled = true; return; }
      if (!out.length) { box.innerHTML = '<div class="a-msg a-msg--info">No hay precios cargados para cambiar.</div>'; btn.disabled = true; return; }
      box.innerHTML = `
        <div class="a-scroll">
          <table class="a-table">
            <thead><tr><th>Producto</th><th>Presentación</th><th>Antes</th><th>Después</th></tr></thead>
            <tbody>${out.map(r => `<tr><td>${esc(r.nombre)}</td><td>${esc(r.size)}</td><td>${fmtMoney(r.antes)}</td><td class="${r.despues >= r.antes ? "up" : "down"}">${fmtMoney(r.despues)}</td></tr>`).join("")}</tbody>
          </table>
        </div>
        <p class="a-hint" style="margin:8px 0 0">Se van a cambiar ${out.length} precios.</p>`;
      btn.disabled = false;
    };

    ["adjDir", "adjPct", "adjScope", "adjRound"].forEach(id => $("#" + id).addEventListener("input", paint));

    $("#adjApply").onclick = async () => {
      const { pct, scope, rt, out } = calc();
      if (!(await confirmBox("¿Aplicar el cambio?", `Vas a ${pct > 0 ? "subir" : "bajar"} <b>${out.length} precios</b> un <b>${Math.abs(pct)}%</b>.`, "Sí, aplicar", false))) return;
      try {
        const d = await api("POST", "/api/admin/prices/adjust", { percent: pct, scope, roundTo: rt });
        S.products = d.productos;
        toast(`✔ Listo: se actualizaron ${d.changed} precios`);
        $("#adjPct").value = "";
        paint();
      } catch (ex) { toast("⚠️ " + ex.message); }
    };
  }

  /* =========================================================
     5. PESTAÑA: PERSONAS CON ACCESO
     ========================================================= */
  async function viewAccess() {
    const v = $("#view");
    v.innerHTML = '<div class="a-empty">Cargando…</div>';
    try {
      S.users = (await api("GET", "/api/admin/users")).usuarios;
      S.log = (await api("GET", "/api/admin/log")).items;
    } catch (e) {
      v.innerHTML = `<div class="a-msg a-msg--err">${esc(e.message)}</div>`;
      return;
    }

    v.innerHTML = `
      <div class="a-intro"><b>Solo vos decidís quién puede entrar:</b> Las personas que agregues van a poder cambiar precios, productos y combos.</div>
      <div class="a-card">
        <h3>Personas con acceso</h3>
        <div class="a-users">${S.users.map(u => `
          <div class="a-user-row">
            <div>
              <div class="who">👤 ${esc(u.usuario)} ${u.rol === "owner" ? '<span class="a-chip">Dueño/a</span>' : '<span class="a-chip">Editor</span>'}</div>
              <small>${u.ultimoIngreso ? "Último ingreso: " + when(u.ultimoIngreso) : "Todavía no ingresó"}</small>
            </div>
            <div class="acts">
              <button class="btn btn--sm btn--plain" data-reset="${esc(u.usuario)}" type="button">Nueva contraseña</button>
              ${u.rol === "owner" ? "" : `<button class="btn btn--sm btn--danger" data-del="${esc(u.usuario)}" type="button">Quitar acceso</button>`}
            </div>
          </div>`).join("")}</div>
      </div>
      <div class="a-card">
        <h3>Dar acceso a una persona nueva</h3>
        <form class="a-form" id="userForm" autocomplete="off">
          <div class="a-msg a-msg--err a-hidden" id="uErr" role="alert"></div>
          <div class="a-msg a-msg--ok a-hidden" id="uOk"></div>
          <div class="a-grid3">
            <div class="a-field"><label for="uName">Usuario</label><input id="uName" type="text" placeholder="Ej: maria" autocapitalize="none" spellcheck="false" required></div>
            <div class="a-field"><label for="uPass">Contraseña temporal</label><span class="a-pw"><input id="uPass" type="text" placeholder="Mínimo 8 caracteres" required><button type="button" id="uGen">Crear una</button></span></div>
          </div>
          <div><button class="btn" type="submit">Dar acceso</button></div>
        </form>
      </div>
      <div class="a-card">
        <h3>Actividad reciente</h3>
        ${S.log.length ? `<ul class="a-log">${S.log.map(l => `<li><time>${when(l.t)}</time><b>${esc(l.u)}</b> ${esc(ACTIONS[l.a] || l.a)}${l.d ? " <i>" + esc(l.d) + "</i>" : ""}</li>`).join("")}</ul>` : '<div class="a-hint">Todavía no hay actividad.</div>'}
      </div>`;

    $("#uGen").onclick = () => { $("#uPass").value = pwGen(); };
    $("#userForm").onsubmit = async (e) => {
      e.preventDefault();
      const err = $("#uErr"), ok = $("#uOk");
      err.classList.add("a-hidden");
      ok.classList.add("a-hidden");
      const usuario = $("#uName").value.trim().toLowerCase(), password = $("#uPass").value;
      try {
        await api("POST", "/api/admin/users", { usuario, password });
        await viewAccess();
        const o = $("#uOk");
        o.innerHTML = `✔ Listo. Pasale a <b>${esc(usuario)}</b> estos datos:<br>Usuario: <b>${esc(usuario)}</b> · Contraseña temporal: <b>${esc(password)}</b>`;
        o.classList.remove("a-hidden");
      } catch (ex) {
        err.textContent = ex.message;
        err.classList.remove("a-hidden");
      }
    };

    $$("[data-del]").forEach(b => b.onclick = async () => {
      const name = b.dataset.del;
      if (!(await confirmBox("¿Quitar el acceso?", `<b>${esc(name)}</b> ya no va a poder entrar al panel.`, "Sí, quitar acceso", true))) return;
      try {
        await api("DELETE", "/api/admin/users/" + encodeURIComponent(name));
        toast("Acceso quitado");
        viewAccess();
      } catch (ex) { toast("⚠️ " + ex.message); }
    });

    $$("[data-reset]").forEach(b => b.onclick = () => resetModal(b.dataset.reset));
  }

  function resetModal(name) {
    const m = openModal(`
      <div class="a-modal__card" style="max-width:480px" role="dialog" aria-modal="true">
        <div class="a-modal__head"><h2>Nueva contraseña</h2></div>
        <form class="a-modal__body a-form" id="rForm" autocomplete="off">
          <p style="margin:0;font-weight:600">Elegí una contraseña temporal para <b>${esc(name)}</b>.</p>
          <div class="a-msg a-msg--err a-hidden" id="rErr"></div>
          <span class="a-pw"><input id="rPass" type="text" placeholder="Mínimo 8 caracteres" required><button type="button" id="rGen">Crear una</button></span>
        </form>
        <div class="a-modal__foot"><span></span>
          <div class="right">
            <button class="btn btn--plain" data-no type="button">Cancelar</button>
            <button class="btn" id="rSave" type="button">Guardar</button>
          </div>
        </div>
      </div>`);
    $("#rGen", m).onclick = () => { $("#rPass", m).value = pwGen(); };
    $("[data-no]", m).onclick = closeModal;
    $("#rSave", m).onclick = async () => {
      const pw = $("#rPass", m).value;
      try {
        await api("POST", `/api/admin/users/${encodeURIComponent(name)}/password`, { password: pw });
        closeModal();
        toast(`✔ Contraseña de ${name} actualizada: ${pw}`);
      } catch (ex) {
        const e = $("#rErr", m);
        e.textContent = ex.message;
        e.classList.remove("a-hidden");
      }
    };
  }

  /* =========================================================
     6. PESTAÑA: MI CUENTA
     ========================================================= */
  function viewAccount() {
    $("#view").innerHTML = `
      <div class="a-card" style="max-width:520px">
        <h3>Cambiar mi contraseña</h3>
        ${passwordForm("pwForm")}
      </div>`;
    bindPasswordForm("#pwForm", async () => { toast("✔ Contraseña cambiada correctamente"); });
    $("#pwForm label:first-of-type").firstChild.textContent = "Contraseña actual";
  }

  /* ---------- Inicio ---------- */
  boot();
})();
