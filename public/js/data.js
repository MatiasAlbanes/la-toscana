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
  mapsEmbed: "https://www.google.com/maps?q=M5507%20San%20Mart%C3%ADn%2C%20Mendoza%2C%20Argentina&output=embed",

  /* Presentaciones (según las notas) */
  minorista: ["250 g", "500 g", "1 kg"],
  mayoristaMix: ["Mix 3 kg", "Mix 5 kg"],
  mayoristaBulto: ["Bulto cerrado 7 kg", "Bulto cerrado 10 kg"],

  /* ---------------------------------------------------------
     COMBOS (van en portada).
     Mientras la lista esté vacía se muestra el cartel
     "Muy pronto". Para publicarlos, agregá objetos así:

     {
       nombre: "Combo Merienda",
       descripcion: "Almendras + pasas de uva + nueces",
       incluye: ["Almendras 250 g", "Pasas de uva 250 g", "Nueces 250 g"],
       precio: "$ 0.000",          // opcional
       etiqueta: "Más pedido"      // opcional
     }
     --------------------------------------------------------- */
  combos: [],

  /* ---------------------------------------------------------
     PRODUCTOS
     cat: "secos" | "deshidratados" | "mixes"
     icon: nombre del dibujo (ver js/app.js → ICONS)
     precio: opcional → { "250 g": "$ 0", "500 g": "$ 0", "1 kg": "$ 0" }
             Si no hay precio se muestra "Consultar precio".
     may: presentaciones mayoristas (si no se define, usa bulto cerrado)
     --------------------------------------------------------- */
  productos: [
    { id: "almendras", nombre: "Almendras", cat: "secos", icon: "almendra", bg: "cream",
      desc: "Para el snack del día, la granola o la repostería." },
    { id: "nueces", nombre: "Nueces", cat: "secos", icon: "nuez", bg: "lime",
      desc: "Clásicas para ensaladas, budines y tortas." },
    { id: "castanas", nombre: "Castañas de cajú", cat: "secos", icon: "caju", bg: "cream",
      desc: "Suaves y cremosas, ideales para picar o cocinar." },
    { id: "pistachos", nombre: "Pistachos", cat: "secos", icon: "pistacho", bg: "lime",
      desc: "Para disfrutar de a uno o decorar tus postres." },
    { id: "avellanas", nombre: "Avellanas", cat: "secos", icon: "avellana", bg: "cream",
      desc: "Infaltables en pastelería y combinaciones dulces." },
    { id: "mani", nombre: "Maní", cat: "secos", icon: "mani", bg: "lime",
      desc: "El picoteo de siempre, para toda la familia." },
    { id: "pasas", nombre: "Pasas de uva", cat: "deshidratados", icon: "pasas", bg: "cream",
      desc: "Dulces y prácticas para panes, budines y mixes." },
    { id: "mix", nombre: "Mix de frutos secos", cat: "mixes", icon: "mix", bg: "lime",
      desc: "Variedad en una sola bolsa, lista para llevar.",
      may: ["Mix 3 kg", "Mix 5 kg"] }
  ],

  /* Preguntas frecuentes */
  faq: [
    { q: "¿Qué presentaciones tienen?",
      a: "Minorista: bolsas de 250 g, 500 g y 1 kg. Mayorista: mixes de 3 kg y 5 kg, y bultos cerrados de 7 kg y 10 kg." },
    { q: "¿Cómo hago mi pedido?",
      a: "Elegí tus productos y presentaciones, tocá “Agregar” y abrí “Mi pedido”. Al enviarlo se abre WhatsApp con tu pedido listo y lo terminamos de coordinar por ahí." },
    { q: "¿Hacen envíos?",
      a: "Sí. El envío es gratis a Zona Este. Para el resto de Mendoza y para todo el país lo coordinamos por WhatsApp." },
    { q: "¿Puedo retirar mi pedido?",
      a: "Sí, tenemos retiros en San Martín, Mendoza. Coordinamos el día y el horario por WhatsApp." },
    { q: "¿Los precios son definitivos?",
      a: "Los precios del catálogo son los vigentes. Igual los confirmamos por WhatsApp al cerrar tu pedido, por si hubo algún cambio." }
  ]
};
