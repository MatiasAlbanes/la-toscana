/* =========================================================
   LA TOSCANA SL — datos editables del catálogo
   Editá este archivo para cambiar productos, combos, precios
   y datos de contacto sin tocar el resto de la página.
   ========================================================= */

globalThis.LT = {   // (globalThis = window en el navegador; también lo lee el servidor)
  whatsapp: "5492634787054",              // +54 9 2634 78-7054
  whatsappVisible: "+54 9 2634 78-7054",
  instagram: "https://www.instagram.com/latoscana_sl/",
  instagramUser: "@latoscana_sl",
  facebook: "https://www.facebook.com/share/1HtwywQwwg/?mibextid=wwXIfr",
  mapsLink: "https://www.google.com/maps/search/M5507%20San%20Mart%C3%ADn%2C%20Mendoza%2C%20Argentina/@-33.1105,-68.3901,17z?hl=es",
  mapsEmbed: "https://www.openstreetmap.org/export/embed.html?bbox=-68.4301%2C-33.1205%2C-68.3501%2C-33.1005&layer=mapnik&marker=-33.1105%2C-68.3901",

  /* Mínimo para envíos a domicilio */
  envioMinimo: 22000,

  /* Presentaciones */
  minorista: ["250 g", "500 g", "1 kg"],
  mayoristaMix: ["Mix 3 kg", "Mix 5 kg"],
  mayoristaBulto: ["Bulto cerrado 7 kg", "Bulto cerrado 10 kg"],

  /* ---------------------------------------------------------
     3. CATEGORÍAS PRINCIPALES
     Se pueden crear, editar y eliminar desde el panel.
     --------------------------------------------------------- */
  categorias: [
    { id: "aceitunas", nombre: "Aceitunas", icon: "🫒",
      desc: "Selección de las mejores aceitunas mendocinas en salmuera y condimentadas." },
    { id: "aceites", nombre: "Aceites", icon: "🫗",
      desc: "Aceites de oliva virgen extra de primera prensada en frío." },
    { id: "mieles", nombre: "Mieles", icon: "🍯",
      desc: "Miel pura de abejas 100% natural, multiflores y de monte." }
  ],

  /* ---------------------------------------------------------
     4. COMBOS Y PROMOCIONES (van en primer lugar en la tienda)
     --------------------------------------------------------- */
  combos: [
    {
      id: "combo-degustacion",
      nombre: "Combo Degustación Mendoza",
      etiqueta: "MÁS ELEGIDO",
      descripcion: "El combo ideal para disfrutar de los sabores más nobles de nuestra tierra.",
      incluye: ["1 Aceite de Oliva Extra Virgen 500 ml", "1 Frasco de Aceitunas Verdes Descarozadas 500 g", "1 Frasco de Aceitunas Negras Naturales 500 g", "1 Miel Pura de Monte 500 g"],
      precio: 18500,
      precioAnterior: 22000,
      descuento: 15,
      img: "assets/hero-productos.webp",
      imagenes: ["assets/hero-productos.webp"],
      activo: true,
      orden: 0
    },
    {
      id: "combo-picada-gourmet",
      nombre: "Combo Picada & Olivas",
      etiqueta: "OFERTA ESPECIAL",
      descripcion: "La combinación perfecta para tus tablas y reuniones con amigos y familia.",
      incluye: ["1 Aceitunas Verdes Rellenas 500 g", "1 Aceitunas Negras Condimentadas 500 g", "1 Aceite de Oliva Intenso Varietal 500 ml", "1 Frasco de Mix de Frutos Secos 250 g"],
      precio: 16800,
      precioAnterior: 21000,
      descuento: 20,
      img: "assets/hero-productos.webp",
      imagenes: ["assets/hero-productos.webp"],
      activo: true,
      orden: 1
    },
    {
      id: "combo-salud-natural",
      nombre: "Combo Dulzura & Salud",
      etiqueta: "SUPER PROMO",
      descripcion: "Nutrición y energía 100% natural para todos los días.",
      incluye: ["2 Mieles Puras de Abejas 500 g", "1 Aceite de Oliva Extra Virgen Primera Prensada 1 L", "1 Frasco de Aceitunas Verdes Clásicas 1 kg"],
      precio: 23500,
      precioAnterior: 27500,
      descuento: 15,
      img: "assets/hero-productos.webp",
      imagenes: ["assets/hero-productos.webp"],
      activo: true,
      orden: 2
    }
  ],

  /* ---------------------------------------------------------
     PRODUCTOS
     cat: id de categoría (aceitunas | aceites | mieles)
     unidadesBulto: configurable desde el panel
     descuentoMin / descuentoMay: % editable por sector (ej: 20 -> -20% OFF)
     imagenes: arreglo de fotos para el carrusel
     --------------------------------------------------------- */
  productos: [
    {
      id: "aceitunas-verdes-descarozadas",
      nombre: "Aceitunas Verdes Descarozadas",
      desc: "Aceitunas verdes de primera selección, tiernas y sin carozo, en salmuera equilibrada.",
      cat: "aceitunas", icon: "aceituna", bg: "lime",
      img: "assets/hero-productos.webp", imagenes: ["assets/hero-productos.webp"],
      unidadesBulto: 24, descuentoMin: 25, descuentoMay: 0, may: null, minMayorista: 6,
      precio: { "500 g": 5800, "1 kg": 10500 }
    },
    {
      id: "aceitunas-negras-naturales",
      nombre: "Aceitunas Negras Naturales",
      desc: "Aceitunas negras maduradas al árbol, de sabor profundo y textura carnosa tradicional.",
      cat: "aceitunas", icon: "aceituna", bg: "cream",
      img: "assets/hero-productos.webp", imagenes: ["assets/hero-productos.webp"],
      unidadesBulto: 12, descuentoMin: 0, descuentoMay: 0, may: null, minMayorista: 6,
      precio: { "500 g": 6400, "1 kg": 11800, "Bulto cerrado 7 kg": 72000, "Bulto cerrado 10 kg": 99000 }
    },
    {
      id: "aceitunas-verdes-rellenas",
      nombre: "Aceitunas Verdes Rellenas",
      desc: "Rellenas con pasta de pimientos rojos seleccionados, ideales para picadas y cócteles.",
      cat: "aceitunas", icon: "aceituna", bg: "lime",
      img: "assets/hero-productos.webp", imagenes: ["assets/hero-productos.webp"],
      unidadesBulto: 12, descuentoMin: 15, descuentoMay: 0, may: null, minMayorista: 6,
      precio: { "500 g": 7200, "1 kg": 13200, "Bulto cerrado 7 kg": 82000, "Bulto cerrado 10 kg": 112000 }
    },
    {
      id: "aceite-oliva-extra-virgen",
      nombre: "Aceite de Oliva Extra Virgen Clásico",
      desc: "Primera extracción en frío de olivas mendocinas. Acidez menor a 0.5%, frutado y equilibrado.",
      cat: "aceites", icon: "aceite", bg: "cream",
      img: "assets/hero-productos.webp", imagenes: ["assets/hero-productos.webp"],
      unidadesBulto: 6, descuentoMin: 20, descuentoMay: 0, may: null, minMayorista: 6,
      precio: { "500 g": 8200, "1 kg": 15500, "Bulto cerrado 7 kg": 95000, "Bulto cerrado 10 kg": 132000 }
    },
    {
      id: "aceite-oliva-varietal-arauco",
      nombre: "Aceite de Oliva Varietal Arauco Intenso",
      desc: "Elaborado con varietal Arauco autóctono. Notas herbáceas, picante y amargo característico de alta gama.",
      cat: "aceites", icon: "aceite", bg: "lime",
      img: "assets/hero-productos.webp", imagenes: ["assets/hero-productos.webp"],
      unidadesBulto: 6, descuentoMin: 0, descuentoMay: 0, may: null, minMayorista: 6,
      precio: { "500 g": 9600, "1 kg": 17900, "Bulto cerrado 7 kg": 110000, "Bulto cerrado 10 kg": 150000 }
    },
    {
      id: "miel-pura-multiflores",
      nombre: "Miel Pura de Abejas Multiflores",
      desc: "Miel 100% pura y cruda de floración de praderas y alfalfa. Textura suave, dorada y aromática.",
      cat: "mieles", icon: "miel", bg: "cream",
      img: "assets/hero-productos.webp", imagenes: ["assets/hero-productos.webp"],
      unidadesBulto: 12, descuentoMin: 15, descuentoMay: 0, may: null,
      precio: { "250 g": 2900, "500 g": 5300, "1 kg": 9800, "Bulto cerrado 7 kg": 61000, "Bulto cerrado 10 kg": 84000 }
    },
    {
      id: "miel-pura-monte-quebracho",
      nombre: "Miel Pura de Monte y Algarrobo",
      desc: "Cosechada de flora nativa de monte. Color ámbar oscuro, notas balsámicas e intensas propiedades.",
      cat: "mieles", icon: "miel", bg: "lime",
      img: "assets/hero-productos.webp", imagenes: ["assets/hero-productos.webp"],
      unidadesBulto: 12, descuentoMin: 0, descuentoMay: 0, may: null,
      precio: { "250 g": 3300, "500 g": 5900, "1 kg": 10900, "Bulto cerrado 7 kg": 67000, "Bulto cerrado 10 kg": 92000 }
    }
  ],

  /* Preguntas frecuentes */
  faq: [
    { q: "¿Qué presentaciones tienen?",
      a: "Minorista: 250 g, 500 g y 1 kg (en aceites y aceitunas, desde 500 g). Mayorista: bultos cerrados según cada producto, con mínimo de 6 unidades en aceites y aceitunas." },
    { q: "¿Cómo hago mi pedido?",
      a: "Elegí tus productos y presentaciones, tocá “Agregar” y abrí “Mi pedido”. Al enviarlo se abre WhatsApp con tu pedido listo y lo terminamos de coordinar por ahí." },
    { q: "¿Cuáles son las condiciones de envío?",
      a: "Los envíos a domicilio son a partir de compras mayores a $22.000. El envío es sin costo en Zona Este. Para retiros en San Martín no hay mínimo de compra." },
    { q: "¿Puedo retirar mi pedido?",
      a: "Sí, tenemos retiros en San Martín, Mendoza. Coordinamos el día y el horario por WhatsApp." },
    { q: "¿Los precios son definitivos?",
      a: "Los precios del catálogo son los vigentes. Igual los confirmamos por WhatsApp al cerrar tu pedido, por si hubo algún cambio." }
  ]
};
