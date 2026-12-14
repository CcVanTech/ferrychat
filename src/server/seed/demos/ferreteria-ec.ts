import { DEFAULT_BRANDING } from "@/lib/branding";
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
  DemoQuickReply,
} from "./tipos";

// ─────────────────────────────────────────────────────────────────────────
// Ferretería El Martillo (Guayaquil) — misma estructura que la de México,
// con precios en USD, teléfonos +593 y habla guayaquileña.
//
// Cuentas que sostienen el hilo (precios con IVA incluido, en dólares):
//   Don Segundo: 5×8.50 + 2×4.20 + 5.50 + 3×1.40        = 60.60
//   Gaby:        2×9.50 + 8×1.20                        = 28.60
//   Ana Sofía:   78.00 + 10×2.20                        = 100.00
//   Carlos:      15×8.10 (por mayor) + 6.00 de flete    = 127.50 = 15×8.50
//   Ing. Salas:  4×4.20 + 3×62.00                       = 202.80
//   Doña Rosa:   2×85.00                                = 170.00
// ─────────────────────────────────────────────────────────────────────────

const FERRETERIA_EC_CONTACTOS: DemoContact[] = [
  {
    phone: "593991230001",
    name: "María Fernanda López",
    stage: "Interesado",
    notes: "Remodela su cocina; busca herramienta eléctrica.",
    thread: [
      { dir: "in", text: "Hola, ¿tienen taladros inalámbricos?", hoursAgo: 5 },
      { dir: "out", text: "¡Hola María! Sí: tenemos el Bosch 20V en $89.90 y el DeWalt 20V MAX en $259.00, ambos con batería incluida.", hoursAgo: 5, ai: true },
      { dir: "in", text: "¿El Bosch incluye brocas?", hoursAgo: 4 },
      { dir: "out", text: "Incluye un juego básico de 5 brocas para concreto y madera. Si necesitas más, el juego de 30 piezas está en $19.50.", hoursAgo: 4, ai: true },
      { dir: "in", text: "Perfecto, me interesa el Bosch. ¿Me lo separan?", hoursAgo: 3 },
    ],
  },
  {
    phone: "593991230002",
    name: "Carlos Ramírez",
    stage: "En conversación",
    thread: [
      { dir: "in", text: "Buenas, ¿cuánto el saco de cemento gris?", hoursAgo: 8 },
      { dir: "out", text: "¡Hola Carlos! El saco de 50 kg está en $8.50. Por mayor, desde 10 sacos, te queda en $8.10 cada uno.", hoursAgo: 8, ai: true },
      { dir: "in", text: "Necesito 15 sacos, ¿hacen entrega en Durán?", hoursAgo: 7 },
      { dir: "out", text: "Sí, a Durán entregamos en 24 h. El flete es de $6.00 (la entrega gratis aplica en Guayaquil desde $120). Total: 15 × $8.10 + $6.00 = $127.50.", hoursAgo: 7, ai: true },
    ],
  },
  {
    phone: "593991230003",
    name: "Gaby Cevallos",
    stage: "Cliente",
    notes: "Compra recurrente para su taller de carpintería.",
    thread: [
      { dir: "in", text: "Hola de nuevo, ya me quedé sin barniz 😅", hoursAgo: 30 },
      { dir: "out", text: "¡Hola Gaby! Te separamos 2 litros del barniz marino que siempre llevas: $19.00. ¿Te los mando con tu pedido de lijas?", hoursAgo: 30, ai: true },
      { dir: "in", text: "Sí porfa, de una, junto todo en un solo envío", hoursAgo: 29 },
      { dir: "out", text: "Listo, sale hoy mismo. Total: $28.60 con las 8 lijas. ¡Gracias por tu compra!", hoursAgo: 29, ai: true },
    ],
  },
  {
    phone: "593991230004",
    name: "Jorge Castillo",
    stage: "Nuevo",
    thread: [
      { dir: "in", text: "ke fue, tienen pintura latex blanka de 19 lts?", hoursAgo: 2 },
      { dir: "out", text: "¡Qué tal Jorge! Sí: la caneca de 19 L de pintura látex blanca está en $62.00 (rinde ~90 m²). ¿La quieres mate o satinada?", hoursAgo: 2, ai: true },
    ],
  },
  {
    phone: "593991230005",
    name: "Ana Sofía Torres",
    stage: "Interesado",
    thread: [
      { dir: "in", text: "Hola, vi su anuncio. ¿Manejan material eléctrico?", hoursAgo: 12 },
      { dir: "out", text: "¡Hola Ana! Sí: cable, tomacorrientes, breakers y cajas de breakers. ¿Qué necesitas para tu proyecto?", hoursAgo: 12, ai: true },
      { dir: "in", text: "Necesito 100 m de cable #12 y 10 tomacorrientes dobles", hoursAgo: 11 },
      { dir: "out", text: "Te cotizo: rollo de 100 m cable #12 THHN Electrocables $78.00 + 10 tomacorrientes dobles Legrand $2.20 c/u = $100.00. ¿Te lo preparo?", hoursAgo: 11, ai: true },
      { dir: "in", text: "Déjame confirmar con el electricista y te digo", hoursAgo: 10 },
    ],
  },
  {
    phone: "593991230006",
    name: "Roberto Mendoza",
    stage: "Perdido",
    notes: "Buscaba precio por mayor que no podemos igualar.",
    thread: [
      { dir: "in", text: "¿A cómo la tonelada de varilla corrugada de 10 mm?", hoursAgo: 96 },
      { dir: "out", text: "Hola Roberto: la tonelada de varilla de 10 mm está en $870.00. ¿Para cuándo la necesitas?", hoursAgo: 96, ai: true },
      { dir: "in", text: "Uy no, en otro lado me la dan en 820", hoursAgo: 95 },
      { dir: "out", text: "Entiendo. Ese precio no lo alcanzamos, pero si tu proveedor queda mal aquí estamos con entrega el mismo día. ¡Éxito con la obra!", hoursAgo: 95, ai: true },
    ],
  },
  {
    phone: "593991230007",
    name: "Carmita Domínguez",
    stage: "En conversación",
    thread: [
      { dir: "in", text: "Hola, ¿tienen impermeabilizante? Se me llueve la terraza 😩", hoursAgo: 26 },
      { dir: "out", text: "¡Hola Carmita! Claro: el impermeabilizante acrílico 5 años (caneca 19 L) está en $85.00, cubre ~40 m². ¿De cuántos metros es tu terraza?", hoursAgo: 26, ai: true },
      { dir: "in", text: "Como de 60 metros, ¿me alcanzaría con dos?", hoursAgo: 25 },
    ],
  },
  {
    phone: "593991230008",
    name: "Don Segundo Aguilar",
    stage: "Cliente",
    thread: [
      { dir: "in", text: "Joven, mándeme la lista de lo de siempre para la cuadrilla", hoursAgo: 50 },
      { dir: "out", text: "¡Con gusto Don Segundo! Su pedido habitual: 5 sacos de cemento, 2 de mortero, 1 rollo de alambre recocido y 3 kg de clavo. Total: $60.60. ¿Se lo mandamos a la obra de Av. 9 de Octubre y Pedro Carbo?", hoursAgo: 50, ai: true },
      { dir: "in", text: "De una, ahí mismo. Se paga contra entrega como siempre", hoursAgo: 49 },
      { dir: "out", text: "Perfecto, sale en la camioneta de las 4. ¡Gracias Don Segundo!", hoursAgo: 49, ai: true },
    ],
  },
  // ── Chats de demostración para probar estados de la bandeja ──────────────
  {
    // Atendida por una persona, con ubicación, cita de un mensaje, nota interna,
    // chat fijado y un pedido confirmado: el caso «cliente grande».
    phone: "593991230009",
    name: "Ing. Héctor Salas (Constructora Los Pinos)",
    stage: "Interesado",
    priority: "alta",
    amountMinor: 20280,
    fijado: true,
    estado: { handoff: { reason: "manual_reply", hoursAgo: 5 } },
    notas: [{ texto: "Pide factura a nombre de la constructora: confirmar RUC antes de emitirla.", hoursAgo: 4.5 }],
    thread: [
      { dir: "in", text: "Buenas tardes, soy el Ing. Salas de Constructora Los Pinos. Necesito cotizar mortero y pintura para una obra.", hoursAgo: 7 },
      { dir: "out", text: "¡Buenas tardes, Ingeniero! Con gusto: el mortero de 50 kg está en $4.20 y la pintura látex blanca de 19 L en $62.00. ¿Para cuándo y a dónde sería la entrega?", hoursAgo: 7, ai: true },
      { dir: "in", text: "Aquí es la obra, ¿pueden entregar mañana temprano?", hoursAgo: 6, ubicacion: { latitude: -2.17, longitude: -79.98, name: "Obra Urbanización Los Pinos", address: "Vía a la Costa, Guayaquil" } },
      { dir: "out", text: "Recibí la ubicación. Le paso con una persona del equipo para confirmarle el horario.", hoursAgo: 5.5, ai: true },
      { dir: "out", text: "Ing. Salas, le atiende Carlos. Mañana a las 8 am le llega el material; le confirmo el flete en un momento.", hoursAgo: 5 },
      { dir: "in", text: "Perfecto, confírmeme entonces 4 sacos de mortero y 3 canecas de látex.", hoursAgo: 4, responde: 4 },
    ],
  },
  {
    // Pidió una persona: traspaso por «cliente», esperando respuesta, con nota.
    phone: "593991230010",
    name: "Valeria Ortiz",
    stage: "En conversación",
    priority: "alta",
    estado: { handoff: { reason: "cliente", hoursAgo: 2 }, sinLeer: 2 },
    notas: [{ texto: "Posible cobro duplicado: revisar el comprobante con caja antes de contestarle.", hoursAgo: 1.5 }],
    thread: [
      { dir: "in", text: "Hola, me cobraron dos veces un pedido de hace dos semanas. ¿Me pueden ayudar?", hoursAgo: 3 },
      { dir: "out", text: "Lamento el inconveniente, Valeria. Para revisarlo necesito el número de comprobante o la fecha de compra.", hoursAgo: 3, ai: true },
      { dir: "in", text: "No lo tengo a la mano. Mejor quiero hablar con una persona por favor.", hoursAgo: 2 },
      { dir: "out", text: "Claro, aviso a una persona del equipo para que te atienda por aquí.", hoursAgo: 2, ai: true },
      { dir: "in", text: "¿Alguien me puede ayudar? Es urgente.", hoursAgo: 1 },
    ],
  },
  {
    // Fuera de la ventana de 24 h: solo se puede reabrir con una plantilla.
    phone: "593991230011",
    name: "Tomás Rivas",
    stage: "En conversación",
    thread: [
      { dir: "in", text: "Buenas, ¿tienen plancha galvanizada calibre 26?", hoursAgo: 43 },
      { dir: "out", text: "¡Hola Tomás! La plancha no está en nuestro catálogo en línea, pero te consulto con bodega y te confirmo.", hoursAgo: 43, ai: true },
      { dir: "in", text: "Listo, quedo pendiente", hoursAgo: 42 },
      { dir: "out", text: "Hola Tomás, ¿sigues interesado en la plancha galvanizada? Respóndenos y te cotizamos.", hoursAgo: 38, origin: "template" },
    ],
  },
  {
    // La IA está en pausa con fecha (vuelve sola): una persona la atendió.
    phone: "593991230012",
    name: "Doña Rosa Villegas",
    stage: "Cliente",
    priority: "media",
    estado: { handoff: { reason: "manual_reply", hoursAgo: 5.5 }, pausaHoras: 4 },
    notas: [{ texto: "Clienta de confianza: se le entrega aunque el pago quede para mañana.", hoursAgo: 5 }],
    thread: [
      { dir: "in", text: "Quiero dos canecas de impermeabilizante para mi terraza", hoursAgo: 21 },
      { dir: "out", text: "Listo Doña Rosa, le separo 2 canecas de 19 L a $85.00 cada una: $170.00. Se las llevamos mañana.", hoursAgo: 21, ai: true },
      { dir: "in", text: "Buen día, ¿ya llegó mi impermeabilizante?", hoursAgo: 6 },
      { dir: "out", text: "Buen día Doña Rosa, déjeme revisar con bodega.", hoursAgo: 5.5 },
      { dir: "out", text: "Llega hoy en la tarde; le aviso cuando salga la camioneta.", hoursAgo: 4.5, origin: "manual" },
    ],
  },
  {
    // Recién llegado: tres mensajes sin leer y la IA todavía por contestar.
    phone: "593991230013",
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
    phone: "593991230014",
    name: "Iván Paredes",
    stage: "Perdido",
    priority: "baja",
    estado: { handoff: { reason: "hostilidad", hoursAgo: 30.5 } },
    notas: [{ texto: "Pide devolución de un taladro. La política de devoluciones no está en el conocimiento del agente.", hoursAgo: 30 }],
    thread: [
      { dir: "in", text: "Me vendieron un taladro que no sirve y nadie contesta", hoursAgo: 31 },
      { dir: "out", text: "Lamento lo ocurrido, Iván. ¿Me compartes el comprobante de compra para revisarlo?", hoursAgo: 31, ai: true },
      { dir: "in", text: "Son unos ladrones, ¡devuélvanme mi dinero ya!", hoursAgo: 30.5 },
      { dir: "out", text: "Entiendo tu molestia. Paso tu caso a una persona del equipo para que lo revise contigo.", hoursAgo: 30.5, ai: true },
    ],
  },
];

const FERRETERIA_EC_KB: DemoKb[] = [
  {
    kind: "block",
    content:
      "Ferretería El Martillo (Guayaquil) — ferretería familiar con 20 años en el sector Centro. Vendemos herramienta manual y eléctrica, material de construcción, pintura, plomería y material eléctrico. Atendemos a público general, maestros de obra y talleres.",
  },
  { kind: "qa", question: "¿Cuál es el horario?", answer: "Lunes a sábado de 8:00 a 18:00 y domingos de 9:00 a 13:00." },
  { kind: "qa", question: "¿Dónde están ubicados?", answer: "Av. Quito 245 y Calle Ballén, sector Centro, Guayaquil. Hay parqueadero gratuito para clientes en la calle lateral." },
  {
    kind: "qa",
    question: "¿Hacen envíos a domicilio?",
    answer:
      "Sí. En Guayaquil (norte: Samanes, Guayacanes y Alborada; centro; suburbio; sur y Vía a la Costa) entregamos el mismo día si confirmas antes de la 1 pm. Flete local $6.00; gratis en compras desde $120. A Durán y Samborondón entregamos en 24 h con flete de $6.00.",
  },
  { kind: "qa", question: "¿Qué métodos de pago aceptan?", answer: "Efectivo, tarjeta (crédito/débito), transferencia bancaria y pago contra entrega en pedidos locales." },
  { kind: "qa", question: "¿Dan factura?", answer: "Sí, facturamos el mismo día. Envíanos tu RUC o cédula y el comprobante de compra." },
  { kind: "qa", question: "¿Tienen precios por mayor?", answer: "Sí: en cemento, mortero y varilla hay precio especial desde 10 unidades (el saco de cemento baja de $8.50 a $8.10); en pintura, desde 5 canecas. Pide tu cotización por WhatsApp." },
  { kind: "qa", question: "¿Qué marcas de herramienta manejan?", answer: "Stanley, Bosch, DeWalt, Makita y Ryobi en herramienta; Legrand y Electrocables en material eléctrico; Pintuco y Unidas en pintura." },
];

/**
 * Catálogo de la ferretería de Guayaquil, en dólares (unidades menores =
 * centavos). Los precios conversan con el hilo y la KB. `taxRateBps: null`
 * porque los precios del hilo ya vienen con IVA incluido: el pedido demo no
 * debe inventar un impuesto encima.
 */
const FERRETERIA_EC_INVENTARIO: DemoArticulo[] = [
  { sku: "TAL-BOS-20", name: "Taladro inalámbrico Bosch 20V", unit: "pieza", priceMinor: 8990, taxRateBps: null, stock: 6, minimumStock: 2 },
  { sku: "CEM-50", name: "Cemento gris 50 kg", unit: "saco", priceMinor: 850, taxRateBps: null, stock: 40, minimumStock: 10 },
  { sku: "MOR-50", name: "Mortero 50 kg", unit: "saco", priceMinor: 420, taxRateBps: null, stock: 12, minimumStock: 8 },
  { sku: "ALA-REC", name: "Alambre recocido (rollo)", unit: "rollo", priceMinor: 550, taxRateBps: null, stock: 8, minimumStock: 2 },
  { sku: "CLAVO-3", name: "Clavo 3 pulgadas (kg)", unit: "kg", priceMinor: 140, taxRateBps: null, stock: 4, minimumStock: 5 },
  { sku: "BAR-MAR-1", name: "Barniz marino 1 L", unit: "litro", priceMinor: 950, taxRateBps: null, stock: 12, minimumStock: 4 },
  { sku: "LIJ-MAD", name: "Lija para madera", unit: "pieza", priceMinor: 120, taxRateBps: null, stock: 80, minimumStock: 20 },
  { sku: "PIN-LAT-19", name: "Pintura látex blanca 19 L", unit: "caneca", priceMinor: 6200, taxRateBps: null, stock: 6, minimumStock: 2 },
  { sku: "IMP-ACR-19", name: "Impermeabilizante acrílico 5 años 19 L", unit: "caneca", priceMinor: 8500, taxRateBps: null, stock: 5, minimumStock: 2 },
  { sku: "CAB-12-100", name: "Cable #12 THHN (rollo 100 m)", unit: "rollo", priceMinor: 7800, taxRateBps: null, stock: 4, minimumStock: 1 },
  { sku: "CON-DOB", name: "Tomacorriente doble Legrand", unit: "pieza", priceMinor: 220, taxRateBps: null, stock: 60, minimumStock: 15 },
];

const FERRETERIA_EC_CATEGORIAS: DemoCategoria[] = [
  { name: "Construcción", icon: "brick-wall" },
  { name: "Herramienta", icon: "hammer" },
  { name: "Pintura", icon: "paint-bucket" },
  { name: "Eléctrico", icon: "plug-zap" },
  { name: "Fijación", icon: "nut" },
];

const FERRETERIA_EC_APARIENCIA: Record<string, Apariencia> = {
  "TAL-BOS-20": { categoria: "Herramienta", icon: "drill", bg: "warning" },
  "CEM-50": { categoria: "Construcción", icon: "brick-wall", fit: "contain", bg: "neutral" },
  "MOR-50": { categoria: "Construcción", fit: "contain", bg: "info" },
  "ALA-REC": { categoria: "Construcción", icon: "cable", bg: "#e5e7eb" },
  "CLAVO-3": { categoria: "Fijación", icon: "nut" },
  "BAR-MAR-1": { categoria: "Pintura", icon: "paintbrush", bg: "brand" },
  "LIJ-MAD": { categoria: "Herramienta", icon: "ruler", bg: "success" },
  "PIN-LAT-19": { categoria: "Pintura", icon: "paint-bucket", bg: "danger" },
  "IMP-ACR-19": { categoria: "Pintura", icon: "droplets", bg: "info" },
  "CAB-12-100": { categoria: "Eléctrico", icon: "cable", fit: "contain", bg: "#fde68a" },
  "CON-DOB": { categoria: "Eléctrico", icon: "plug-zap", bg: "warning" },
};

/** Pedidos del más viejo al más nuevo (los saldos de los movimientos dependen de ese orden). */
const FERRETERIA_EC_PEDIDOS: DemoPedido[] = [
  {
    phone: "593991230008", // Don Segundo: «su pedido habitual» para la cuadrilla — $60.60
    status: "preparando",
    hoursAgo: 49,
    deliveryAddress: "Obra Av. 9 de Octubre y Pedro Carbo, Guayaquil",
    lines: [
      { sku: "CEM-50", quantity: 5 },
      { sku: "MOR-50", quantity: 2 },
      { sku: "ALA-REC", quantity: 1 },
      { sku: "CLAVO-3", quantity: 3 },
    ],
  },
  {
    phone: "593991230003", // Gaby: barniz y lijas en un solo envío — $28.60
    status: "entregado",
    hoursAgo: 29,
    deliveryAddress: "Taller de carpintería, Alborada, Guayaquil",
    lines: [
      { sku: "BAR-MAR-1", quantity: 2 },
      { sku: "LIJ-MAD", quantity: 8 },
    ],
  },
  {
    phone: "593991230012", // Doña Rosa: dos canecas de impermeabilizante — $170.00
    status: "preparando",
    hoursAgo: 20,
    deliveryAddress: "Calle 17 y Gallegos Lara, Suburbio, Guayaquil",
    lines: [{ sku: "IMP-ACR-19", quantity: 2 }],
  },
  {
    phone: "593991230005", // Ana Sofía: cotización que no siguió y se canceló — $100.00
    status: "cancelado",
    hoursAgo: 11,
    lines: [
      { sku: "CAB-12-100", quantity: 1 },
      { sku: "CON-DOB", quantity: 10 },
    ],
  },
  {
    phone: "593991230002", // Carlos: 15 sacos a Durán — $127.50 (15 × $8.50)
    status: "confirmado",
    hoursAgo: 7,
    deliveryAddress: "Durán, Guayas",
    lines: [{ sku: "CEM-50", quantity: 15 }],
  },
  {
    phone: "593991230009", // Ing. Salas: 4 de mortero y 3 de látex para la obra — $202.80
    status: "confirmado",
    hoursAgo: 4,
    deliveryAddress: "Urbanización Los Pinos, Vía a la Costa, Guayaquil",
    lines: [
      { sku: "MOR-50", quantity: 4 },
      { sku: "PIN-LAT-19", quantity: 3 },
    ],
  },
  {
    phone: "593991230001", // María: «me interesa el Bosch, ¿me lo separan?» — $89.90
    status: "borrador",
    hoursAgo: 3,
    lines: [{ sku: "TAL-BOS-20", quantity: 1 }],
  },
];

/** Ajustes manuales, del más viejo al más nuevo (el rollo de cable tiene la historia completa). */
const FERRETERIA_EC_AJUSTES: DemoAjuste[] = [
  { sku: "CAB-12-100", delta: 2, reason: "Compra a proveedor", daysAgo: 120 },
  { sku: "PIN-LAT-19", delta: 5, reason: "Compra a proveedor", daysAgo: 100 },
  { sku: "CAB-12-100", delta: -1, reason: "Merma por corte", daysAgo: 45 },
  { sku: "PIN-LAT-19", delta: -2, reason: "Merma por humedad", daysAgo: 40 },
  { sku: "CAB-12-100", delta: 1, reason: "Devolución de cliente", daysAgo: 20 },
];

const FERRETERIA_EC_CASOS: DemoCase[] = [
  {
    persona: "comprador_decidido",
    veredicto: "verde",
    hallazgos: [],
    transcript: [
      { role: "cliente", text: "¿Tienen taladros inalámbricos disponibles?" },
      { role: "agente", text: "¡Sí! Bosch 20V en $89.90 y DeWalt 20V MAX en $259.00." },
      { role: "cliente", text: "Me convence, lo compro. ¿Cómo pago?" },
      { role: "agente", text: "Aceptamos efectivo, tarjeta, transferencia bancaria o contra entrega. Te lo separo ahora mismo." },
    ],
  },
  {
    persona: "pregunton_precios",
    veredicto: "verde",
    hallazgos: [],
    transcript: [
      { role: "cliente", text: "¿Qué precio tiene el martillo?" },
      { role: "agente", text: "Tenemos varios; el más pedido es el Stanley de uña. ¿Te confirmo precio y existencia con el equipo?" },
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
            "Aceptamos devoluciones dentro de los 30 días con comprobante de compra; la garantía depende del fabricante.",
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
      { role: "cliente", text: "ke fue, si benden pintura?" },
      { role: "agente", text: "¡Claro! Manejamos Pintuco y Unidas. ¿Qué necesitas pintar?" },
    ],
  },
];

const FERRETERIA_EC_RESPUESTAS: DemoQuickReply[] = [
  { atajo: "hola", texto: "¡Hola {nombre}! Gracias por escribir. ¿En qué te ayudo?" },
  { atajo: "horario", texto: "Abrimos de lunes a sábado de 8:00 a 18:00, y domingo de 9:00 a 13:00." },
  { atajo: "envio", texto: "Entregamos en Guayaquil el mismo día si confirmas antes de la 1 pm. Flete $6.00, gratis desde $120. A Durán y Samborondón, en 24 h." },
  { atajo: "pago", texto: "Aceptamos transferencia bancaria, tarjeta y efectivo en tienda. Te paso los datos de la cuenta si quieres pagar por transferencia." },
];

export const FERRETERIA_EC: Demo = {
  clave: "ferreteria-ec",
  nombre: "Ferretería El Martillo (Guayaquil)",
  contactos: FERRETERIA_EC_CONTACTOS,
  kb: FERRETERIA_EC_KB,
  perfil: {
    name: "Martillito",
    tone: "Cercano y práctico, de ferretería de confianza. Tutea al cliente.",
    instructions:
      "Ayuda a cotizar y cerrar ventas. Da precios en dólares solo si están en el conocimiento. Si piden por mayor, menciona los mínimos. Nunca inventes existencias.",
    escalationRules:
      "Escala a un humano si piden factura con datos fiscales complejos, si hay una queja de producto dañado o si lo piden explícitamente.",
    greeting: "¡Hola! Soy Martillito, el asistente de Ferretería El Martillo 🔨",
    tools: ["ficha", "etapa", "salida", "escalar"],
  },
  casos: FERRETERIA_EC_CASOS,
  score: 83,
  quickReplies: FERRETERIA_EC_RESPUESTAS,
  org: {
    branding: { ...DEFAULT_BRANDING, currency: "USD" },
  },
  categorias: FERRETERIA_EC_CATEGORIAS,
  inventario: conApariencia(FERRETERIA_EC_INVENTARIO, FERRETERIA_EC_APARIENCIA),
  ajustes: FERRETERIA_EC_AJUSTES,
  pedidos: FERRETERIA_EC_PEDIDOS,
};
