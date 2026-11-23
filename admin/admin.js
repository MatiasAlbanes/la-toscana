/* =========================================================
   Panel de administración — La Toscana SL
   ========================================================= */
(function () {
  "use strict";
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const app = $("#app");

  const CAT = { secos: "Frutos secos", deshidratados: "Deshidratados", mixes: "Mixes" };
  const CAT_EMOJI = { secos: "🥜", deshidratados: "🍇", mixes: "🥣" };
  const ACTIONS = {
    "login": "ingresó al panel", "login-fallido": "tuvo un intento de ingreso fallido",
    "producto-nuevo": "agregó el producto", "producto-editado": "editó el producto", "producto-eliminado": "eliminó el producto",
    "precios-editados": "actualizó precios de", "precios-ajustados": "ajustó los precios:",
    "acceso-agregado": "dio acceso a", "acceso-quitado": "quitó el acceso a", "cambio-contraseña": "cambió su contraseña",
    "contraseña-restablecida": "restableció la contraseña de"
  };

  const S = { me: null, products: [], config: null, tab: "productos", q: "", dirty: new Map(), users: [], log: [] };

  /* ---------- Comunicación con el servidor ---------- */
  async function api(method, url, body) {
    let r;
    try {
      r = await fetch(url, { method, credentials: "same-origin", headers: { "Content-Type": "application/json", "X-Requested-With": "fetch" }, body: body ? JSON.stringify(body) : undefined });
    } catch (e) { throw new Error("No hay conexión con el servidor. Revisá tu internet e intentá de nuevo."); }
    let j = {}; try { j = await r.json(); } catch (e) {}
    if (!r.ok) {
      const err = new Error(j.error || "Ocurrió un error. Probá de nuevo."); err.status = r.status;
      if (r.status === 401 && S.me && url !== "/api/login") { S.me = null; showLogin("Tu sesión venció. Ingresá de nuevo."); }
      throw err;
    }
    return j;
  }
  let toastT;
  function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), 2600); }

  /* ---------- Utilidades ---------- */
  const fmtNum = (n) => Number(n).toLocaleString("es-AR", Number.isInteger(Number(n)) ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtMoney = (n) => "$ " + fmtNum(n);
  function parseNum(s) {
    s = String(s == null ? "" : s).replace(/[^\d,]/g, "").replace(",", ".");
    if (!s || s === ".") return null;
    const n = Number(s); return Number.isFinite(n) ? n : null;
  }
  const sizesOf = (p) => ({ min: S.config.minorista, may: p.may || S.config.mayoristaBulto });
  const pwGen = () => { const al = "abcdefghjkmnpqrstuvwxyz23456789"; let s = ""; const a = new Uint32Array(10); crypto.getRandomValues(a); a.forEach(v => s += al[v % al.length]); return s; };
  const when = (iso) => { const d = new Date(iso); return d.toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit" }) + " " + d.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" }); };
  function adjustPrice(n, pct, roundTo) { let v = n * (1 + pct / 100); v = roundTo > 1 ? Math.round(v / roundTo) * roundTo : Math.round(v * 100) / 100; return Math.max(0, v); }

  function processImage(file) {
    return new Promise((resolve, reject) => {
      if (!file || !/^image\//.test(file.type)) return reject(new Error("Elegí un archivo de imagen (JPG o PNG)."));
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = () => {
        const max = 900; let w = img.naturalWidth, h = img.naturalHeight; const k = Math.min(1, max / Math.max(w, h));
        w = Math.round(w * k); h = Math.round(h * k);
        const c = document.createElement("canvas"); c.width = w; c.height = h;
        const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, w, h); x.drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url); resolve(c.toDataURL("image/jpeg", 0.86));
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("No pudimos leer esa imagen. Probá con otra (JPG o PNG).")); };
      img.src = url;
    });
  }

  /* ---------- Ventanas (modal) ---------- */
  function openModal(html) {
    closeModal();
    const m = document.createElement("div"); m.className = "a-modal"; m.id = "modal"; m.innerHTML = html;
    document.body.appendChild(m); document.body.style.overflow = "hidden";
    m.addEventListener("mousedown", (e) => { if (e.target === m) closeModal(); });
    return m;
  }
  function closeModal() { const m = $("#modal"); if (m) m.remove(); document.body.style.overflow = ""; }
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeModal(); });
  function confirmBox(title, text, okLabel, danger) {
    return new Promise((resolve) => {
      const m = openModal(`<div class="a-modal__card" style="max-width:480px" role="dialog" aria-modal="true">
        <div class="a-modal__head"><h2>${esc(title)}</h2></div>
        <div class="a-modal__body"><p style="margin:0;font-weight:600">${text}</p></div>
        <div class="a-modal__foot"><span></span><div class="right">
          <button class="btn btn--plain" data-no type="button">Cancelar</button>
          <button class="btn ${danger ? "btn--danger" : ""}" data-yes type="button">${esc(okLabel)}</button></div></div></div>`);
      $("[data-no]", m).onclick = () => { closeModal(); resolve(false); };
      $("[data-yes]", m).onclick = () => { closeModal(); resolve(true); };
    });
  }

  /* =========================================================
     LOGIN
     ========================================================= */
  function showLogin(message) {
    closeModal(); S.dirty.clear();
    app.innerHTML = `<div class="a-login"><div class="a-login__card">
      <img class="logo" src="../assets/ardilla.png" alt="">
      <h1>Panel de<br>administración</h1>
      <p class="sub">La Toscana SL · Solo personas autorizadas</p>
      <form class="a-form" id="loginForm" autocomplete="on">
        <div class="a-msg a-msg--err a-hidden" id="loginErr" role="alert"></div>
        ${message ? `<div class="a-msg a-msg--info">${esc(message)}</div>` : ""}
        <label>Usuario<input type="text" id="lUser" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required></label>
        <label>Contraseña<span class="a-pw"><input type="password" id="lPass" name="password" autocomplete="current-password" required><button type="button" data-toggle="#lPass">Mostrar</button></span></label>
        <button class="btn" type="submit" id="lBtn">Ingresar</button>
      </form>
      <a class="a-back" href="/">← Volver a la tienda</a>
    </div></div>`;
    $("#lUser").focus();
    $("[data-toggle]").onclick = togglePw;
    $("#loginForm").onsubmit = async (e) => {
      e.preventDefault(); const btn = $("#lBtn"), err = $("#loginErr");
      btn.disabled = true; btn.textContent = "Ingresando…"; err.classList.add("a-hidden");
      try {
        S.me = await api("POST", "/api/login", { usuario: $("#lUser").value, password: $("#lPass").value });
        await boot();
      } catch (ex) { err.textContent = ex.message; err.classList.remove("a-hidden"); btn.disabled = false; btn.textContent = "Ingresar"; $("#lPass").select(); }
    };
  }
  function togglePw(e) {
    const btn = e.currentTarget, inp = $(btn.dataset.toggle);
    const show = inp.type === "password"; inp.type = show ? "text" : "password"; btn.textContent = show ? "Ocultar" : "Mostrar";
  }

  /* ---------- Cambio obligatorio de contraseña ---------- */
  function showForceChange() {
    app.innerHTML = `<div class="a-login"><div class="a-login__card">
      <img class="logo" src="../assets/mani.png" alt="" style="width:90px;margin-top:-52px">
      <h1>Elegí tu<br>contraseña</h1>
      <p class="sub">Hola <b>${esc(S.me.usuario)}</b>. Por seguridad, cambiá la contraseña temporal por una tuya.</p>
      ${passwordForm("forceForm", true)}
    </div></div>`;
    bindPasswordForm("#forceForm", async () => { S.me.mustChange = false; await boot(); toast("✔ Contraseña cambiada. ¡Listo!"); });
  }
  function passwordForm(id, withCancel) {
    return `<form class="a-form" id="${id}" autocomplete="off">
      <div class="a-msg a-msg--err a-hidden" role="alert"></div>
      <label>Contraseña actual (la temporal)<span class="a-pw"><input type="password" name="actual" autocomplete="current-password" required><button type="button" data-toggle="#${id} [name=actual]">Mostrar</button></span></label>
      <label>Contraseña nueva <small class="a-hint">(mínimo 8 caracteres)</small><span class="a-pw"><input type="password" name="nueva" autocomplete="new-password" minlength="8" required><button type="button" data-toggle="#${id} [name=nueva]">Mostrar</button></span></label>
      <label>Repetí la contraseña nueva<input type="password" name="repetir" autocomplete="new-password" minlength="8" required></label>
      <button class="btn" type="submit">Guardar contraseña</button></form>`;
  }
  function bindPasswordForm(sel, onOk) {
    const f = $(sel); $$("[data-toggle]", f).forEach(b => b.onclick = togglePw);
    f.onsubmit = async (e) => {
      e.preventDefault(); const err = $(".a-msg", f); err.classList.add("a-hidden");
      const d = Object.fromEntries(new FormData(f));
      if (d.nueva !== d.repetir) { err.textContent = "Las dos contraseñas nuevas no coinciden."; err.classList.remove("a-hidden"); return; }
      const btn = $("button[type=submit]", f); btn.disabled = true;
      try { await api("POST", "/api/account/password", { actual: d.actual, nueva: d.nueva }); f.reset(); await onOk(); }
      catch (ex) { err.textContent = ex.message; err.classList.remove("a-hidden"); }
      btn.disabled = false;
    };
  }

  /* =========================================================
     PANEL
     ========================================================= */
  async function boot() {
    if (!S.me) { try { S.me = await api("GET", "/api/me"); } catch (e) { return showLogin(); } }
    if (S.me.mustChange) return showForceChange();
    try { const d = await api("GET", "/api/admin/products"); S.products = d.productos; S.config = d.config; }
    catch (e) { return showLogin(e.message); }
    renderShell();
  }

  function renderShell() {
    const owner = S.me.rol === "owner";
    app.innerHTML = `
      <header class="a-head"><div class="a-head__in">
        <a class="brand" href="/admin/"><img src="../assets/sello.png" alt=""></a>
        <div class="a-head__title">Panel de control<small>La Toscana SL</small></div>
        <div class="a-head__right">
          <span class="a-user">👤 ${esc(S.me.usuario)}</span>
          <a class="btn btn--sm btn--plain" href="/" target="_blank" rel="noopener">Ver tienda ↗</a>
          <button class="btn btn--sm btn--plain" id="logout" type="button">Salir</button>
        </div>
      </div></header>
      <nav class="a-tabs" role="tablist" aria-label="Secciones">
        <button class="a-tab" role="tab" data-tab="productos">📦 Productos y precios</button>
        <button class="a-tab" role="tab" data-tab="ajuste">📈 Subir o bajar precios</button>
        ${owner ? '<button class="a-tab" role="tab" data-tab="accesos">👥 Personas con acceso</button>' : ""}
        <button class="a-tab" role="tab" data-tab="cuenta">🔑 Mi cuenta</button>
      </nav>
      <main class="a-main" id="view"></main>
      <div class="a-savebar" id="saveBar" role="region" aria-label="Cambios sin guardar">
        <span id="saveTxt"></span>
        <div class="btns"><button class="btn btn--sm btn--plain" id="discard" type="button">Descartar</button><button class="btn btn--sm btn--lime" id="saveAll" type="button">Guardar cambios</button></div>
      </div>`;
    $("#logout").onclick = async () => {
      if (S.dirty.size && !(await confirmBox("Hay cambios sin guardar", "Si salís ahora, vas a perder los cambios de precios que no guardaste.", "Salir igual", true))) return;
      try { await api("POST", "/api/logout"); } catch (e) {} S.me = null; showLogin("Cerraste sesión. ¡Hasta pronto!");
    };
    $$(".a-tab").forEach(b => b.onclick = () => goTab(b.dataset.tab));
    $("#discard").onclick = () => { S.dirty.clear(); renderView(); updateBar(); };
    $("#saveAll").onclick = saveDirty;
    goTab(S.tab);
  }

  async function goTab(tab) {
    if (S.dirty.size && tab !== "productos" && !(await confirmBox("Hay cambios sin guardar", "Tenés precios modificados que todavía no guardaste. ¿Querés salir de esta pantalla y perderlos?", "Salir y perder", true))) return;
    if (tab !== "productos") { S.dirty.clear(); updateBar(); }
    S.tab = tab;
    $$(".a-tab").forEach(b => b.setAttribute("aria-selected", b.dataset.tab === tab));
    renderView();
  }
  function renderView() {
    ({ productos: viewProducts, ajuste: viewAdjust, accesos: viewAccess, cuenta: viewAccount })[S.tab]();
  }

  /* ---------- Barra de "cambios sin guardar" ---------- */
  function updateBar() {
    const bar = $("#saveBar"); if (!bar) return;
    const n = S.dirty.size;
    $("#saveTxt").textContent = n === 1 ? "✏️ Cambiaste los precios de 1 producto" : `✏️ Cambiaste los precios de ${n} productos`;
    bar.classList.toggle("show", n > 0);
  }
  window.addEventListener("beforeunload", (e) => { if (S.dirty.size) { e.preventDefault(); e.returnValue = ""; } });

  async function saveDirty() {
    const updates = [...S.dirty].map(([id, precio]) => ({ id, precio }));
    const btn = $("#saveAll"); btn.disabled = true; btn.textContent = "Guardando…";
    try {
      const d = await api("POST", "/api/admin/prices", { updates });
      S.products = d.productos; S.dirty.clear(); renderView(); updateBar(); toast("✔ Precios guardados. Ya se ven en la tienda.");
    } catch (e) { toast("⚠ " + e.message); }
    btn.disabled = false; btn.textContent = "Guardar cambios";
  }

  /* =========================================================
     PESTAÑA: PRODUCTOS Y PRECIOS
     ========================================================= */
  function priceInputs(p, kind, values) {
    const sizes = sizesOf(p)[kind];
    return sizes.map(s => `<label class="a-price">${esc(s)}<span class="a-input"><i>$</i><input type="text" inputmode="numeric" data-size="${esc(s)}" value="${values[s] != null ? esc(fmtNum(values[s])) : ""}" placeholder="Sin precio"></span></label>`).join("");
  }
  function rowHTML(p) {
    const vals = S.dirty.get(p.id) || p.precio || {};
    const thumb = p.img ? `<img src="${esc(p.img)}" alt="">` : (CAT_EMOJI[p.cat] || "🥜");
    return `<article class="a-row${S.dirty.has(p.id) ? " is-dirty" : ""}${p.activo ? "" : " is-off"}" data-id="${esc(p.id)}">
      <div class="a-thumb">${thumb}</div>
      <div>
        <div class="a-name"><b>${esc(p.nombre)}</b><span class="a-chip">${esc(CAT[p.cat] || p.cat)}</span>${p.activo ? "" : '<span class="a-chip a-chip--off">Oculto en la tienda</span>'}</div>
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
      <div class="a-intro"><b>¿Cómo se usa?</b> Escribí el precio en cada casilla y tocá <b>“Guardar cambios”</b> (aparece abajo). Si dejás una casilla vacía, la tienda muestra <b>“Consultar precio”</b>. Para cambiar la foto o el nombre, tocá <b>“Editar producto”</b>.</div>
      <div class="a-bar">
        <label class="search"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="m20 20-4-4" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg><input id="aSearch" type="search" placeholder="Buscar producto…" value="${esc(S.q)}" aria-label="Buscar producto" autocomplete="off"></label>
        <button class="btn" id="newProd" type="button">＋ Agregar producto nuevo</button>
      </div>
      <div class="a-list" id="aList"></div>`;
    paintList();
    $("#aSearch").oninput = (e) => { S.q = e.target.value; paintList(); };
    $("#newProd").onclick = () => productModal(null);
    updateBar();
  }
  const norm = (s) => String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  function paintList() {
    const q = norm(S.q.trim());
    const list = S.products.filter(p => !q || norm(p.nombre).includes(q));
    const box = $("#aList");
    box.innerHTML = list.length ? list.map(rowHTML).join("") : `<div class="a-empty">${S.products.length ? "No encontramos ese producto." : "Todavía no hay productos. ¡Agregá el primero con el botón de arriba!"}</div>`;
  }
  // Escritura de precios (delegación)
  document.addEventListener("input", (e) => {
    const inp = e.target.closest(".a-row .a-input input"); if (!inp) return;
    const row = inp.closest(".a-row"), id = row.dataset.id, p = S.products.find(x => x.id === id);
    const cur = {}; $$(".a-input input", row).forEach(i => { const n = parseNum(i.value); if (n != null) cur[i.dataset.size] = n; });
    const same = JSON.stringify(sortObj(cur)) === JSON.stringify(sortObj(p.precio || {}));
    if (same) S.dirty.delete(id); else S.dirty.set(id, cur);
    row.classList.toggle("is-dirty", !same); updateBar();
  });
  document.addEventListener("focusout", (e) => {
    const inp = e.target.closest && e.target.closest(".a-input input"); if (!inp) return;
    const n = parseNum(inp.value); inp.value = n == null ? "" : fmtNum(n);
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.closest(".a-row .a-input input")) { e.preventDefault(); e.target.blur(); } });
  function sortObj(o) { return Object.keys(o).sort().reduce((r, k) => (r[k] = o[k], r), {}); }
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-edit]"); if (!b) return;
    const p = S.products.find(x => x.id === b.closest(".a-row").dataset.id); if (p) productModal(p);
  });

  /* ---------- Ventana: producto nuevo / editar ---------- */
  function productModal(p) {
    const isNew = !p;
    const f = { nombre: p ? p.nombre : "", desc: p ? p.desc : "", cat: p ? p.cat : "secos", tipo: p && p.may ? "mix" : "bulto", activo: p ? p.activo : true,
      img: p ? p.img : null, pending: null, removeImg: false, precio: Object.assign({}, p ? p.precio : {}) };
    const draft = () => ({ may: f.tipo === "mix" ? S.config.mayoristaMix : null });
    const m = openModal(`<div class="a-modal__card" role="dialog" aria-modal="true" aria-labelledby="mTitle">
      <div class="a-modal__head"><h2 id="mTitle">${isNew ? "Producto nuevo" : "Editar producto"}</h2><button class="x" data-close type="button" aria-label="Cerrar">✕</button></div>
      <form class="a-modal__body" id="pForm" novalidate>
        <div class="a-msg a-msg--err a-hidden" id="pErr" role="alert"></div>
        <div class="a-field"><label for="pName">Nombre del producto *</label><input id="pName" type="text" maxlength="60" placeholder="Ej: Almendras con cáscara" value="${esc(f.nombre)}"></div>
        <div class="a-field"><label for="pDesc">Descripción corta <small class="a-hint">(opcional)</small></label><textarea id="pDesc" rows="2" maxlength="140" placeholder="Ej: Ideales para picar o para tus recetas.">${esc(f.desc)}</textarea></div>
        <div class="a-two">
          <div class="a-field"><label for="pCat">Categoría</label><select id="pCat">${Object.keys(CAT).map(k => `<option value="${k}"${k === f.cat ? " selected" : ""}>${CAT[k]}</option>`).join("")}</select></div>
          <div class="a-field"><label>Venta mayorista</label>
            <div class="a-radio">
              <label><input type="radio" name="tipo" value="bulto"${f.tipo === "bulto" ? " checked" : ""}> Bulto cerrado 7 kg y 10 kg</label>
              <label><input type="radio" name="tipo" value="mix"${f.tipo === "mix" ? " checked" : ""}> Mix 3 kg y 5 kg</label>
            </div></div>
        </div>
        <div class="a-field"><label>Foto del producto</label>
          <div class="a-photo">
            <div class="a-photo__prev" id="pPrev"></div>
            <div class="a-photo__btns">
              <button class="btn btn--sm" type="button" id="pPick">📷 Elegir foto</button>
              <button class="btn btn--sm btn--plain" type="button" id="pRemove">Quitar foto</button>
              <input type="file" id="pFile" accept="image/*" hidden>
              <span class="a-hint">Se achica sola para que la tienda cargue rápido.</span>
            </div>
          </div></div>
        <div class="a-sec">Precios <span class="a-hint" style="text-transform:none;letter-spacing:0">(dejá vacío si querés que diga “Consultar precio”)</span></div>
        <div id="pPrices" class="a-prices"></div>
        <label class="a-switch"><input type="checkbox" id="pActive"${f.activo ? " checked" : ""}><span class="track"></span> Mostrar este producto en la tienda</label>
      </form>
      <div class="a-modal__foot">
        ${isNew ? "<span></span>" : '<button class="btn btn--sm btn--danger" id="pDelete" type="button">🗑 Eliminar</button>'}
        <div class="right"><button class="btn btn--plain" data-close type="button">Cancelar</button><button class="btn" id="pSave" type="button">${isNew ? "Agregar producto" : "Guardar cambios"}</button></div>
      </div></div>`);

    const paintPhoto = () => {
      const src = f.pending || (!f.removeImg && f.img) || null;
      $("#pPrev", m).innerHTML = src ? `<img src="${esc(src)}" alt="Vista previa">` : "Sin foto<br>(se usa un dibujo)";
      $("#pRemove", m).classList.toggle("a-hidden", !src);
    };
    const paintPrices = () => {
      const sizes = sizesOf(draft());
      $("#pPrices", m).innerHTML =
        `<div class="a-group"><span>Minorista</span><div class="a-group__in">${sizes.min.map(s => priceField(s)).join("")}</div></div>
         <div class="a-group"><span>Mayorista</span><div class="a-group__in">${sizes.may.map(s => priceField(s)).join("")}</div></div>`;
    };
    const priceField = (s) => `<label class="a-price">${esc(s)}<span class="a-input"><i>$</i><input type="text" inputmode="numeric" data-size="${esc(s)}" value="${f.precio[s] != null ? esc(fmtNum(f.precio[s])) : ""}" placeholder="Sin precio"></span></label>`;
    const readPrices = () => { $$("#pPrices input", m).forEach(i => { const n = parseNum(i.value); if (n == null) delete f.precio[i.dataset.size]; else f.precio[i.dataset.size] = n; }); };
    paintPhoto(); paintPrices();

    $$("[data-close]", m).forEach(b => b.onclick = closeModal);
    $$("input[name=tipo]", m).forEach(r => r.onchange = () => { readPrices(); f.tipo = r.value; paintPrices(); });
    $("#pPick", m).onclick = () => $("#pFile", m).click();
    $("#pFile", m).onchange = async (e) => {
      const file = e.target.files[0]; if (!file) return;
      try { f.pending = await processImage(file); f.removeImg = false; paintPhoto(); } catch (ex) { showErr(ex.message); }
      e.target.value = "";
    };
    $("#pRemove", m).onclick = () => { f.pending = null; f.removeImg = true; paintPhoto(); };
    const showErr = (t) => { const el = $("#pErr", m); el.textContent = t; el.classList.remove("a-hidden"); el.scrollIntoView({ block: "center", behavior: "smooth" }); };

    if (!isNew) $("#pDelete", m).onclick = async () => {
      if (!(await confirmBox("¿Eliminar este producto?", `Vas a eliminar <b>${esc(p.nombre)}</b> de la tienda. Esta acción no se puede deshacer.<br><br>Si solo querés sacarlo un tiempo, mejor desactivá <i>“Mostrar este producto en la tienda”</i>.`, "Sí, eliminar", true))) return;
      try { await api("DELETE", "/api/admin/products/" + p.id); S.products = S.products.filter(x => x.id !== p.id); S.dirty.delete(p.id); closeModal(); renderView(); updateBar(); toast("Producto eliminado"); }
      catch (ex) { showErr(ex.message); }
    };

    $("#pSave", m).onclick = async () => {
      readPrices();
      const nombre = $("#pName", m).value.trim();
      if (!nombre) { showErr("Escribí el nombre del producto."); $("#pName", m).focus(); return; }
      const btn = $("#pSave", m); btn.disabled = true; btn.textContent = "Guardando…";
      try {
        let img = f.removeImg ? null : f.img;
        if (f.pending) { const up = await api("POST", "/api/admin/upload", { dataUrl: f.pending }); img = up.url; }
        const body = { nombre, desc: $("#pDesc", m).value.trim(), cat: $("#pCat", m).value, tipo: f.tipo, activo: $("#pActive", m).checked, img, precio: f.precio };
        if (isNew) { const d = await api("POST", "/api/admin/products", body); S.products.push(d.producto); toast("✔ Producto agregado"); }
        else { const d = await api("PUT", "/api/admin/products/" + p.id, body); const i = S.products.findIndex(x => x.id === p.id); S.products[i] = d.producto; S.dirty.delete(p.id); toast("✔ Cambios guardados"); }
        closeModal(); renderView(); updateBar();
      } catch (ex) { showErr(ex.message); btn.disabled = false; btn.textContent = isNew ? "Agregar producto" : "Guardar cambios"; }
    };
    setTimeout(() => $("#pName", m).focus(), 50);
  }

  /* =========================================================
     PESTAÑA: SUBIR O BAJAR PRECIOS
     ========================================================= */
  function viewAdjust() {
    $("#view").innerHTML = `
      <div class="a-intro"><b>Ideal cuando suben los costos.</b> Cambiá todos los precios de una sola vez con un porcentaje. Primero ves cómo quedarían y recién después lo aplicás.</div>
      <div class="a-card">
        <h3>1 · Elegí el cambio</h3>
        <div class="a-grid3 a-form">
          <div class="a-field"><label for="adjDir">¿Subir o bajar?</label><select id="adjDir"><option value="1">Subir precios</option><option value="-1">Bajar precios</option></select></div>
          <div class="a-field"><label for="adjPct">Porcentaje (%)</label><input id="adjPct" type="number" min="0.1" max="500" step="0.1" inputmode="decimal" placeholder="Ej: 10"></div>
          <div class="a-field"><label for="adjScope">¿Qué precios?</label><select id="adjScope"><option value="all">Todos (minorista y mayorista)</option><option value="min">Solo minorista</option><option value="may">Solo mayorista</option></select></div>
          <div class="a-field"><label for="adjRound">Redondear a</label><select id="adjRound"><option value="0">No redondear</option><option value="10" selected>Múltiplos de $10</option><option value="50">Múltiplos de $50</option><option value="100">Múltiplos de $100</option></select></div>
        </div>
      </div>
      <div class="a-card">
        <h3>2 · Así quedarían los precios</h3>
        <div id="adjPreview"><div class="a-hint">Escribí un porcentaje para ver la vista previa.</div></div>
        <div><button class="btn" id="adjApply" type="button" disabled>Aplicar el cambio</button></div>
      </div>`;
    const calc = () => {
      const pct = parseFloat($("#adjPct").value) * Number($("#adjDir").value), scope = $("#adjScope").value, rt = Number($("#adjRound").value);
      const out = [];
      if (Number.isFinite(pct) && pct !== 0) S.products.forEach(p => Object.keys(p.precio || {}).forEach(s => {
        const isMin = S.config.minorista.includes(s); if ((scope === "min" && !isMin) || (scope === "may" && isMin)) return;
        out.push({ nombre: p.nombre, size: s, antes: p.precio[s], despues: adjustPrice(p.precio[s], pct, rt) });
      }));
      return { pct, scope, rt, out };
    };
    const paint = () => {
      const { pct, out } = calc(), box = $("#adjPreview"), btn = $("#adjApply");
      if (!Number.isFinite(pct) || pct === 0) { box.innerHTML = '<div class="a-hint">Escribí un porcentaje para ver la vista previa.</div>'; btn.disabled = true; return; }
      if (!out.length) { box.innerHTML = '<div class="a-msg a-msg--info">Todavía no hay precios cargados para cambiar. Cargalos primero en “Productos y precios”.</div>'; btn.disabled = true; return; }
      box.innerHTML = `<div class="a-scroll"><table class="a-table"><thead><tr><th>Producto</th><th>Presentación</th><th>Antes</th><th>Después</th></tr></thead><tbody>${out.map(r => `<tr><td>${esc(r.nombre)}</td><td>${esc(r.size)}</td><td>${fmtMoney(r.antes)}</td><td class="${r.despues >= r.antes ? "up" : "down"}">${fmtMoney(r.despues)}</td></tr>`).join("")}</tbody></table></div><p class="a-hint" style="margin:8px 0 0">Se van a cambiar ${out.length} precios.</p>`;
      btn.disabled = false;
    };
    ["adjDir", "adjPct", "adjScope", "adjRound"].forEach(id => $("#" + id).addEventListener("input", paint));
    $("#adjApply").onclick = async () => {
      const { pct, scope, rt, out } = calc();
      if (!(await confirmBox("¿Aplicar el cambio?", `Vas a ${pct > 0 ? "subir" : "bajar"} <b>${out.length} precios</b> un <b>${Math.abs(pct)}%</b>. Los clientes van a ver los precios nuevos enseguida.`, "Sí, aplicar", false))) return;
      try { const d = await api("POST", "/api/admin/prices/adjust", { percent: pct, scope, roundTo: rt }); S.products = d.productos; toast(`✔ Listo: se actualizaron ${d.changed} precios`); $("#adjPct").value = ""; paint(); }
      catch (ex) { toast("⚠ " + ex.message); }
    };
  }

  /* =========================================================
     PESTAÑA: PERSONAS CON ACCESO (solo dueña/o)
     ========================================================= */
  async function viewAccess() {
    const v = $("#view"); v.innerHTML = '<div class="a-empty">Cargando…</div>';
    try { S.users = (await api("GET", "/api/admin/users")).usuarios; S.log = (await api("GET", "/api/admin/log")).items; } catch (e) { v.innerHTML = `<div class="a-msg a-msg--err">${esc(e.message)}</div>`; return; }
    v.innerHTML = `
      <div class="a-intro"><b>Solo vos decidís quién puede entrar.</b> Las personas que agregues van a poder cambiar precios y productos, pero no pueden dar ni quitar accesos. Cuando entren por primera vez, el sistema les pide elegir su propia contraseña.</div>
      <div class="a-card"><h3>Personas con acceso</h3>
        <div class="a-users">${S.users.map(u => `<div class="a-user-row">
          <div><div class="who">👤 ${esc(u.usuario)} ${u.rol === "owner" ? '<span class="a-chip">Dueño/a</span>' : '<span class="a-chip">Puede editar</span>'}</div>
          <small>${u.ultimoIngreso ? "Último ingreso: " + when(u.ultimoIngreso) : "Todavía no ingresó"}</small></div>
          <div class="acts"><button class="btn btn--sm btn--plain" data-reset="${esc(u.usuario)}" type="button">Nueva contraseña</button>
          ${u.rol === "owner" ? "" : `<button class="btn btn--sm btn--danger" data-del="${esc(u.usuario)}" type="button">Quitar acceso</button>`}</div></div>`).join("")}</div></div>
      <div class="a-card"><h3>Dar acceso a una persona nueva</h3>
        <form class="a-form" id="userForm" autocomplete="off">
          <div class="a-msg a-msg--err a-hidden" id="uErr" role="alert"></div><div class="a-msg a-msg--ok a-hidden" id="uOk"></div>
          <div class="a-grid3">
            <div class="a-field"><label for="uName">Usuario <small class="a-hint">(sin espacios ni tildes)</small></label><input id="uName" type="text" placeholder="Ej: maria" autocapitalize="none" spellcheck="false" required></div>
            <div class="a-field"><label for="uPass">Contraseña temporal</label><span class="a-pw"><input id="uPass" type="text" placeholder="Mínimo 8 caracteres" required><button type="button" id="uGen">Crear una</button></span></div>
          </div>
          <div><button class="btn" type="submit">Dar acceso</button></div>
        </form></div>
      <div class="a-card"><h3>Actividad reciente</h3>
        ${S.log.length ? `<ul class="a-log">${S.log.map(l => `<li><time>${when(l.t)}</time><b>${esc(l.u)}</b> ${esc(ACTIONS[l.a] || l.a)}${l.d ? " <i>" + esc(l.d) + "</i>" : ""}</li>`).join("")}</ul>` : '<div class="a-hint">Todavía no hay actividad.</div>'}</div>`;

    $("#uGen").onclick = () => { $("#uPass").value = pwGen(); };
    $("#userForm").onsubmit = async (e) => {
      e.preventDefault(); const err = $("#uErr"), ok = $("#uOk"); err.classList.add("a-hidden"); ok.classList.add("a-hidden");
      const usuario = $("#uName").value.trim().toLowerCase(), password = $("#uPass").value;
      try { await api("POST", "/api/admin/users", { usuario, password });
        await viewAccess(); const o = $("#uOk"); o.innerHTML = `✔ Listo. Pasale a <b>${esc(usuario)}</b> estos datos:<br>Usuario: <b>${esc(usuario)}</b> · Contraseña temporal: <b>${esc(password)}</b><br><span class="a-hint">Al entrar por primera vez va a elegir su propia contraseña.</span>`; o.classList.remove("a-hidden");
      } catch (ex) { err.textContent = ex.message; err.classList.remove("a-hidden"); }
    };
    $$("[data-del]").forEach(b => b.onclick = async () => {
      const name = b.dataset.del;
      if (!(await confirmBox("¿Quitar el acceso?", `<b>${esc(name)}</b> ya no va a poder entrar al panel. Sus cambios anteriores se mantienen.`, "Sí, quitar acceso", true))) return;
      try { await api("DELETE", "/api/admin/users/" + encodeURIComponent(name)); toast("Acceso quitado"); viewAccess(); } catch (ex) { toast("⚠ " + ex.message); }
    });
    $$("[data-reset]").forEach(b => b.onclick = () => resetModal(b.dataset.reset));
  }
  function resetModal(name) {
    const m = openModal(`<div class="a-modal__card" style="max-width:480px" role="dialog" aria-modal="true">
      <div class="a-modal__head"><h2>Nueva contraseña</h2></div>
      <form class="a-modal__body a-form" id="rForm" autocomplete="off"><p style="margin:0;font-weight:600">Elegí una contraseña temporal para <b>${esc(name)}</b>. Al entrar va a tener que cambiarla.</p>
        <div class="a-msg a-msg--err a-hidden" id="rErr"></div>
        <span class="a-pw"><input id="rPass" type="text" placeholder="Mínimo 8 caracteres" required><button type="button" id="rGen">Crear una</button></span></form>
      <div class="a-modal__foot"><span></span><div class="right"><button class="btn btn--plain" data-no type="button">Cancelar</button><button class="btn" id="rSave" type="button">Guardar</button></div></div></div>`);
    $("#rGen", m).onclick = () => { $("#rPass", m).value = pwGen(); };
    $("[data-no]", m).onclick = closeModal;
    $("#rSave", m).onclick = async () => {
      const pw = $("#rPass", m).value;
      try { await api("POST", `/api/admin/users/${encodeURIComponent(name)}/password`, { password: pw }); closeModal(); toast(`✔ Contraseña de ${name} actualizada. Compartísela: ${pw}`); }
      catch (ex) { const e = $("#rErr", m); e.textContent = ex.message; e.classList.remove("a-hidden"); }
    };
  }

  /* =========================================================
     PESTAÑA: MI CUENTA
     ========================================================= */
  function viewAccount() {
    $("#view").innerHTML = `<div class="a-card" style="max-width:520px"><h3>Cambiar mi contraseña</h3>${passwordForm("pwForm")}</div>`;
    bindPasswordForm("#pwForm", async () => { toast("✔ Contraseña cambiada"); });
    $("#pwForm label:first-of-type").firstChild.textContent = "Contraseña actual";
  }

  /* ---------- Inicio ---------- */
  boot();
})();
