/* =========================================================
   LA TOSCANA SL — lógica del catálogo y del pedido por WhatsApp
   ========================================================= */
(function () {
  "use strict";
  const D = window.LT;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
    let PRODUCTS = D.productos;            // se reemplaza con los del servidor si está disponible
  const fmt = (n) => "$ " + Number(n).toLocaleString("es-AR", Number.isInteger(Number(n)) ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const priceOf = (p, size) => (p.precio && p.precio[size] != null && p.precio[size] !== "") ? Number(p.precio[size]) : null;

  /* ---------- Ilustraciones de productos (planas, sin contorno) ---------- */
  let uid = 0;
  const wrap = (inner) => `<svg viewBox="0 0 120 120" role="img" aria-hidden="true">${inner}</svg>`;
  const ALM = (fill, line) => `<path d="M0 -82 C36 -52 54 -10 47 31 C43 63 22 77 0 77 C-22 77 -43 63 -47 31 C-54 -10 -36 -52 0 -82Z" fill="${fill}"/>
      <path d="M0 -82 C36 -52 54 -10 47 31 C43 63 22 77 0 77 C30 50 30 -30 0 -82Z" fill="#000" opacity=".08"/>
      <g fill="none" stroke="${line}" stroke-width="5" stroke-linecap="round" opacity=".55"><path d="M-17 -28 C-24 2 -22 30 -13 52"/><path d="M17 -28 C24 2 22 30 13 52"/><path d="M0 -58 L0 -22"/></g>`;
  const PIS = `<path d="M-30 -68 Q0 -50 30 -68 C54 -40 58 0 51 30 C46 65 26 77 0 77 C-26 77 -46 65 -51 30 C-58 0 -54 -40 -30 -68Z" fill="#E6D6AE"/>
      <path d="M30 -68 C54 -40 58 0 51 30 C46 65 26 77 0 77 C30 50 36 -20 30 -68Z" fill="#000" opacity=".07"/>
      <path d="M-6 -54 L8 -54 C15 -12 13 24 4 54 C-7 40 -12 0 -6 -54Z" fill="#7E9A35"/>`;
  const PEA = (id) => `<defs><clipPath id="${id}"><ellipse cx="0" cy="-38" rx="37" ry="46"/><ellipse cx="0" cy="38" rx="37" ry="46"/></clipPath></defs>
      <g fill="#E3B677"><ellipse cx="0" cy="-38" rx="37" ry="46"/><ellipse cx="0" cy="38" rx="37" ry="46"/></g>
      <g clip-path="url(#${id})"><rect x="8" y="-90" width="40" height="180" fill="#000" opacity=".07"/><g stroke="#C4904E" stroke-width="4" fill="none" opacity=".7">${[-60,-30,0,30,60].map(k=>`<path d="M${-90+k} -100 L${90+k} 100"/><path d="M${90+k} -100 L${-90+k} 100"/>`).join("")}</g></g>`;
  const ICONS = {
    almendra: () => wrap(`<g transform="translate(60 62) rotate(24) scale(.6)">${ALM("#D49A5C", "#8F5A2A")}</g>`),
    pistacho: () => wrap(`<g transform="translate(60 62) rotate(-18) scale(.64)">${PIS}</g>`),
    mani: () => wrap(`<g transform="translate(60 60) rotate(-32) scale(.56)">${PEA("pc" + (++uid))}</g>`),
    nuez: () => wrap(`<path d="M60 18 C100 18 106 62 87 93 C77 108 43 108 33 93 C14 62 20 18 60 18Z" fill="#C8975F"/>
      <path d="M60 18 C100 18 106 62 87 93 C77 108 60 108 60 108 C74 80 76 40 60 18Z" fill="#000" opacity=".08"/>
      <path d="M60 22 C51 46 69 66 60 104" fill="none" stroke="#8C5E2E" stroke-width="3.5" stroke-linecap="round"/>
      <g fill="none" stroke="#8C5E2E" stroke-width="3" stroke-linecap="round" opacity=".6"><path d="M38 44 Q50 52 44 70"/><path d="M82 44 Q70 52 76 70"/><path d="M36 76 Q46 82 46 92"/><path d="M84 76 Q74 82 74 92"/></g>`),
    avellana: () => wrap(`<ellipse cx="60" cy="72" rx="34" ry="36" fill="#A9622B"/>
      <path d="M60 36 C86 36 94 56 94 72 C94 92 80 108 60 108 C76 92 80 56 60 36Z" fill="#000" opacity=".1"/>
      <ellipse cx="47" cy="70" rx="7" ry="13" fill="#fff" opacity=".22" transform="rotate(-14 47 70)"/>
      <path d="M24 58 C24 30 96 30 96 58 C84 52 36 52 24 58Z" fill="#8B5226"/>
      <path d="M60 32 L60 18" stroke="#6E3F1B" stroke-width="5" stroke-linecap="round"/>`),
    caju: () => wrap(`<path d="M28 82 C16 44 44 16 84 28 C100 34 98 54 78 54 C64 54 62 68 58 80 C52 100 34 104 28 82Z" fill="#EACB98"/>
      <path d="M84 28 C100 34 98 54 78 54 C64 54 62 68 58 80 C52 100 34 104 28 82 C50 92 52 50 84 28Z" fill="#000" opacity=".07"/>
      <path d="M48 34 C36 46 34 62 38 78" fill="none" stroke="#C9A066" stroke-width="3" stroke-linecap="round" opacity=".7"/>`),
    pasas: () => wrap(`<g fill="#5E2B2B">
      <ellipse cx="42" cy="60" rx="19" ry="25" transform="rotate(-24 42 60)"/><ellipse cx="80" cy="54" rx="18" ry="24" transform="rotate(22 80 54)"/>
      <ellipse cx="62" cy="90" rx="22" ry="17" transform="rotate(-8 62 90)"/></g>
      <g fill="none" stroke="#3E1A1A" stroke-width="2.5" stroke-linecap="round" opacity=".6"><path d="M34 52 q6 6 2 14"/><path d="M48 54 q-4 8 2 16"/><path d="M74 44 q6 6 2 14"/><path d="M86 48 q-2 8 4 14"/><path d="M52 88 q8 4 14 0"/></g>
      <g fill="#fff" opacity=".28"><ellipse cx="36" cy="48" rx="3.2" ry="5.6" transform="rotate(-24 36 48)"/><ellipse cx="84" cy="42" rx="3.2" ry="5.4" transform="rotate(22 84 42)"/><ellipse cx="52" cy="84" rx="5" ry="3" /></g>`),
    mix: () => { const id = "mc" + (++uid); return wrap(`
      <g transform="translate(36 72) rotate(-28) scale(.4)">${ALM("#D49A5C", "#8F5A2A")}</g>
      <g transform="translate(86 70) rotate(26) scale(.4)">${PIS}</g>
      <g transform="translate(60 40) rotate(12) scale(.36)">${PEA(id)}</g>
      <g transform="translate(62 96) rotate(-10)"><ellipse rx="10" ry="7.5" fill="#5E2B2B"/></g>`); }
  };
  const BG = { cream: "#F6EBDC", lime: "#EDEFD9", orange: "#FBE6CF" };
  const CAT = { secos: "Frutos secos", deshidratados: "Deshidratados", mixes: "Mix" };

  /* ---------- Mosaico del inicio ---------- */
  function renderHero() {
    const tiles = [["almendra", "Almendras", BG.cream], ["pistacho", "Pistachos", BG.lime], ["nuez", "Nueces", BG.lime], ["caju", "Castañas de cajú", BG.cream]];
    $("#heroArt").innerHTML = tiles.map(([ic, name, c]) => `<div class="tile" style="--c:${c}">${ICONS[ic]()}<span>${name}</span></div>`).join("")
      + `<div class="hero__note"><i>%</i><span><b>Precios mayoristas</b>bultos de 3 a 10 kg</span></div>`;
  }

  /* ---------- Presentaciones mayoristas ---------- */
  function renderBags() {
    const items = [
      { kg: 3, type: "Mix", t: "Mix surtido", p: "Variedad lista para revender." },
      { kg: 5, type: "Mix", t: "Mix surtido", p: "Más rendimiento para tu comercio." },
      { kg: 7, type: "Bulto cerrado", t: "Un solo producto", p: "Sellado de origen." },
      { kg: 10, type: "Bulto cerrado", t: "Un solo producto", p: "El formato más conveniente." }
    ];
    $("#bags").innerHTML = items.map(i => `<article class="bag"><div class="bag__kg">${i.kg}<small>kg</small></div><span class="bag__type">${i.type}</span><h3>${i.t}</h3><p>${i.p}</p></article>`).join("");
  }

  /* ---------- Utilidades ---------- */
  const waLink = (text) => `https://wa.me/${D.whatsapp}?text=${encodeURIComponent(text)}`;
  const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  let toastT;
  function toast(msg) {
    const t = $("#toast"); t.textContent = msg; t.classList.add("show");
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), 2200);
  }

  /* ---------- Estado ---------- */
  const state = { mode: "min", cat: "todos", q: "" };
  const ui = {};                       // tamaño y cantidad elegidos por tarjeta
  let cart = [];
  try { cart = JSON.parse(localStorage.getItem("lt_cart_v1")) || []; } catch (e) { cart = []; }
  const saveCart = () => { try { localStorage.setItem("lt_cart_v1", JSON.stringify(cart)); } catch (e) {} };

  const norm = (s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const sizesFor = (p) => state.mode === "min" ? D.minorista : (p.may || D.mayoristaBulto);

  /* ---------- Catálogo ---------- */
  function renderPresNote() {
    $("#presNote").innerHTML = state.mode === "min"
      ? "<b>Minorista:</b> bolsas de 250 g, 500 g y 1 kg."
      : "<b>Mayorista:</b> mixes de 3 kg y 5 kg, y bultos cerrados de 7 kg y 10 kg.";
  }

  function renderGrid() {
    const q = norm(state.q.trim());
    const list = PRODUCTS.filter(p =>
      (state.cat === "todos" || p.cat === state.cat) &&
      (!q || norm(p.nombre).includes(q) || norm(p.desc || "").includes(q)));
    $("#empty").hidden = list.length > 0;
    $("#grid").innerHTML = list.map((p, i) => {
      const key = p.id + "|" + state.mode;
      const sizes = sizesFor(p);
      const st = ui[key] || (ui[key] = { size: sizes[0], qty: 1 });
      const pr = priceOf(p, st.size);
      const price = pr != null ? `<strong>${fmt(pr)}</strong>` : "Consultar precio";
      return `<article class="card" data-id="${p.id}" style="animation-delay:${Math.min(i, 8) * 40}ms">
        <div class="card__art" style="--c:${BG[p.bg] || BG.cream}">
          <span class="card__tag">${state.mode === "min" ? CAT[p.cat] : "Mayorista"}</span>
          ${p.img ? `<img class="card__img" src="${esc(p.img)}" alt="${esc(p.nombre)}" loading="lazy">` : (ICONS[p.icon] || ICONS.mix)()}
        </div>
        <div class="card__body">
          <h3>${esc(p.nombre)}</h3>
          ${p.desc ? `<p>${esc(p.desc)}</p>` : ""}
          <div class="sizes" role="group" aria-label="Presentación de ${esc(p.nombre)}">
            ${sizes.map(s => `<button type="button" class="size${s.length > 7 ? ' size--wide' : ''}" data-size="${esc(s)}" aria-pressed="${s === st.size}">${esc(s)}</button>`).join("")}
          </div>
          <div class="price" data-price>${price}</div>
          <div class="buy">
            <div class="qty" role="group" aria-label="Cantidad">
              <button type="button" data-q="-1" aria-label="Menos">−</button><output>${st.qty}</output><button type="button" data-q="1" aria-label="Más">+</button>
            </div>
            <button type="button" class="btn" data-add>Agregar</button>
          </div>
        </div>
      </article>`;
    }).join("");
  }

  $("#grid").addEventListener("click", (e) => {
    const card = e.target.closest(".card"); if (!card) return;
    const p = PRODUCTS.find(x => x.id === card.dataset.id);
    const key = p.id + "|" + state.mode, st = ui[key];
    const size = e.target.closest(".size");
    if (size) {
      st.size = size.dataset.size;
      $$(".size", card).forEach(b => b.setAttribute("aria-pressed", b === size));
      const pr2 = priceOf(p, st.size);
      $("[data-price]", card).innerHTML = pr2 != null ? `<strong>${fmt(pr2)}</strong>` : "Consultar precio";
      return;
    }
    const q = e.target.closest("[data-q]");
    if (q) { st.qty = Math.min(99, Math.max(1, st.qty + Number(q.dataset.q))); $("output", card).textContent = st.qty; return; }
    if (e.target.closest("[data-add]")) {
      addToCart({ id: p.id, name: p.nombre, size: st.size, mode: state.mode, qty: st.qty, price: priceOf(p, st.size) });
      toast(`${st.qty} × ${p.nombre} (${st.size}) agregado`);
      st.qty = 1; $("output", card).textContent = 1;
    }
  });

  /* Filtros */
  $$(".mode__btn").forEach(b => b.addEventListener("click", () => setMode(b.dataset.mode)));
  function setMode(m) {
    state.mode = m;
    $$(".mode__btn").forEach(b => { const on = b.dataset.mode === m; b.classList.toggle("is-on", on); b.setAttribute("aria-selected", on); });
    renderPresNote(); renderGrid();
  }
  $("#chips").addEventListener("click", (e) => {
    const c = e.target.closest(".chip"); if (!c) return;
    state.cat = c.dataset.cat;
    $$(".chip").forEach(x => x.classList.toggle("is-on", x === c));
    renderGrid();
  });
  $("#search").addEventListener("input", (e) => { state.q = e.target.value; renderGrid(); });
  $("#goMay").addEventListener("click", () => {
    state.cat = "todos"; state.q = ""; $("#search").value = "";
    $$(".chip").forEach(x => x.classList.toggle("is-on", x.dataset.cat === "todos"));
    setMode("may");
    $("#catalogo").scrollIntoView({ behavior: "smooth" });
  });

  /* ---------- Combos ---------- */
  function renderCombos() {
    const box = $("#combosGrid");
    if (!D.combos.length) {
      box.innerHTML = `<div class="soon">
        <div>
          <span class="soon__tag">Próximamente</span>
          <h3>Estamos armando nuestros combos</h3>
          <p>Selecciones pensadas para regalar, compartir o tener siempre a mano. Mientras tanto, consultanos por los combos del momento.</p>
          <a class="btn btn--primary" data-wa="Hola La Toscana! Quiero saber qué combos tienen." href="#contacto">Consultar combos</a>
        </div>
        <img src="assets/ardilla.png" alt="" aria-hidden="true">
      </div>`;
      return;
    }
    box.innerHTML = D.combos.map(c => `<article class="combo">
      ${c.etiqueta ? `<span class="combo__tag">${esc(c.etiqueta)}</span>` : ""}
      <h3>${esc(c.nombre)}</h3>
      ${c.descripcion ? `<p>${esc(c.descripcion)}</p>` : ""}
      ${c.incluye ? `<ul>${c.incluye.map(i => `<li>${esc(i)}</li>`).join("")}</ul>` : ""}
      ${c.precio ? `<div class="combo__price">${esc(c.precio)}</div>` : ""}
      <button class="btn" type="button" data-combo="${esc(c.nombre)}">Agregar combo</button>
    </article>`).join("");
    $$("[data-combo]", box).forEach(b => b.addEventListener("click", () => {
      addToCart({ id: "combo-" + b.dataset.combo, name: "Combo " + b.dataset.combo.replace(/^Combo\s+/i, ""), size: "Combo", mode: "min", qty: 1 });
      toast("Combo agregado");
    }));
  }

  /* ---------- Carrito ---------- */
  const drawer = $("#drawer"), overlay = $("#overlay");
  function openCart() {
    drawer.classList.add("is-open"); drawer.setAttribute("aria-hidden", "false");
    overlay.hidden = false; document.body.style.overflow = "hidden";
    setTimeout(() => $("#closeCart").focus(), 50);
  }
  function closeCart() {
    drawer.classList.remove("is-open"); drawer.setAttribute("aria-hidden", "true");
    overlay.hidden = true; document.body.style.overflow = "";
  }
  $("#openCart").addEventListener("click", openCart);
  $("#closeCart").addEventListener("click", closeCart);
  overlay.addEventListener("click", closeCart);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeCart(); });

  function addToCart(item) {
    const k = (i) => [i.id, i.mode, i.size].join("|");
    const found = cart.find(i => k(i) === k(item));
    if (found) found.qty = Math.min(99, found.qty + item.qty); else cart.push({ ...item });
    saveCart(); renderCart();
    const b = $("#cartCount"); b.classList.remove("bump"); void b.offsetWidth; b.classList.add("bump");
  }

  function renderCart() {
    const total = cart.reduce((n, i) => n + i.qty, 0);
    $("#cartCount").textContent = total; $("#cartTotal").textContent = total;
    $("#cartEmpty").hidden = cart.length > 0;
    $("#orderForm").hidden = cart.length === 0;
    $("#sendOrder").disabled = cart.length === 0;
    const priced = cart.length && cart.every(i => i.price != null);
    $("#cartEst").hidden = !priced;
    if (priced) $("#cartEstVal").textContent = fmt(cart.reduce((s, i) => s + i.price * i.qty, 0));
    $("#cartList").innerHTML = cart.map((i, idx) => `<li class="cart-item">
      <div><b>${esc(i.name)}</b><small>${esc(i.size)} · ${i.mode === "min" ? "Minorista" : "Mayorista"}${i.price != null ? " · " + fmt(i.price) : ""}</small></div>
      <div class="qty"><button type="button" data-c="${idx}" data-d="-1" aria-label="Menos">−</button><output>${i.qty}</output><button type="button" data-c="${idx}" data-d="1" aria-label="Más">+</button></div>
      <button type="button" class="cart-item__rm" data-rm="${idx}">Quitar</button>
    </li>`).join("");
  }
  $("#cartList").addEventListener("click", (e) => {
    const c = e.target.closest("[data-c]"), r = e.target.closest("[data-rm]");
    if (c) { const it = cart[+c.dataset.c]; it.qty = Math.min(99, it.qty + Number(c.dataset.d)); if (it.qty < 1) cart.splice(+c.dataset.c, 1); }
    else if (r) cart.splice(+r.dataset.rm, 1);
    else return;
    saveCart(); renderCart();
  });
  $("#clearCart").addEventListener("click", () => { cart = []; saveCart(); renderCart(); });

  $("#sendOrder").addEventListener("click", () => {
    if (!cart.length) { toast("Sumá al menos un producto"); return; }
    const line = (i) => `• ${i.qty} × ${i.name} – ${i.size}` + (i.price != null ? ` (${fmt(i.price)} c/u)` : "");
    const min = cart.filter(i => i.mode === "min"), may = cart.filter(i => i.mode === "may");
    let msg = "¡Hola La Toscana! 👋 Quiero hacer este pedido:\n";
    if (min.length) msg += "\n*MINORISTA*\n" + min.map(line).join("\n") + "\n";
    if (may.length) msg += "\n*MAYORISTA*\n" + may.map(line).join("\n") + "\n";
    if (cart.every(i => i.price != null)) msg += "\n*Total estimado:* " + fmt(cart.reduce((s, i) => s + i.price * i.qty, 0)) + "\n";
    msg += "\n*Entrega:* " + $("#fDelivery").value;
    const city = $("#fCity").value.trim(), name = $("#fName").value.trim(), notes = $("#fNotes").value.trim();
    if (city) msg += "\n*Localidad:* " + city;
    if (name) msg += "\n*Nombre:* " + name;
    if (notes) msg += "\n*Aclaraciones:* " + notes;
    msg += "\n\n¿Me confirman precios y disponibilidad? ¡Gracias!";
    window.open(waLink(msg), "_blank", "noopener");
  });

  /* ---------- FAQ / contacto / enlaces ---------- */
  function renderFaq() {
    $("#faqList").innerHTML = D.faq.map((f, i) => `<details${i === 0 ? " open" : ""}><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join("");
  }
  function wireLinks() {
    $$("[data-wa]").forEach(a => { a.href = waLink(a.dataset.wa); a.target = "_blank"; a.rel = "noopener"; });
    const defaultMsg = "Hola La Toscana! Quiero hacer una consulta.";
    $("#fab").href = waLink(defaultMsg);
    $("#waCard").href = waLink(defaultMsg); $("#waText").textContent = D.whatsappVisible;
    $("#igCard").href = D.instagram; $("#igText").textContent = D.instagramUser;
    $("#fbCard").href = D.facebook;
    $("#mapsLink").href = D.mapsLink;
    $("#mapFrame").src = D.mapsEmbed;
    $("#year").textContent = new Date().getFullYear();
  }

  /* ---------- Menú móvil ---------- */
  const burger = $("#burger"), nav = $("#nav");
  burger.addEventListener("click", () => { const o = nav.classList.toggle("is-open"); burger.setAttribute("aria-expanded", o); });
  $$("a", nav).forEach(a => a.addEventListener("click", () => { nav.classList.remove("is-open"); burger.setAttribute("aria-expanded", false); }));

  /* ---------- Inicio ---------- */
  renderHero(); renderBags(); renderCombos(); renderPresNote(); renderGrid(); renderCart(); renderFaq(); wireLinks();

  /* Productos y precios desde el servidor (los que carga el panel de administración).
     Si la página se abre sin servidor, se usan los de js/data.js. */
  fetch("/api/catalog", { cache: "no-store" })
    .then(r => r.ok ? r.json() : Promise.reject())
    .then(j => { if (j && Array.isArray(j.productos)) { PRODUCTS = j.productos; renderGrid(); } })
    .catch(() => {});
})();
