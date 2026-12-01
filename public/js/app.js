/* =========================================================
   LA TOSCANA SL — tienda y pedidos por WhatsApp
   Estética original 100% conservada + nuevas funcionalidades:
   1. Modal de detalle al hacer clic en fotografía (inspirado en FS)
   2. Unidades por bulto editables (unidadesBulto)
   3. Categorías (Aceitunas, Aceites, Mieles)
   4. Combos y promociones en primer lugar
   5. Foto principal de WhatsApp en el hero
   6. Carrusel individual para productos con 2+ fotos (con swipe táctil)
   7. Precios de oferta y porcentaje de descuento automático
   8. Aclaración de envíos a partir de $22.000
   ========================================================= */

(function () {
  "use strict";

  const D = window.LT || {};
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];

  let PRODUCTS = D.productos || [];
  let COMBOS = D.combos || [];
  let CATEGORIES = D.categorias || [
    { id: "aceitunas", nombre: "Aceitunas", icon: "🫒" },
    { id: "aceites", nombre: "Aceites", icon: "🫗" },
    { id: "mieles", nombre: "Mieles", icon: "🍯" }
  ];
  const ENVIO_MINIMO = D.envioMinimo || 22000;

  const fmt = (n) => "$ " + Number(n).toLocaleString("es-AR", Number.isInteger(Number(n)) ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function discountFor(p, mode = state.mode) {
    if (!p) return 0;
    const hasSep = p.descuentoMin !== undefined || p.descuentoMay !== undefined;
    const raw = hasSep ? (mode === "may" ? p.descuentoMay : p.descuentoMin) : p.descuento;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? Math.min(99, Math.round(n * 100) / 100) : 0;
  }

  function mayoristaUnitInfo(size, mode = state.mode) {
    if (mode !== "may" || !size) return { mult: 1, kind: null };
    const s = String(size);
    const kgMatch = s.match(/(\d+(?:[.,]\d+)?)\s*(?:kgs?|kilos?)\b/i);
    if (kgMatch) {
      const mult = Number(kgMatch[1].replace(",", "."));
      if (Number.isFinite(mult) && mult > 0) return { mult, kind: "kg" };
    }
    const udMatch = s.match(/(\d+)\s*(?:uds?|unid(?:ades)?|unidades?|u\.)\b/i);
    if (udMatch) {
      const mult = Number(udMatch[1]);
      if (Number.isFinite(mult) && mult > 0) return { mult, kind: "ud" };
    }
    return { mult: 1, kind: null };
  }

  function getProductPrices(p, size, mode = state.mode) {
    if (!p.precio || p.precio[size] == null || p.precio[size] === "") {
      return { orig: null, final: null, discount: 0, mult: 1, unitKind: null, cartOrig: null, cartPrice: null };
    }
    const orig = Number(p.precio[size]);
    const discount = discountFor(p, mode);
    const final = discount > 0 ? Math.round(orig * (1 - discount / 100)) : orig;
    const { mult, kind } = mayoristaUnitInfo(size, mode);
    const cartOrig = mult > 1 ? Math.round(orig * mult) : orig;
    const cartPrice = mult > 1 ? Math.round(final * mult) : final;
    return { orig, final, discount, mult, unitKind: kind, cartOrig, cartPrice };
  }

  function renderPriceHtml(prices, emptyText = "Consultar precio") {
    const { orig, final, discount, mult, unitKind, cartPrice } = prices;
    if (final == null) return emptyText;
    const main = discount > 0 && orig != null
      ? `<span class="price__old">${fmt(orig)}</span> <strong class="price--sale">${fmt(final)}</strong>`
      : `<strong>${fmt(final)}</strong>`;
    if (mult > 1 && cartPrice != null) {
      const unitSuffix = unitKind === "kg" ? " /kg" : " c/u";
      const totalLabel = unitKind === "kg" ? "Total bulto" : "Total pack";
      return `${main}${unitSuffix}<span style="display:block;font-size:.78rem;color:var(--muted);margin-top:2px">${totalLabel}: ${fmt(cartPrice)}</span>`;
    }
    return main;
  }

  /* ---------- Ilustraciones SVG fallback ---------- */
  const wrapSvg = (inner) => `<svg viewBox="0 0 120 120" role="img" aria-hidden="true" class="card__svg-fallback">${inner}</svg>`;
  const ICONS = {
    aceituna: () => wrapSvg(`<circle cx="60" cy="62" r="38" fill="#5F752B"/><ellipse cx="50" cy="50" rx="14" ry="24" fill="#7E9A35" transform="rotate(-25 50 50)"/><path d="M60 24 C62 16 70 12 76 10" stroke="#3D4E1B" stroke-width="4" stroke-linecap="round" fill="none"/>`),
    aceite: () => wrapSvg(`<path d="M48 20 L72 20 L72 32 L84 46 L84 96 C84 102 78 108 72 108 L48 108 C42 108 36 102 36 96 L36 46 L48 32 Z" fill="#E5AA38"/><path d="M46 54 L74 54 L74 98 L46 98 Z" fill="#D39222"/><rect x="52" y="14" width="16" height="8" rx="2" fill="#66301A"/>`),
    miel: () => wrapSvg(`<ellipse cx="60" cy="30" rx="30" ry="12" fill="#E08B1B"/><path d="M30 30 C30 70 34 98 60 98 C86 98 90 70 90 30 Z" fill="#F4B036"/><ellipse cx="60" cy="60" rx="18" ry="14" fill="#D87810"/><path d="M52 20 L68 20" stroke="#66301A" stroke-width="4" stroke-linecap="round"/>`),
    almendra: () => wrapSvg(`<path d="M60 20 C84 44 94 74 60 102 C26 74 36 44 60 20 Z" fill="#C8975F"/>`),
    default: () => wrapSvg(`<circle cx="60" cy="60" r="36" fill="#DDB88C"/>`)
  };
  const BG = { cream: "#F6EBDC", lime: "#EDEFD9", orange: "#FBE6CF" };

  /* ---------- Notificaciones Toast ---------- */
  let toastT;
  function toast(msg) {
    const t = $("#toast");
    if (!t) return;
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastT);
    toastT = setTimeout(() => t.classList.remove("show"), 2200);
  }

  /* ---------- Estado de la tienda ---------- */
  const state = { mode: "min", cat: "todos", q: "" };
  const ui = {};
  let cart = [];
  try { cart = JSON.parse(localStorage.getItem("lt_cart_v2")) || []; } catch (e) { cart = []; }
  const saveCart = () => { try { localStorage.setItem("lt_cart_v2", JSON.stringify(cart)); } catch (e) {} };

  const norm = (s) => String(s == null ? "" : s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

  /* Presentaciones configurables desde el panel */
  const OIL_OLIVE = ["aceites", "aceitunas"];
  const isOilOlive = (p) => !!p && OIL_OLIVE.includes(p.cat);
  const is250 = (s) => /^250\s*(g|gr|gramos)\.?$/i.test(String(s).trim());

  const minoristaFor = (p) => {
    let list = Array.isArray(p.tamanosMin) && p.tamanosMin.length
      ? p.tamanosMin.slice()
      : (D.minorista || ["250 g", "500 g", "1 kg"]).slice();
    // En aceites y aceitunas no se ofrece la presentación de 250 g.
    if (isOilOlive(p)) list = list.filter(s => !is250(s));
    return list.length ? list : ["500 g", "1 kg"];
  };

  const mayoristaFor = (p) => {
    if (Array.isArray(p.tamanosMay) && p.tamanosMay.length) return p.tamanosMay.slice();
    return p.may || D.mayoristaBulto || ["Bulto cerrado 7 kg", "Bulto cerrado 10 kg"];
  };

  const sizesFor = (p) => state.mode === "min" ? minoristaFor(p) : mayoristaFor(p);

  // Mínimo de unidades para comprar en mayorista (aceites y aceitunas: 6).
  const minMayUnits = (p, mode = state.mode) => {
    if (mode !== "may") return 1;
    const n = Number(p && p.minMayorista);
    if (Number.isFinite(n) && n > 1) return Math.floor(n);
    return isOilOlive(p) ? 6 : 1;
  };

  const minMayQty = (p, mode = state.mode, size = null) => {
    const units = minMayUnits(p, mode);
    if (units <= 1) return 1;
    const info = mayoristaUnitInfo(size, mode);
    if (info.kind === "ud" && info.mult > 1) return Math.max(1, Math.ceil(units / info.mult));
    return units;
  };

  // Foto distinta para mayorista cuando el panel la define.
  const imagesFor = (p) => {
    const own = p.imagenes && p.imagenes.length ? p.imagenes.slice() : (p.img ? [p.img] : []);
    const may = state.mode === "may" ? p.imgMay : null;
    if (may) return [may, ...own.filter(x => x !== may)];
    return own;
  };
  const catName = (catId) => {
    const found = CATEGORIES.find(c => c.id === catId);
    return found ? (found.icon ? found.icon + " " : "") + found.nombre : catId;
  };
  const catLabel = (catId) => {
    const found = CATEGORIES.find(c => c.id === catId);
    return found ? found.nombre : catId;
  };

  /* =========================================================
     1. COMBOS Y PROMOCIONES (PRIMERO)
     ========================================================= */
  function renderCombos() {
    const box = $("#combosGrid");
    if (!box) return;
    if (!COMBOS.length) {
      box.innerHTML = `<div class="soon">
        <div>
          <span class="soon__tag">Próximamente</span>
          <h3>Estamos armando nuestros combos especiales</h3>
          <p>Selecciones listas para llevar con aceitunas, aceites y mieles. Mientras tanto, consultanos por los combos del momento por WhatsApp.</p>
          <a class="btn btn--primary" data-wa="Hola La Toscana! Quiero saber qué combos tienen disponibles." href="#contacto">Consultar combos</a>
        </div>
      </div>`;
      return;
    }

    box.innerHTML = COMBOS.map(c => {
      const hasDiscount = (c.descuento && c.descuento > 0) || (c.precioAnterior && c.precioAnterior > c.precio);
      const discountPct = c.descuento || (c.precioAnterior ? Math.round((1 - c.precio / c.precioAnterior) * 100) : 0);
      const imgUrl = c.img || (c.imagenes && c.imagenes[0]);

      return `<article class="combo" data-combo-id="${esc(c.id)}">
        ${c.etiqueta ? `<span class="combo__tag">${esc(c.etiqueta)}</span>` : ""}
        ${imgUrl ? `<div class="combo__media"><img src="${esc(imgUrl)}" alt="${esc(c.nombre)}" loading="lazy"></div>` : ""}
        <h3>${esc(c.nombre)}</h3>
        ${c.descripcion ? `<p>${esc(c.descripcion)}</p>` : ""}
        ${c.incluye && c.incluye.length ? `<ul>${c.incluye.map(i => `<li>${esc(i)}</li>`).join("")}</ul>` : ""}
        <div class="combo__price">
          ${c.precioAnterior ? `<span class="price__old">${fmt(c.precioAnterior)}</span>` : ""}
          <strong class="${hasDiscount ? "price--sale" : ""}">${fmt(c.precio)}</strong>
          ${hasDiscount && discountPct > 0 ? ` <span class="sale-tag">-${discountPct}% OFF</span>` : ""}
        </div>
        <button class="btn" type="button" data-add-combo="${esc(c.id)}">Agregar combo</button>
      </article>`;
    }).join("");

    $$("[data-add-combo]", box).forEach(b => {
      b.onclick = () => {
        const combo = COMBOS.find(x => x.id === b.dataset.addCombo);
        if (!combo) return;
        addToCart({
          id: "combo-" + combo.id,
          name: combo.nombre,
          size: "Combo Promo",
          mode: "min",
          qty: 1,
          price: Number(combo.precio)
        });
        toast(`✔ ${combo.nombre} agregado`);
      };
    });
  }

  /* =========================================================
     2. CATEGORÍAS (Aceitunas, Aceites, Mieles)
     ========================================================= */
  function renderCategoryChips() {
    const chipsBox = $("#chips");
    if (!chipsBox) return;
    const items = [{ id: "todos", nombre: "Todos", icon: "" }, ...CATEGORIES];
    chipsBox.innerHTML = items.map(c => {
      const active = state.cat === c.id;
      const label = (c.icon ? c.icon + " " : "") + c.nombre;
      return `<button class="chip${active ? " is-on" : ""}" data-cat="${esc(c.id)}" type="button">${esc(label)}</button>`;
    }).join("");
  }

  /* =========================================================
     3. CATÁLOGO DE PRODUCTOS (GRILLA)
     ========================================================= */
  function renderPresNote() {
    const el = $("#presNote");
    if (!el) return;
    el.innerHTML = state.mode === "min"
      ? "<b>Minorista:</b> presentaciones por peso para tu mesa y cocina."
      : "<b>Mayorista:</b> bultos cerrados con precio por unidad. Aceites y aceitunas desde 6 unidades.";
  }

  function renderCardCarousel(images, alt) {
    if (!images || !images.length) return "";
    if (images.length === 1) {
      return `<img class="card__img" src="${esc(images[0])}" alt="${esc(alt)}" loading="lazy">`;
    }
    return `
      <div class="card-carousel" data-card-carousel>
        <div class="card-carousel__track">
          ${images.map(src => `<div class="card-carousel__slide"><img class="card__img" src="${esc(src)}" alt="${esc(alt)}" loading="lazy"></div>`).join("")}
        </div>
        <button class="card-carousel__nav card-carousel__nav--prev" type="button" aria-label="Foto anterior" data-c-prev>‹</button>
        <button class="card-carousel__nav card-carousel__nav--next" type="button" aria-label="Foto siguiente" data-c-next>›</button>
        <div class="card-carousel__dots">
          ${images.map((_, i) => `<span class="card-carousel__dot${i === 0 ? " is-active" : ""}" data-dot="${i}"></span>`).join("")}
        </div>
      </div>`;
  }

  function renderGrid() {
    const grid = $("#grid");
    if (!grid) return;
    const q = norm(state.q.trim());
    const list = PRODUCTS.filter(p =>
      (state.cat === "todos" || p.cat === state.cat) &&
      (!q || norm(p.nombre).includes(q) || norm(p.desc || "").includes(q))
    );

    const empty = $("#empty");
    if (empty) empty.hidden = list.length > 0;

    grid.innerHTML = list.map((p, i) => {
      const key = p.id + "|" + state.mode;
      const sizes = sizesFor(p);
      const st = ui[key] || (ui[key] = { size: sizes[0], qty: minMayQty(p, state.mode, sizes[0]) });
      if (!sizes.includes(st.size)) st.size = sizes[0];
      const minQ = minMayQty(p, state.mode, st.size);
      if (st.qty < minQ) st.qty = minQ;
      const prices = getProductPrices(p, st.size);
      const { discount } = prices;
      const priceHtml = renderPriceHtml(prices);

      const images = imagesFor(p);
      const mediaHtml = images.length
        ? renderCardCarousel(images, p.nombre)
        : (ICONS[p.icon] || ICONS[p.cat] || ICONS.default)();

      return `<article class="card" data-id="${esc(p.id)}" style="animation-delay:${Math.min(i, 8) * 40}ms">
        <div class="card__art" style="--c:${BG[p.bg] || BG.cream}">
          <div class="card__tags-wrap">
            <span class="card__tag">${state.mode === "min" ? esc(catLabel(p.cat)) : "Mayorista"}</span>
            ${discount > 0 ? `<span class="sale-tag">-${discount}% OFF</span>` : ""}
          </div>
          ${mediaHtml}
        </div>
        <div class="card__body">
          <h3>${esc(p.nombre)}</h3>
          ${p.desc ? `<p>${esc(p.desc)}</p>` : ""}
          <div class="sizes" role="group" aria-label="Presentaciones de ${esc(p.nombre)}">
            ${sizes.map(s => `<button type="button" class="size${s.length > 7 ? " size--wide" : ""}" data-size="${esc(s)}" aria-pressed="${s === st.size}">${esc(s)}</button>`).join("")}
          </div>
          ${minQ > 1 ? `<span class="card__min">Mínimo ${minQ} unidades en mayorista</span>` : ""}
          ${p.unidadesBulto ? `<span class="card__bulto">📦 ${esc(p.unidadesBulto)} unidades por bulto</span>` : ""}
          <div class="price" data-price>${priceHtml}</div>
          <div class="buy">
            <div class="qty" role="group" aria-label="Cantidad">
              <button type="button" data-q="-1" aria-label="Menos">−</button>
              <output>${st.qty}</output>
              <button type="button" data-q="1" aria-label="Más">+</button>
            </div>
            <button type="button" class="btn" data-add>Agregar</button>
          </div>
        </div>
      </article>`;
    }).join("");

    initCarousels(grid);
  }

  function initCarousels(container) {
    $$("[data-card-carousel]", container).forEach(car => {
      const track = $(".card-carousel__track", car);
      const slides = $$(".card-carousel__slide", car);
      const dots = $$(".card-carousel__dot", car);
      if (!track || slides.length <= 1) return;

      let cur = 0;
      const total = slides.length;

      function goTo(idx) {
        cur = (idx + total) % total;
        track.style.transform = `translateX(-${cur * 100}%)`;
        dots.forEach((d, i) => d.classList.toggle("is-active", i === cur));
      }

      const prev = $("[data-c-prev]", car);
      const next = $("[data-c-next]", car);
      if (prev) prev.onclick = (e) => { e.stopPropagation(); goTo(cur - 1); };
      if (next) next.onclick = (e) => { e.stopPropagation(); goTo(cur + 1); };
      dots.forEach((d, i) => {
        d.onclick = (e) => { e.stopPropagation(); goTo(i); };
      });

      // Swipe táctil en móviles
      let startX = 0, diffX = 0;
      car.addEventListener("touchstart", (e) => {
        startX = e.touches[0].clientX;
        diffX = 0;
      }, { passive: true });
      car.addEventListener("touchmove", (e) => {
        diffX = e.touches[0].clientX - startX;
      }, { passive: true });
      car.addEventListener("touchend", () => {
        if (Math.abs(diffX) > 35) {
          if (diffX < 0) goTo(cur + 1);
          else goTo(cur - 1);
        }
      });
    });
  }

  // Delegación de eventos en la grilla del catálogo
  $("#grid")?.addEventListener("click", (e) => {
    // Si se hizo clic en botones de navegación del carrusel, no abrir el modal
    if (e.target.closest("[data-c-prev]") || e.target.closest("[data-c-next]") || e.target.closest(".card-carousel__dot")) {
      return;
    }

    const card = e.target.closest(".card");
    if (!card) return;
    const p = PRODUCTS.find(x => x.id === card.dataset.id);
    if (!p) return;

    // Clic en la foto o título abre el modal de producto estilo FS
    if (e.target.closest(".card__art") || e.target.closest("h3")) {
      openProductModal(p);
      return;
    }

    const key = p.id + "|" + state.mode, st = ui[key];

    // Clic en cambio de presentación
    const sizeBtn = e.target.closest(".size");
    if (sizeBtn) {
      st.size = sizeBtn.dataset.size;
      $$(".size", card).forEach(b => b.setAttribute("aria-pressed", b === sizeBtn));
      const minQ = minMayQty(p, state.mode, st.size);
      if (st.qty < minQ) {
        st.qty = minQ;
        $("output", card).textContent = st.qty;
      }
      const priceCont = $("[data-price]", card);
      if (priceCont) priceCont.innerHTML = renderPriceHtml(getProductPrices(p, st.size));
      return;
    }

    // Clic en cantidad +/-
    const qBtn = e.target.closest("[data-q]");
    if (qBtn) {
      const minQ = minMayQty(p, state.mode, st.size);
      st.qty = Math.min(999, Math.max(minQ, st.qty + Number(qBtn.dataset.q)));
      $("output", card).textContent = st.qty;
      return;
    }

    // Clic en botón Agregar
    if (e.target.closest("[data-add]")) {
      const { cartPrice } = getProductPrices(p, st.size);
      const minQ = minMayQty(p, state.mode, st.size);
      st.qty = Math.max(minQ, st.qty);
      addToCart({
        id: p.id,
        name: p.nombre,
        size: st.size,
        mode: state.mode,
        qty: st.qty,
        price: cartPrice,
        min: minQ,
        totalized: true
      });
      toast(`✔ ${st.qty} × ${p.nombre} (${st.size}) agregado${minQ > 1 ? ` · mínimo ${minQ} u.` : ""}`);
      st.qty = minQ;
      $("output", card).textContent = minQ;
    }
  });

  /* =========================================================
     4. MODAL DETALLE DE PRODUCTO ESTILO FS
     ========================================================= */
  let activeModalProd = null;
  let activeModalSize = null;
  let activeModalQty = 1;
  let activeModalMin = 1;

  function openProductModal(p) {
    activeModalProd = p;
    const sizes = sizesFor(p);
    activeModalSize = sizes[0];
    activeModalMin = minMayQty(p, state.mode, activeModalSize);
    activeModalQty = activeModalMin;

    const modal = $("#prodModal");
    if (!modal) return;

    // Etiquetas
    const modalTag = $("#modalTag");
    if (modalTag) modalTag.textContent = catName(p.cat);

    const bultoTag = $("#modalBultoTag");
    if (bultoTag) {
      if (p.unidadesBulto) {
        bultoTag.textContent = `📦 ${p.unidadesBulto} un./bulto`;
        bultoTag.hidden = false;
      } else {
        bultoTag.hidden = true;
      }
    }

    const saleTag = $("#modalSaleTag");
    if (saleTag) {
      const disc = discountFor(p, state.mode);
      if (disc > 0) {
        saleTag.textContent = `-${disc}% OFF`;
        saleTag.hidden = false;
      } else {
        saleTag.hidden = true;
      }
    }

    // Título y descripción
    const titleEl = $("#modalTitle");
    if (titleEl) titleEl.textContent = p.nombre;

    const descEl = $("#modalDesc");
    if (descEl) descEl.textContent = p.desc || "Producto seleccionado de primera calidad elaborado en San Martín, Mendoza.";

    // Fotos / Carrusel modal
    const mediaEl = $("#modalMedia");
    const images = imagesFor(p);
    if (images.length > 1) {
      mediaEl.innerHTML = `
        <div class="card-carousel" data-modal-carousel style="position:relative;width:100%;height:100%">
          <div class="card-carousel__track" id="modalTrack">
            ${images.map(src => `<div class="card-carousel__slide"><img src="${esc(src)}" alt="${esc(p.nombre)}"></div>`).join("")}
          </div>
          <button class="card-carousel__nav card-carousel__nav--prev" type="button" id="mPrev" aria-label="Anterior" style="opacity:1">‹</button>
          <button class="card-carousel__nav card-carousel__nav--next" type="button" id="mNext" aria-label="Siguiente" style="opacity:1">›</button>
          <div class="card-carousel__dots" id="mDots">
            ${images.map((_, i) => `<span class="card-carousel__dot${i === 0 ? " is-active" : ""}"></span>`).join("")}
          </div>
        </div>`;
      initModalSlider(images.length);
    } else if (images.length === 1) {
      mediaEl.classList.add("modal__media--single");
      mediaEl.innerHTML = `<img class="modal__img-single" src="${esc(images[0])}" alt="${esc(p.nombre)}">`;
    } else {
      mediaEl.classList.remove("modal__media--single");
      mediaEl.innerHTML = `<div style="padding:40px;background:${BG[p.bg] || BG.cream};width:100%;height:100%;display:grid;place-items:center">${(ICONS[p.icon] || ICONS[p.cat] || ICONS.default)()}</div>`;
    }
    if (images.length) mediaEl.classList.toggle("modal__media--single", images.length === 1);

    // Selector de presentaciones
    const sizesEl = $("#modalSizes");
    if (sizesEl) {
      sizesEl.innerHTML = sizes.map(s => `
        <button type="button" class="size${s.length > 7 ? " size--wide" : ""}" data-msize="${esc(s)}" aria-pressed="${s === activeModalSize}">
          ${esc(s)}
        </button>`).join("");

      $$("[data-msize]", sizesEl).forEach(btn => {
        btn.onclick = () => {
          activeModalSize = btn.dataset.msize;
          activeModalMin = minMayQty(p, state.mode, activeModalSize);
          activeModalQty = Math.max(activeModalMin, activeModalQty);
          $$("[data-msize]", sizesEl).forEach(b => b.setAttribute("aria-pressed", b === btn));
          const qtyVal = $("#modalQtyVal");
          if (qtyVal) qtyVal.textContent = activeModalQty;
          const minNote = $("#modalMin");
          if (minNote) {
            minNote.textContent = activeModalMin > 1
              ? `Mínimo ${activeModalMin} unidades para compra mayorista.`
              : "";
            minNote.hidden = activeModalMin <= 1;
          }
          updateModalPrice();
        };
      });
    }

    // Cantidad
    const qtyVal = $("#modalQtyVal");
    if (qtyVal) qtyVal.textContent = activeModalQty;

    const minNote = $("#modalMin");
    if (minNote) {
      if (activeModalMin > 1) {
        minNote.textContent = `Mínimo ${activeModalMin} unidades para compra mayorista.`;
        minNote.hidden = false;
      } else {
        minNote.hidden = true;
      }
    }

    updateModalPrice();

    modal.classList.add("is-open");
    modal.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
  }

  function initModalSlider(count) {
    const track = $("#modalTrack");
    const dots = $$("#mDots .card-carousel__dot");
    let cur = 0;

    function goTo(idx) {
      cur = (idx + count) % count;
      track.style.transform = `translateX(-${cur * 100}%)`;
      dots.forEach((d, i) => d.classList.toggle("is-active", i === cur));
    }

    $("#mPrev")?.addEventListener("click", () => goTo(cur - 1));
    $("#mNext")?.addEventListener("click", () => goTo(cur + 1));
    dots.forEach((d, i) => {
      d.onclick = () => goTo(i);
    });

    let startX = 0, diffX = 0;
    track.addEventListener("touchstart", (e) => {
      startX = e.touches[0].clientX;
      diffX = 0;
    }, { passive: true });
    track.addEventListener("touchmove", (e) => {
      diffX = e.touches[0].clientX - startX;
    }, { passive: true });
    track.addEventListener("touchend", () => {
      if (Math.abs(diffX) > 35) {
        if (diffX < 0) goTo(cur + 1);
        else goTo(cur - 1);
      }
    });
  }

  function updateModalPrice() {
    if (!activeModalProd || !activeModalSize) return;
    const prices = getProductPrices(activeModalProd, activeModalSize);
    const wrap = $("#modalPriceWrap");
    if (!wrap) return;
    wrap.innerHTML = renderPriceHtml(prices);
  }

  function closeProductModal() {
    const modal = $("#prodModal");
    if (modal) {
      modal.classList.remove("is-open");
      modal.setAttribute("aria-hidden", "true");
    }
    document.body.style.overflow = "";
    activeModalProd = null;
  }

  $("#closeProdModal")?.addEventListener("click", closeProductModal);
  $("#prodModalOverlay")?.addEventListener("click", closeProductModal);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { closeProductModal(); toggleDrawer(false); }
  });

  $("#modalQtyDec")?.addEventListener("click", () => {
    activeModalQty = Math.max(activeModalMin, activeModalQty - 1);
    const el = $("#modalQtyVal");
    if (el) el.textContent = activeModalQty;
  });

  $("#modalQtyInc")?.addEventListener("click", () => {
    activeModalQty = Math.min(999, activeModalQty + 1);
    const el = $("#modalQtyVal");
    if (el) el.textContent = activeModalQty;
  });

  $("#modalAddToCart")?.addEventListener("click", () => {
    if (!activeModalProd || !activeModalSize) return;
    const { cartPrice } = getProductPrices(activeModalProd, activeModalSize);
    const qty = Math.max(activeModalMin, activeModalQty);
    addToCart({
      id: activeModalProd.id,
      name: activeModalProd.nombre,
      size: activeModalSize,
      mode: state.mode,
      qty,
      price: cartPrice,
      min: activeModalMin
    });
    toast(`✔ ${qty} × ${activeModalProd.nombre} (${activeModalSize}) agregado${activeModalMin > 1 ? ` · mínimo ${activeModalMin} u.` : ""}`);
    closeProductModal();
  });

  /* =========================================================
     5. FILTROS Y BUSCADOR
     ========================================================= */
  $$(".mode__btn").forEach(b => b.addEventListener("click", () => setMode(b.dataset.mode)));
  function setMode(m) {
    state.mode = m;
    $$(".mode__btn").forEach(b => {
      const on = b.dataset.mode === m;
      b.classList.toggle("is-on", on);
      b.setAttribute("aria-selected", on);
    });
    renderPresNote();
    renderGrid();
  }

  $("#chips")?.addEventListener("click", (e) => {
    const c = e.target.closest(".chip");
    if (!c) return;
    state.cat = c.dataset.cat;
    $$(".chip").forEach(x => x.classList.toggle("is-on", x === c));
    renderGrid();
  });

  $("#search")?.addEventListener("input", (e) => {
    state.q = e.target.value;
    renderGrid();
  });

  $("#goMay")?.addEventListener("click", () => {
    state.cat = "todos";
    state.q = "";
    const s = $("#search");
    if (s) s.value = "";
    $$(".chip").forEach(x => x.classList.toggle("is-on", x.dataset.cat === "todos"));
    setMode("may");
    $("#catalogo")?.scrollIntoView({ behavior: "smooth" });
  });

  /* =========================================================
     6. CARRITO Y PEDIDOS POR WHATSAPP
     ========================================================= */
  function addToCart(item) {
    const ex = cart.find(i => i.id === item.id && i.size === item.size && i.mode === item.mode);
    if (ex) ex.qty += item.qty;
    else cart.push({ ...item });
    saveCart();
    renderCart();
  }

  // Mínimo aplicable a una línea del carrito (aunque venga de una sesión anterior).
  function cartMin(it) {
    if (it.mode !== "may") return 1;
    const n = Number(it.min);
    if (Number.isFinite(n) && n > 1) return Math.floor(n);
    const prod = PRODUCTS.find(p => p.id === it.id);
    return prod ? minMayQty(prod, "may") : 1;
  }

  function renderCart() {
    const count = cart.reduce((s, i) => s + i.qty, 0);
    const countEl = $("#cartCount");
    if (countEl) {
      countEl.textContent = count;
      countEl.hidden = count === 0;
    }

    const empty = $("#cartEmpty");
    if (empty) empty.hidden = cart.length > 0;

    const totalEl = $("#cartTotal");
    if (totalEl) totalEl.textContent = count;

    const list = $("#cartList");
    if (!list) return;

    if (!cart.length) {
      list.innerHTML = "";
      const est = $("#cartEst");
      if (est) est.hidden = true;
      return;
    }

    list.innerHTML = cart.map((it, idx) => {
      const minQ = cartMin(it);
      return `
      <li class="cart-item">
        <div class="cart-item__main">
          <b>${esc(it.name)}</b>
          <small>${esc(it.size)} · ${it.mode === "min" ? "Minorista" : "Mayorista"}${minQ > 1 ? ` · mínimo ${minQ} u.` : ""}</small>
          ${it.price != null ? `<span class="cart-item__price">${fmt(it.price * it.qty)} <small>(${fmt(it.price)} c/u)</small></span>` : ""}
        </div>
        <div class="cart-item__ctrl">
          <button type="button" data-ci-q="-1" data-idx="${idx}" aria-label="Menos">−</button>
          <span>${it.qty}</span>
          <button type="button" data-ci-q="1" data-idx="${idx}" aria-label="Más">+</button>
          <button type="button" data-ci-del="${idx}" aria-label="Eliminar" title="Eliminar">&times;</button>
        </div>
      </li>`;
    }).join("");

    const priced = cart.every(i => i.price != null);
    const est = $("#cartEst");
    if (est) {
      est.hidden = !priced;
      if (priced) {
        const total = cart.reduce((s, i) => s + i.price * i.qty, 0);
        $("#cartEstVal").textContent = fmt(total);
      }
    }
  }

  // Abrir / cerrar el panel del carrito
  const cartBtn = $("#openCart"), cartBackdrop = $("#overlay"), cartDrawer = $("#drawer"), closeCart = $("#closeCart");
  function toggleDrawer(open) {
    if (!cartDrawer) return;
    cartDrawer.classList.toggle("is-open", open);
    cartDrawer.setAttribute("aria-hidden", !open);
    if (cartBackdrop) cartBackdrop.hidden = !open;
    document.body.style.overflow = open ? "hidden" : "";
  }
  cartBtn?.addEventListener("click", () => toggleDrawer(true));
  closeCart?.addEventListener("click", () => toggleDrawer(false));
  cartBackdrop?.addEventListener("click", () => toggleDrawer(false));

  $("#cartList")?.addEventListener("click", (e) => {
    const qb = e.target.closest("[data-ci-q]");
    if (qb) {
      const idx = Number(qb.dataset.idx);
      const it = cart[idx];
      if (!it) return;
      const step = Number(qb.dataset.ciQ);
      const min = cartMin(it);
      it.qty = Math.max(min, it.qty + step);
      saveCart();
      renderCart();
      return;
    }
    const db = e.target.closest("[data-ci-del]");
    if (db) {
      cart.splice(Number(db.dataset.ciDel), 1);
      saveCart();
      renderCart();
    }
  });

  $("#clearCart")?.addEventListener("click", () => {
    cart = [];
    saveCart();
    renderCart();
  });

  // Envío del pedido con validación de mínimo de envío de $22.000
  $("#sendOrder")?.addEventListener("click", () => {
    if (!cart.length) { toast("Sumá al menos un producto a tu pedido"); return; }

    const priced = cart.length && cart.every(i => i.price != null);
    const totalSum = priced ? cart.reduce((s, i) => s + i.price * i.qty, 0) : 0;
    const delivery = $("#fDelivery")?.value || "Envío a coordinar";
    const isPickup = delivery.includes("Retiro");

    if (!isPickup && totalSum > 0 && totalSum < ENVIO_MINIMO) {
      const diff = ENVIO_MINIMO - totalSum;
      const continuar = confirm(`Aviso de envío: Los envíos a domicilio son a partir de ${fmt(ENVIO_MINIMO)} (te faltan ${fmt(diff)}).\n\n¿Querés enviar tu consulta por WhatsApp de todas formas para coordinar o retirar en San Martín?`);
      if (!continuar) return;
    }

    const line = (i) => `• ${i.qty} × ${i.name} – ${i.size}` + (i.price != null ? ` (${fmt(i.price)} c/u)` : "");
    const min = cart.filter(i => i.mode === "min"), may = cart.filter(i => i.mode === "may");
    let msg = "¡Hola La Toscana! 👋 Quiero hacer este pedido:\n";
    if (min.length) msg += "\n*MINORISTA / COMBOS*\n" + min.map(line).join("\n") + "\n";
    if (may.length) msg += "\n*VENTA MAYORISTA*\n" + may.map(line).join("\n") + "\n";
    if (priced) msg += "\n*Total estimado:* " + fmt(totalSum) + "\n";
    msg += "\n*Forma de entrega:* " + delivery;

    const city = $("#fCity")?.value.trim(), name = $("#fName")?.value.trim(), notes = $("#fNotes")?.value.trim();
    if (city) msg += "\n*Localidad:* " + city;
    if (name) msg += "\n*Nombre/Comercio:* " + name;
    if (notes) msg += "\n*Aclaraciones:* " + notes;
    msg += "\n\n¿Me confirman disponibilidad y coordinamos? ¡Muchas gracias!";

    window.open(waLink(msg), "_blank", "noopener");
  });

  /* ---------- Presentaciones mayoristas ---------- */
  function renderBags() {
    const items = [
      { kg: 5, type: "Bulto cerrado", t: "Aceitunas y Aceites", p: "Envase sellado de origen con unidades configuradas." },
      { kg: 7, type: "Bulto cerrado", t: "Presentación Comercio", p: "Máxima conveniencia y rotación en góndola." },
      { kg: 10, type: "Bulto cerrado", t: "Formato Gastronómico", p: "Ideal para restaurantes, rotiserías y reventa." },
      { kg: 3, type: "Mix", t: "Mixes Seleccionados", p: "Variedad equilibrada lista para exhibir." }
    ];
    const bags = $("#bags");
    if (bags) {
      bags.innerHTML = items.map(i => `
        <article class="bag">
          <div class="bag__kg">${i.kg}<small>kg</small></div>
          <span class="bag__type">${i.type}</span>
          <h3>${i.t}</h3>
          <p>${i.p}</p>
        </article>`).join("");
    }
  }

  /* ---------- FAQ / Enlaces ---------- */
  function renderFaq() {
    const faqList = $("#faqList");
    if (!faqList) return;
    faqList.innerHTML = (D.faq || []).map((f, i) => `
      <details${i === 0 ? " open" : ""}>
        <summary>${esc(f.q)}</summary>
        <p>${esc(f.a)}</p>
      </details>`).join("");
  }

  const waLink = (text) => `https://wa.me/${D.whatsapp || "5492634787054"}?text=${encodeURIComponent(text)}`;

  function wireLinks() {
    $$("[data-wa]").forEach(a => {
      a.href = waLink(a.dataset.wa);
      a.target = "_blank";
      a.rel = "noopener";
    });
    const defaultMsg = "Hola La Toscana! Quiero hacer una consulta.";
    const fab = $("#fab"); if (fab) fab.href = waLink(defaultMsg);
    const waCard = $("#waCard"); if (waCard) waCard.href = waLink(defaultMsg);
    const waText = $("#waText"); if (waText) waText.textContent = D.whatsappVisible || "+54 9 2634 78-7054";
    const igCard = $("#igCard"); if (igCard) igCard.href = D.instagram || "#";
    const igText = $("#igText"); if (igText) igText.textContent = D.instagramUser || "@latoscana_sl";
    const fbCard = $("#fbCard"); if (fbCard) fbCard.href = D.facebook || "#";
    const mapsLink = $("#mapsLink"); if (mapsLink) mapsLink.href = D.mapsLink || "#";
    const mapFrame = $("#mapFrame"); if (mapFrame) mapFrame.src = D.mapsEmbed || "";
    const year = $("#year"); if (year) year.textContent = new Date().getFullYear();
  }

  /* ---------- Menú móvil ---------- */
  const burger = $("#burger"), nav = $("#nav");
  if (burger && nav) {
    burger.addEventListener("click", () => {
      const o = nav.classList.toggle("is-open");
      burger.setAttribute("aria-expanded", o);
    });
    $$("a", nav).forEach(a => a.addEventListener("click", () => {
      nav.classList.remove("is-open");
      burger.setAttribute("aria-expanded", false);
    }));
  }

  /* ---------- Arranque ---------- */
  renderCombos();
  renderCategoryChips();
  renderPresNote();
  renderGrid();
  renderBags();
  renderCart();
  renderFaq();
  wireLinks();

  /* Consulta al servidor API (Cloudflare Workers) para actualizar datos en vivo */
  fetch("/api/catalog", { cache: "no-store" })
    .then(r => r.ok ? r.json() : Promise.reject())
    .then(j => {
      if (j) {
        if (Array.isArray(j.categorias) && j.categorias.length) {
          CATEGORIES = j.categorias;
          renderCategoryChips();
        }
        if (Array.isArray(j.combos)) {
          COMBOS = j.combos;
          renderCombos();
        }
        if (Array.isArray(j.productos) && j.productos.length) {
          PRODUCTS = j.productos;
          renderGrid();
        }
      }
    })
    .catch(() => {});
})();
