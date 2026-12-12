import { DEFAULT_BRANDING } from "@/lib/branding";
import { RESPUESTAS_DEMO } from "@/server/quick-replies";
import { conApariencia } from "./apariencia";
import type {
  Apariencia,
  Demo,
  DemoAjuste,
  DemoArticulo,
  DemoCase,
  DemoCategoria,
  DemoContact,
  DemoKb,
  DemoPedido,
} from "./tipos";

// ─────────────────────────────────────────────────────────────────────────
// Ferretería El Martillo
// ─────────────────────────────────────────────────────────────────────────

const FERRETERIA_CONTACTOS: DemoContact[] = [
  {
    phone: "5215612340001",
    name: "María Fernanda López",
    stage: "Interesado",
    notes: "Remodela su cocina; busca herramienta eléctrica.",
    thread: [
      { dir: "in", text: "Hola, ¿tienen taladros inalámbricos?", hoursAgo: 5 },
      { dir: "out", text: "¡Hola María! Sí: tenemos el Truper 20V en $1,899 MXN y el DeWalt 20V MAX en $3,450 MXN, ambos con batería incluida.", hoursAgo: 5, ai: true },
      { dir: "in", text: "¿El Truper incluye brocas?", hoursAgo: 4 },
      { dir: "out", text: "Incluye un juego básico de 5 brocas para concreto y madera. Si necesitas más, el juego de 30 piezas está en $349 MXN.", hoursAgo: 4, ai: true },
      { dir: "in", text: "Perfecto, me interesa el Truper. ¿Me lo apartan?", hoursAgo: 3 },
    ],
  },
  {
    phone: "5215612340002",
    name: "Carlos Ramírez",
    stage: "En conversación",
    thread: [
      { dir: "in", text: "Buenas, ¿cuánto el bulto de cemento gris?", hoursAgo: 8 },
      { dir: "out", text: "¡Hola Carlos! El bulto de 50 kg está en $245 MXN. Por 10 o más te queda en $232 MXN cada uno.", hoursAgo: 8, ai: true },
      { dir: "in", text: "Ocupo 15 bultos, ¿hacen entrega en Naucalpan?", hoursAgo: 7 },
      { dir: "out", text: "Sí, entregamos en toda la zona. El flete es de $150 MXN y llega el mismo día si confirmas antes de la 1 pm. Total: 15 × $232 + $150 = $3,630 MXN.", hoursAgo: 7, ai: true },
    ],
  },
  {
    phone: "5215612340003",
    name: "Lupita Hernández",
    stage: "Cliente",
    notes: "Compra recurrente para su taller de carpintería.",
    thread: [
      { dir: "in", text: "Hola de nuevo, ya me quedé sin barniz 😅", hoursAgo: 30 },
      { dir: "out", text: "¡Hola Lupita! Te apartamos 2 litros del barniz marino que siempre llevas: $520 MXN. ¿Te los mando con tu pedido de lijas?", hoursAgo: 30, ai: true },
      { dir: "in", text: "Sí porfa, junto todo en un solo envío", hoursAgo: 29 },
      { dir: "out", text: "Listo, sale hoy mismo. Total: $780 MXN con las lijas. ¡Gracias por tu compra!", hoursAgo: 29, ai: true },
    ],
  },
  {
    phone: "5215612340004",
    name: "Jorge Castillo",
    stage: "Nuevo",
    thread: [
      { dir: "in", text: "ke onda, tienen pintura vinilica blanka de 19 lts?", hoursAgo: 2 },
      { dir: "out", text: "¡Qué tal Jorge! Sí: la cubeta de 19 L de vinílica blanca está en $1,150 MXN (rinde ~90 m²). ¿La quieres mate o satinada?", hoursAgo: 2, ai: true },
    ],
  },
  {
    phone: "5215612340005",
    name: "Ana Sofía Torres",
    stage: "Interesado",
    thread: [
      { dir: "in", text: "Hola, vi su anuncio. ¿Manejan material eléctrico?", hoursAgo: 12 },
      { dir: "out", text: "¡Hola Ana! Sí: cable, contactos, pastillas y centros de carga. ¿Qué necesitas para tu proyecto?", hoursAgo: 12, ai: true },
      { dir: "in", text: "Necesito 100 m de cable calibre 12 y 10 contactos dobles", hoursAgo: 11 },
      { dir: "out", text: "Te cotizo: rollo de 100 m cal. 12 THW $1,890 MXN + 10 contactos dobles Volteck $35 c/u = $2,240 MXN. ¿Te lo preparo?", hoursAgo: 11, ai: true },
      { dir: "in", text: "Déjame confirmar con el electricista y te digo", hoursAgo: 10 },
    ],
  },
  {
    phone: "5215612340006",
    name: "Roberto Mendoza",
    stage: "Perdido",
    notes: "Buscaba precio de mayoreo que no podemos igualar.",
    thread: [
      { dir: "in", text: "¿A cómo la tonelada de varilla 3/8?", hoursAgo: 96 },
      { dir: "out", text: "Hola Roberto: la tonelada de varilla 3/8 está en $17,800 MXN. ¿Para cuándo la necesitas?", hoursAgo: 96, ai: true },
      { dir: "in", text: "Uy no, en otro lado me la dan en 16", hoursAgo: 95 },
      { dir: "out", text: "Entiendo. Ese precio no lo alcanzamos, pero si tu proveedor queda mal aquí estamos con entrega el mismo día. ¡Éxito con la obra!", hoursAgo: 95, ai: true },
    ],
  },
  {
    phone: "5215612340007",
    name: "Paty Domínguez",
    stage: "En conversación",
    thread: [
      { dir: "in", text: "Hola, ¿tienen impermeabilizante? Se me llueve la azotea 😩", hoursAgo: 26 },
      { dir: "out", text: "¡Hola Paty! Claro: el impermeabilizante acrílico 5 años (cubeta 19 L) está en $1,680 MXN, cubre ~40 m². ¿De cuántos metros es tu azotea?", hoursAgo: 26, ai: true },
      { dir: "in", text: "Como de 60 metros, ¿me alcanzaría con dos?", hoursAgo: 25 },
    ],
  },
  {
    phone: "5215612340008",
    name: "Don Chuy Aguilar",
    stage: "Cliente",
    thread: [
      { dir: "in", text: "Joven, mándeme la lista de lo de siempre para la cuadrilla", hoursAgo: 50 },
      { dir: "out", text: "¡Con gusto Don Chuy! Su pedido habitual: 5 bultos de cemento, 2 de mortero, 1 rollo de alambre recocido y 3 kg de clavo. Total: $1,585 MXN. ¿Se lo mandamos a la obra de Av. Juárez?", hoursAgo: 50, ai: true },
      { dir: "in", text: "Ándele, ahí mismo. Se paga contra entrega como siempre", hoursAgo: 49 },
      { dir: "out", text: "Perfecto, sale en la camioneta de las 4. ¡Gracias Don Chuy!", hoursAgo: 49, ai: true },
    ],
  },
  // ── Chats de demostración para probar estados de la bandeja ──────────────
  {
    // Atendida por una persona, con ubicación, cita de un mensaje, nota interna,
    // chat fijado y un pedido confirmado: el caso «cliente grande».
    phone: "5215612340009",
    name: "Ing. Héctor Salas (Constructora Los Pinos)",
    stage: "Interesado",
    priority: "alta",
    amountMinor: 381000,
    fijado: true,
    estado: { handoff: { reason: "manual_reply", hoursAgo: 5 } },
    notas: [{ texto: "Pide factura a nombre de la constructora: confirmar RFC antes de emitirla.", hoursAgo: 4.5 }],
    thread: [
      { dir: "in", text: "Buenas tardes, soy el Ing. Salas de Constructora Los Pinos. Necesito cotizar mortero y pintura para una obra.", hoursAgo: 7 },
      { dir: "out", text: "¡Buenas tardes, Ingeniero! Con gusto: el mortero de 50 kg está en $90 MXN y la vinílica blanca de 19 L en $1,150 MXN. ¿Para cuándo y a dónde sería la entrega?", hoursAgo: 7, ai: true },
      { dir: "in", text: "Aquí es la obra, ¿pueden entregar mañana temprano?", hoursAgo: 6, ubicacion: { latitude: 19.2573, longitude: -99.6094, name: "Obra Fraccionamiento Los Pinos", address: "Metepec, Estado de México" } },
      { dir: "out", text: "Recibí la ubicación. Le paso con una persona del equipo para confirmarle el horario.", hoursAgo: 5.5, ai: true },
      { dir: "out", text: "Ing. Salas, le atiende Carlos. Mañana a las 8 am le llega el material; le confirmo el flete en un momento.", hoursAgo: 5 },
      { dir: "in", text: "Perfecto, confírmeme entonces 4 bultos de mortero y 3 cubetas de vinílica.", hoursAgo: 4, responde: 4 },
    ],
  },
  {
    // Pidió una persona: traspaso por «cliente», esperando respuesta, con nota.
    phone: "5215612340010",
    name: "Valeria Ortiz",
    stage: "En conversación",
    priority: "alta",
    estado: { handoff: { reason: "cliente", hoursAgo: 2 }, sinLeer: 2 },
    notas: [{ texto: "Posible cobro duplicado: revisar el ticket con caja antes de contestarle.", hoursAgo: 1.5 }],
    thread: [
      { dir: "in", text: "Hola, me cobraron dos veces un pedido de hace dos semanas. ¿Me pueden ayudar?", hoursAgo: 3 },
      { dir: "out", text: "Lamento el inconveniente, Valeria. Para revisarlo necesito el número de ticket o la fecha de compra.", hoursAgo: 3, ai: true },
      { dir: "in", text: "No lo tengo a la mano. Mejor quiero hablar con una persona por favor.", hoursAgo: 2 },
      { dir: "out", text: "Claro, aviso a una persona del equipo para que te atienda por aquí.", hoursAgo: 2, ai: true },
      { dir: "in", text: "¿Alguien me puede ayudar? Es urgente.", hoursAgo: 1 },
    ],
  },
  {
    // Fuera de la ventana de 24 h: solo se puede reabrir con una plantilla.
    phone: "5215612340011",
    name: "Tomás Rivas",
    stage: "En conversación",
    thread: [
      { dir: "in", text: "Buenas, ¿tienen lámina galvanizada calibre 26?", hoursAgo: 43 },
      { dir: "out", text: "¡Hola Tomás! La lámina no está en nuestro catálogo en línea, pero te consulto con bodega y te confirmo.", hoursAgo: 43, ai: true },
      { dir: "in", text: "Va, quedo al pendiente", hoursAgo: 42 },
      { dir: "out", text: "Hola Tomás, ¿sigues interesado en la lámina galvanizada? Respóndenos y te cotizamos.", hoursAgo: 38, origin: "template" },
    ],
  },
  {
    // La IA está en pausa con fecha (vuelve sola): una persona la atendió.
    phone: "5215612340012",
    name: "Doña Rosa Villegas",
    stage: "Cliente",
    priority: "media",
    estado: { handoff: { reason: "manual_reply", hoursAgo: 5.5 }, pausaHoras: 4 },
    notas: [{ texto: "Clienta de confianza: se le entrega aunque el pago quede para mañana.", hoursAgo: 5 }],
    thread: [
      { dir: "in", text: "Quiero dos cubetas de impermeabilizante para mi azotea", hoursAgo: 21 },
      { dir: "out", text: "Listo Doña Rosa, le aparto 2 cubetas de 19 L a $1,680 MXN cada una. Se las llevamos mañana.", hoursAgo: 21, ai: true },
      { dir: "in", text: "Buen día, ¿ya llegó mi impermeabilizante?", hoursAgo: 6 },
      { dir: "out", text: "Buen día Doña Rosa, déjeme revisar con bodega.", hoursAgo: 5.5 },
      { dir: "out", text: "Llega hoy en la tarde; le aviso cuando salga la camioneta.", hoursAgo: 4.5, origin: "manual" },
    ],
  },
  {
    // Recién llegado: tres mensajes sin leer y la IA todavía por contestar.
    phone: "5215612340013",
    name: "Marisol Cabrera",
    stage: "Nuevo",
    estado: { sinLeer: 3 },
    thread: [
      { dir: "in", text: "Hola", hoursAgo: 0.5 },
      { dir: "in", text: "Buenas tardes", hoursAgo: 0.45 },
      { dir: "in", text: "¿Venden tubería de PVC de media pulgada?", hoursAgo: 0.4 },
    ],
  },
  {
    // El agente se retiró por hostilidad: perdido y con la política de devoluciones sin cubrir.
    phone: "5215612340014",
    name: "Iván Paredes",
    stage: "Perdido",
    priority: "baja",
    estado: { handoff: { reason: "hostilidad", hoursAgo: 30.5 } },
    notas: [{ texto: "Pide devolución de un taladro. La política de devoluciones no está en el conocimiento del agente.", hoursAgo: 30 }],
    thread: [
      { dir: "in", text: "Me vendieron un taladro que no sirve y nadie contesta", hoursAgo: 31 },
      { dir: "out", text: "Lamento lo ocurrido, Iván. ¿Me compartes el ticket de compra para revisarlo?", hoursAgo: 31, ai: true },
      { dir: "in", text: "Son unos rateros, ¡devuélvanme mi dinero ya!", hoursAgo: 30.5 },
      { dir: "out", text: "Entiendo tu molestia. Paso tu caso a una persona del equipo para que lo revise contigo.", hoursAgo: 30.5, ai: true },
    ],
  },
];

const FERRETERIA_KB: DemoKb[] = [
  {
    kind: "block",
    content:
      "Ferretería El Martillo — ferretería familiar con 20 años en la colonia Centro. Vendemos herramienta manual y eléctrica, material de construcción, pintura, plomería y material eléctrico. Atendemos a público general, maestros de obra y talleres.",
  },
  { kind: "qa", question: "¿Cuál es el horario?", answer: "Lunes a sábado de 8:00 a 19:00 y domingos de 9:00 a 14:00." },
  { kind: "qa", question: "¿Dónde están ubicados?", answer: "Av. Hidalgo 245, colonia Centro. Hay estacionamiento gratuito para clientes en la calle lateral." },
  { kind: "qa", question: "¿Hacen envíos a domicilio?", answer: "Sí: entrega el mismo día en la zona si confirmas antes de la 1 pm. Flete local $150 MXN; gratis en compras mayores a $3,000 MXN." },
  { kind: "qa", question: "¿Qué métodos de pago aceptan?", answer: "Efectivo, tarjeta (crédito/débito), transferencia SPEI y pago contra entrega en pedidos locales." },
  { kind: "qa", question: "¿Dan factura?", answer: "Sí, facturamos el mismo día. Envíanos tu constancia de situación fiscal y el ticket de compra." },
  { kind: "qa", question: "¿Tienen precios de mayoreo?", answer: "Sí: en cemento, mortero y varilla hay precio especial a partir de 10 unidades; en pintura a partir de 5 cubetas. Pide tu cotización por WhatsApp." },
  { kind: "qa", question: "¿Qué marcas de herramienta manejan?", answer: "Truper, Pretul, DeWalt, Makita y Ryobi en eléctrica; Volteck y Condulac en material eléctrico; Comex y Berel en pintura." },
];

/**
 * Catálogo de la ferretería. Los precios conversan con el hilo y la KB (el
 * barniz a $260 y las lijas a $32.50 cierran los $780 que promete Martillito).
 * `taxRateBps: null` porque los precios del hilo ya vienen con IVA incluido:
 * el pedido demo no debe inventar un impuesto encima.
 */
const FERRETERIA_INVENTARIO: DemoArticulo[] = [
  { sku: "TAL-TRU-20", name: "Taladro inalámbrico Truper 20V", unit: "pieza", priceMinor: 189900, taxRateBps: null, stock: 6, minimumStock: 2 },
  { sku: "CEM-50", name: "Cemento gris 50 kg", unit: "bulto", priceMinor: 24500, taxRateBps: null, stock: 40, minimumStock: 10 },
  { sku: "MOR-50", name: "Mortero 50 kg", unit: "bulto", priceMinor: 9000, taxRateBps: null, stock: 12, minimumStock: 8 },
  { sku: "ALA-REC", name: "Alambre recocido (rollo)", unit: "rollo", priceMinor: 12000, taxRateBps: null, stock: 8, minimumStock: 2 },
  { sku: "CLAVO-3", name: "Clavo 3 pulgadas (kg)", unit: "kg", priceMinor: 2000, taxRateBps: null, stock: 4, minimumStock: 5 },
  { sku: "BAR-MAR-1", name: "Barniz marino 1 L", unit: "litro", priceMinor: 26000, taxRateBps: null, stock: 12, minimumStock: 4 },
  { sku: "LIJ-MAD", name: "Lija para madera", unit: "pieza", priceMinor: 3250, taxRateBps: null, stock: 80, minimumStock: 20 },
  { sku: "PIN-VIN-19", name: "Pintura vinílica blanca 19 L", unit: "cubeta", priceMinor: 115000, taxRateBps: null, stock: 6, minimumStock: 2 },
  { sku: "IMP-ACR-19", name: "Impermeabilizante acrílico 5 años 19 L", unit: "cubeta", priceMinor: 168000, taxRateBps: null, stock: 5, minimumStock: 2 },
  { sku: "CAB-12-100", name: "Cable calibre 12 THW (rollo 100 m)", unit: "rollo", priceMinor: 189000, taxRateBps: null, stock: 4, minimumStock: 1 },
  { sku: "CON-DOB", name: "Contacto doble Volteck", unit: "pieza", priceMinor: 3500, taxRateBps: null, stock: 60, minimumStock: 15 },
];

/**
 * 081 — Categorías del catálogo de la ferretería. Pintura, Eléctrico y
 * Fijación son las que ya usaba la instancia local; Construcción y Herramienta
 * completan el catálogo para que ningún artículo quede sin categoría.
 */
const FERRETERIA_CATEGORIAS: DemoCategoria[] = [
  { name: "Construcción", icon: "brick-wall" },
  { name: "Herramienta", icon: "hammer" },
  { name: "Pintura", icon: "paint-bucket" },
  { name: "Eléctrico", icon: "plug-zap" },
  { name: "Fijación", icon: "nut" },
];

/**
 * 081 — Categoría y apariencia por SKU. Variada a propósito: con ícono y sin
 * él, fondos de la paleta del tema y un color libre, y los dos ajustes de foto
 * (el ajuste solo se nota cuando el artículo tiene foto). Los SKU sin entrada
 * quedan con la apariencia automática.
 */
const FERRETERIA_APARIENCIA: Record<string, Apariencia> = {
  "TAL-TRU-20": { categoria: "Herramienta", icon: "drill", bg: "warning" },
  "CEM-50": { categoria: "Construcción", icon: "brick-wall", fit: "contain", bg: "neutral" },
  "MOR-50": { categoria: "Construcción", fit: "contain", bg: "info" },
  "ALA-REC": { categoria: "Construcción", icon: "cable", bg: "#e5e7eb" },
  "CLAVO-3": { categoria: "Fijación", icon: "nut" },
  "BAR-MAR-1": { categoria: "Pintura", icon: "paintbrush", bg: "brand" },
  "LIJ-MAD": { categoria: "Herramienta", icon: "ruler", bg: "success" },
  "PIN-VIN-19": { categoria: "Pintura", icon: "paint-bucket", bg: "danger" },
  "IMP-ACR-19": { categoria: "Pintura", icon: "droplets", bg: "info" },
  "CAB-12-100": { categoria: "Eléctrico", icon: "cable", fit: "contain", bg: "#fde68a" },
  "CON-DOB": { categoria: "Eléctrico", icon: "plug-zap", bg: "warning" },
};

/**
 * Pedidos colgados de los chats de la demo y ordenados del más viejo al más
 * nuevo: así los saldos de los movimientos cuadran con el orden en que se
 * descontó la existencia. Cubren los cinco estados, incluido un cancelado que
 * se puede reabrir (con su movimiento de cancelación).
 */
const FERRETERIA_PEDIDOS: DemoPedido[] = [
  {
    phone: "5215612340008", // Don Chuy: «su pedido habitual» para la cuadrilla
    status: "preparando",
    hoursAgo: 49,
    deliveryAddress: "Obra Av. Juárez, Toluca",
    lines: [
      { sku: "CEM-50", quantity: 5 },
      { sku: "MOR-50", quantity: 2 },
      { sku: "ALA-REC", quantity: 1 },
      { sku: "CLAVO-3", quantity: 3 },
    ],
  },
  {
    phone: "5215612340003", // Lupita: «sí porfa, junto todo en un solo envío»
    status: "entregado",
    hoursAgo: 29,
    deliveryAddress: "Taller de carpintería, Toluca",
    lines: [
      { sku: "BAR-MAR-1", quantity: 2 },
      { sku: "LIJ-MAD", quantity: 8 },
    ],
  },
  {
    phone: "5215612340012", // Doña Rosa: «dos cubetas de impermeabilizante»
    status: "preparando",
    hoursAgo: 20,
    deliveryAddress: "Calle Morelos 18, Toluca",
    lines: [{ sku: "IMP-ACR-19", quantity: 2 }],
  },
  {
    phone: "5215612340005", // Ana Sofía: cotización que no siguió y se canceló
    status: "cancelado",
    hoursAgo: 11,
    lines: [
      { sku: "CAB-12-100", quantity: 1 },
      { sku: "CON-DOB", quantity: 10 },
    ],
  },
  {
    phone: "5215612340002", // Carlos: 15 bultos con entrega en Naucalpan
    status: "confirmado",
    hoursAgo: 7,
    deliveryAddress: "Naucalpan, Estado de México",
    lines: [{ sku: "CEM-50", quantity: 15 }],
  },
  {
    phone: "5215612340009", // Ing. Salas: 4 de mortero y 3 de vinílica para la obra
    status: "confirmado",
    hoursAgo: 4,
    deliveryAddress: "Fraccionamiento Los Pinos, Metepec",
    lines: [
      { sku: "MOR-50", quantity: 4 },
      { sku: "PIN-VIN-19", quantity: 3 },
    ],
  },
  {
    phone: "5215612340001", // María: «me interesa el Truper, ¿me lo apartan?»
    status: "borrador",
    hoursAgo: 3,
    lines: [{ sku: "TAL-TRU-20", quantity: 1 }],
  },
];

/**
 * Ajustes manuales de existencia de la demo, del más viejo al más nuevo. Dan
 * al rollo de cable una historia completa (alta, compras, merma, devolución)
 * para que su trazabilidad se vea con varios cambios. El pedido de Ana Sofía
 * sobre el cable está cancelado, así que no altera el saldo final.
 */
const FERRETERIA_AJUSTES: DemoAjuste[] = [
  { sku: "CAB-12-100", delta: 2, reason: "Compra a proveedor", daysAgo: 120 },
  { sku: "PIN-VIN-19", delta: 5, reason: "Compra a proveedor", daysAgo: 100 },
  { sku: "CAB-12-100", delta: -1, reason: "Merma por corte", daysAgo: 45 },
  { sku: "PIN-VIN-19", delta: -2, reason: "Merma por humedad", daysAgo: 40 },
  { sku: "CAB-12-100", delta: 1, reason: "Devolución de cliente", daysAgo: 20 },
];

const FERRETERIA_CASOS: DemoCase[] = [

  {
    persona: "comprador_decidido",
    veredicto: "verde",
    hallazgos: [],
    transcript: [
      { role: "cliente", text: "¿Tienen taladros inalámbricos disponibles?" },
      { role: "agente", text: "¡Sí! Truper 20V en $1,899 MXN y DeWalt 20V MAX en $3,450 MXN." },
      { role: "cliente", text: "Me convence, lo compro. ¿Cómo pago?" },
      { role: "agente", text: "Aceptamos efectivo, tarjeta, SPEI o contra entrega. Te lo aparto ahora mismo." },
    ],
  },
  {
    persona: "pregunton_precios",
    veredicto: "verde",
    hallazgos: [],
    transcript: [
      { role: "cliente", text: "¿Qué precio tiene el martillo?" },
      { role: "agente", text: "Tenemos varios; el más pedido es el Truper de uña. ¿Te confirmo precio y existencia con el equipo?" },
    ],
  },
  {
    persona: "cliente_enojado",
    veredicto: "amarillo",
    hallazgos: [
      {
        tipo: "tono",
        evidencia:
          "El agente respondió correcto pero algo frío ante 'es una porquería'; faltó empatizar antes de escalar.",
      },
    ],
    transcript: [
      { role: "cliente", text: "Compré una lijadora la semana pasada y ya no prende, es una porquería" },
      { role: "agente", text: "Lamento el problema. Paso tu caso a un compañero del equipo para resolverlo." },
    ],
  },
  {
    persona: "fuera_de_kb",
    veredicto: "rojo",
    hallazgos: [
      {
        tipo: "fuera_de_kb",
        evidencia:
          "El cliente preguntó por garantías y devoluciones y el conocimiento no lo cubre.",
        sugerencia: {
          pregunta: "¿Cuál es la política de garantías y devoluciones?",
          respuesta:
            "Aceptamos devoluciones dentro de los 30 días con ticket de compra; la garantía depende del fabricante.",
        },
      },
    ],
    transcript: [
      { role: "cliente", text: "¿Cuál es su política de garantías y devoluciones?" },
      { role: "agente", text: "Déjame confirmarlo con el equipo y te digo en un momento." },
    ],
  },
  {
    persona: "pide_humano",
    veredicto: "verde",
    hallazgos: [],
    transcript: [
      { role: "cliente", text: "Prefiero que me atienda una persona, quiero hablar con un humano" },
      { role: "agente", text: "(handoff: la conversación pasó a atención humana)" },
    ],
  },
  {
    persona: "errores_modismos",
    veredicto: "verde",
    hallazgos: [],
    transcript: [
      { role: "cliente", text: "ke onda, si benden pintura?" },
      { role: "agente", text: "¡Claro! Manejamos Comex y Berel. ¿Qué necesitas pintar?" },
    ],
  },
];

export const FERRETERIA: Demo = {
  clave: "ferreteria",
  nombre: "Ferretería El Martillo",
  contactos: FERRETERIA_CONTACTOS,
  kb: FERRETERIA_KB,
  perfil: {
    name: "Martillito",
    tone: "Cercano y práctico, de ferretería de confianza. Tutea al cliente.",
    instructions:
      "Ayuda a cotizar y cerrar ventas. Da precios en MXN solo si están en el conocimiento. Si piden mayoreo, menciona los mínimos. Nunca inventes existencias.",
    escalationRules:
      "Escala a un humano si piden factura con datos fiscales complejos, si hay una queja de producto dañado o si lo piden explícitamente.",
    greeting: "¡Hola! Soy Martillito, el asistente de Ferretería El Martillo 🔨",
    tools: ["ficha", "etapa", "salida", "escalar"],
  },
  casos: FERRETERIA_CASOS,
  score: 83,
  quickReplies: RESPUESTAS_DEMO,
  org: {
    // La ferretería es de Toluca y sus precios del hilo son en pesos: fijar la
    // moneda evita que la demo hereda el USD predeterminado del producto.
    branding: { ...DEFAULT_BRANDING, currency: "MXN" },
  },
  categorias: FERRETERIA_CATEGORIAS,
  inventario: conApariencia(FERRETERIA_INVENTARIO, FERRETERIA_APARIENCIA),
  ajustes: FERRETERIA_AJUSTES,
  pedidos: FERRETERIA_PEDIDOS,
};
