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
} from "./tipos";

// ─────────────────────────────────────────────────────────────────────────
// Comarca Travel — agencia de viajes
// ─────────────────────────────────────────────────────────────────────────

const AGENCIA_CONTACTOS: DemoContact[] = [
  {
    phone: "593985550001",
    name: "Laura Méndez",
    stage: "Interesado",
    notes: "Cancún en julio, 4 personas, desde Quito.",
    thread: [
      { dir: "in", text: "Hola, quiero viajar a Cancún en julio con mi familia. ¿Me pueden cotizar?", hoursAgo: 5 },
      { dir: "out", text: "¡Hola Laura! Soy Sofía, de Comarca Travel 🌎 Claro que sí. ¿Cuántas personas viajarían y desde qué ciudad salen?", hoursAgo: 5, ai: true },
      { dir: "in", text: "Somos 4, salimos de Quito. Buscamos 5 noches todo incluido.", hoursAgo: 4 },
      { dir: "out", text: "Para 4 personas, 5 noches todo incluido, tenemos opciones desde $1,050 por persona en ocupación doble. ¿Les acomoda la primera quincena de julio?", hoursAgo: 4, ai: true },
      { dir: "in", text: "Sí, del 10 al 15. ¿Qué incluye?", hoursAgo: 3 },
    ],
  },
  {
    phone: "593995550002",
    name: "Diego Ramírez",
    stage: "En conversación",
    notes: "Grupo de 10 a Punta Cana; requiere asesor.",
    thread: [
      { dir: "in", text: "Hola, somos un grupo de 10 amigos y queremos Punta Cana en agosto.", hoursAgo: 8 },
      { dir: "out", text: "¡Hola Diego! Para grupos de 10 o más, un asesor arma una propuesta especial. ¿Me compartes fechas y desde qué ciudad salen?", hoursAgo: 8, ai: true },
      { dir: "in", text: "Salimos de Guayaquil, del 5 al 12 de agosto.", hoursAgo: 7 },
      { dir: "out", text: "Gracias. Ya le pasé el caso a un asesor para la propuesta del grupo. Te contacta por aquí.", hoursAgo: 7, ai: true },
    ],
  },
  {
    phone: "593965550003",
    name: "Ana Torres",
    stage: "Interesado",
    notes: "Luna de miel en Europa, 12 días, USD 4,000 por persona.",
    thread: [
      { dir: "in", text: "Hola, queremos ir a Europa de luna de miel. ¿Qué nos recomiendan?", hoursAgo: 12 },
      { dir: "out", text: "¡Felicidades! Para luna de miel, París y Roma son los más pedidos. ¿Cuántos días tienen y qué presupuesto aproximado?", hoursAgo: 12, ai: true },
      { dir: "in", text: "Unos 12 días, presupuesto 4 mil dólares por persona.", hoursAgo: 11 },
      { dir: "out", text: "Con ese presupuesto podemos armar París + Roma con vuelos y hoteles 4★. ¿Prefieren mayo o septiembre?", hoursAgo: 11, ai: true },
    ],
  },
  {
    phone: "593975550004",
    name: "Roberto Díaz",
    stage: "Nuevo",
    notes: "Pregunta por visa para Estados Unidos.",
    thread: [
      { dir: "in", text: "¿Ustedes tramitan la visa para Estados Unidos?", hoursAgo: 26 },
      { dir: "out", text: "En Comarca Travel orientamos sobre los requisitos, pero no tramitamos visas. Te recomiendo confirmar con la embajada o consulado. ¿Te ayudo con el viaje a EE. UU.?", hoursAgo: 26, ai: true },
      { dir: "in", text: "Sí, quiero ir a Orlando con mi familia.", hoursAgo: 25 },
    ],
  },
  {
    phone: "593935550005",
    name: "Sofía Ruiz",
    stage: "Cliente",
    notes: "Quiere cancelar una reserva a Los Cabos.",
    thread: [
      { dir: "in", text: "Hola, tengo una reserva a Los Cabos y necesito cancelar.", hoursAgo: 50 },
      { dir: "out", text: "Lamento que no se pueda. Para revisar las condiciones de tu reserva, un asesor te atiende por aquí.", hoursAgo: 50, ai: true },
      { dir: "in", text: "Gracias, quedo pendiente.", hoursAgo: 49 },
    ],
  },
  {
    phone: "593945550006",
    name: "Jorge Luna",
    stage: "Nuevo",
    notes: "Crucero en diciembre, 2 personas.",
    thread: [
      { dir: "in", text: "ke onda, si venden cruceros?", hoursAgo: 2 },
      { dir: "out", text: "¡Qué tal Jorge! Sí, manejamos cruceros desde Miami y Galveston. ¿Para cuántas personas y en qué fechas?", hoursAgo: 2, ai: true },
      { dir: "in", text: "Somos 2, en diciembre.", hoursAgo: 1 },
    ],
  },
];

const AGENCIA_KB: DemoKb[] = [
  {
    kind: "block",
    content:
      "Comarca Travel es una agencia de viajes con 12 años de experiencia en Quito, Ecuador. Diseña viajes a medida y vende paquetes, vuelos, hoteles, cruceros y experiencias. Especialidades: playa, ciudad, luna de miel, familia, aventura y grupos. Destinos principales: Cancún, Riviera Maya, Los Cabos, Punta Cana, Orlando, Madrid, París, Roma, Cartagena y Machu Picchu. Atiende a todo Ecuador; salidas habituales desde Quito y Guayaquil. Horario: lunes a viernes de 9:00 a 19:00; sábados de 10:00 a 14:00. Contacto: WhatsApp de atención y reservas@comarcatravel.ec (DEMO). Precios en dólares estadounidenses (USD).",
  },
  {
    kind: "block",
    content:
      "Servicios y precios DEMO por persona, en dólares estadounidenses (USD), en ocupación doble, sujetos a disponibilidad y temporada: Cancún / Riviera Maya, 5 noches todo incluido desde $1,050; Los Cabos, 4 noches con desayuno desde $860; Punta Cana, 5 noches todo incluido desde $1,200; Orlando, 5 noches con vuelo y 2 días de parques desde $1,840; Madrid, 6 noches con vuelo y hotel desde $1,670; París, 6 noches con vuelo y hotel desde $1,930; Roma, 5 noches con vuelo y hotel desde $1,750; Cartagena, 4 noches con desayuno desde $1,000; Machu Picchu, 5 noches con vuelo, tren y hotel desde $1,530. También vendemos vuelos sueltos, hoteles, cruceros desde Miami y Galveston, tours y grupos de hasta 10 personas.",
  },
  {
    kind: "block",
    content:
      "Políticas: cotización gratuita y sin compromiso. Apartado con 30% del total; el saldo se liquida 15 días antes de la salida. Formas de pago: transferencia bancaria local, tarjeta de crédito/débito y pagos diferidos a 3, 6 y 9 meses con bancos participantes en Ecuador. Precios en USD, sujetos a disponibilidad y cambio hasta la confirmación. Cancelaciones: más de 30 días antes, 10% de penalización; de 15 a 29 días, 30%; de 7 a 14 días, 50%; menos de 7 días, sin reembolso. Algunos proveedores aplican condiciones distintas; un asesor las confirma por escrito antes de reservar. Documentación: pasaporte con vigencia mínima de 6 meses para viajes internacionales; visa y requisitos sanitarios según el destino. Comarca Travel orienta, no tramita visas. Seguro de viaje opcional, aproximadamente 5% del costo; algunos paquetes lo incluyen.",
  },
  { kind: "qa", question: "¿Qué destinos manejan?", answer: "Cancún, Riviera Maya, Los Cabos, Punta Cana, Orlando, Madrid, París, Roma, Cartagena y Machu Picchu. Si el destino no está en la lista, un asesor lo cotiza con nuestros proveedores." },
  { kind: "qa", question: "¿Cobran por cotizar?", answer: "No. La cotización es gratuita y sin compromiso." },
  { kind: "qa", question: "¿Cómo aparto mi viaje?", answer: "Se aparta con el 30% del total. El saldo se liquida 15 días antes de la salida. Un asesor te manda el desglose y el siguiente paso." },
  { kind: "qa", question: "¿Puedo pagar a plazos?", answer: "Sí, con pagos diferidos a 3, 6 y 9 meses con bancos participantes en Ecuador, y con tarjeta o transferencia bancaria local. Un asesor te confirma las opciones según el monto y el proveedor." },
  { kind: "qa", question: "¿Qué documentos necesito para viajar?", answer: "Pasaporte con vigencia mínima de 6 meses para viajes internacionales, visa cuando el destino la exige y requisitos sanitarios vigentes. Confirma siempre con la embajada o consulado; Comarca Travel orienta, pero no tramita visas." },
  { kind: "qa", question: "¿Puedo cancelar o cambiar mi viaje?", answer: "Sí, con estas condiciones: más de 30 días antes, 10% de penalización; de 15 a 29 días, 30%; de 7 a 14 días, 50%; menos de 7 días, sin reembolso. Algunos proveedores aplican condiciones distintas; un asesor las confirma antes de reservar." },
  { kind: "qa", question: "¿Manejan viajes en grupo?", answer: "Sí: familiares, escolares y corporativos de hasta 10 personas. Para grupos más grandes, un asesor te arma una propuesta especial." },
  { kind: "qa", question: "¿Hacen trámites de visa?", answer: "Orientamos sobre los requisitos de cada destino, pero no tramitamos visas. Confirma con la embajada o consulado correspondiente." },
  { kind: "qa", question: "¿Incluyen seguro de viaje?", answer: "Es opcional, aproximadamente 5% del costo del viaje; algunos paquetes lo incluyen. Un asesor te detalla qué cubre." },
  { kind: "qa", question: "¿Cuánto tardan en cotizar?", answer: "En horario de atención respondemos el mismo día si escribes antes de las 14:00. Fuera de horario, un asesor te responde al abrir." },
];

/**
 * Catálogo de servicios de la agencia, en dólares (centavos en `priceMinor`).
 * La «existencia» son los cupos disponibles. Son datos sintéticos de
 * demostración: los precios de los paquetes conversan con la KB y la tasa de
 * IVA está mezclada a propósito para probar totales con y sin impuesto.
 * `TRAS-AER-GYE` está agotado y `HOSP-CUE-2N` / `BOL-UIO-GAL` quedan bajo su
 * mínimo para que las alertas de existencia tengan casos.
 */
const AGENCIA_INVENTARIO: DemoArticulo[] = [
  { sku: "TOUR-GAL-4D", name: "Tour Galápagos 4 días / 3 noches", unit: "persona", priceMinor: 118000, taxRateBps: 1500, stock: 12, minimumStock: 4 },
  { sku: "TOUR-QUI-CIU", name: "Tour ciudad Quito colonial (medio día)", unit: "persona", priceMinor: 3500, taxRateBps: 1500, stock: 40, minimumStock: 10 },
  { sku: "TRAS-AER-UIO", name: "Traslado aeropuerto Quito – hotel", unit: "traslado", priceMinor: 3000, taxRateBps: 1500, stock: 60, minimumStock: 15 },
  { sku: "TRAS-AER-GYE", name: "Traslado aeropuerto Guayaquil – hotel", unit: "traslado", priceMinor: 2800, taxRateBps: 1500, stock: 0, minimumStock: 10 },
  { sku: "HOSP-BAN-2N", name: "Hospedaje en Baños, habitación doble", unit: "noche", priceMinor: 8500, taxRateBps: 1500, stock: 14, minimumStock: 5 },
  { sku: "HOSP-CUE-2N", name: "Hospedaje en Cuenca, habitación doble", unit: "noche", priceMinor: 7200, taxRateBps: 1500, stock: 5, minimumStock: 5 },
  { sku: "BOL-UIO-MIA", name: "Boleto Quito – Miami, ida y vuelta", unit: "boleto", priceMinor: 52000, taxRateBps: null, stock: 8, minimumStock: 3 },
  { sku: "BOL-GYE-MAD", name: "Boleto Guayaquil – Madrid, ida y vuelta", unit: "boleto", priceMinor: 98000, taxRateBps: null, stock: 6, minimumStock: 2 },
  { sku: "BOL-UIO-GAL", name: "Boleto Quito – Galápagos, ida y vuelta", unit: "boleto", priceMinor: 42000, taxRateBps: null, stock: 2, minimumStock: 4 },
  { sku: "SEG-VIA-INT", name: "Seguro de asistencia en viaje internacional", unit: "seguro", priceMinor: 4500, taxRateBps: null, stock: 100, minimumStock: 20 },
  { sku: "PAQ-CAB-4N", name: "Paquete Los Cabos, 4 noches con desayuno", unit: "paquete", priceMinor: 86000, taxRateBps: null, stock: 8, minimumStock: 2 },
  { sku: "PAQ-CUN-5N", name: "Paquete Cancún, 5 noches todo incluido", unit: "paquete", priceMinor: 105000, taxRateBps: null, stock: 12, minimumStock: 4 },
  { sku: "PAQ-PUJ-5N", name: "Paquete Punta Cana, 5 noches todo incluido", unit: "paquete", priceMinor: 120000, taxRateBps: null, stock: 12, minimumStock: 4 },
  { sku: "PAQ-ORL-5N", name: "Paquete Orlando, 5 noches con vuelo y parques", unit: "paquete", priceMinor: 184000, taxRateBps: null, stock: 6, minimumStock: 2 },
  { sku: "PAQ-PAR-6N", name: "Paquete París, 6 noches con vuelo y hotel", unit: "paquete", priceMinor: 193000, taxRateBps: null, stock: 4, minimumStock: 2 },
  { sku: "PAQ-MAD-6N", name: "Paquete Madrid, 6 noches con vuelo y hotel", unit: "paquete", priceMinor: 167000, taxRateBps: null, stock: 5, minimumStock: 2 },
];

/** Ajustes de cupo de la agencia, del más viejo al más nuevo. */
const AGENCIA_AJUSTES: DemoAjuste[] = [
  { sku: "PAQ-CUN-5N", delta: 4, reason: "Ampliación de cupo con el proveedor", daysAgo: 90 },
  { sku: "HOSP-CUE-2N", delta: -2, reason: "Cupo liberado al proveedor", daysAgo: 30 },
];

/**
 * Pedidos de la agencia colgados de sus chats, del más viejo al más nuevo
 * (como la ferretería). Cubren borrador, confirmado, preparando y cancelado.
 */
/** 081 — Categorías y apariencia del catálogo de la agencia (ver `FERRETERIA_APARIENCIA`). */
const AGENCIA_CATEGORIAS: DemoCategoria[] = [
  { name: "Paquetes", icon: "luggage" },
  { name: "Tours", icon: "compass" },
  { name: "Boletos", icon: "plane" },
  { name: "Hospedaje", icon: "bed-double" },
  { name: "Traslados y seguros", icon: "car" },
];

const AGENCIA_APARIENCIA: Record<string, Apariencia> = {
  "TOUR-GAL-4D": { categoria: "Tours", icon: "ship", bg: "info" },
  "TOUR-QUI-CIU": { categoria: "Tours", icon: "map", bg: "warning" },
  "TRAS-AER-UIO": { categoria: "Traslados y seguros", icon: "car", bg: "neutral" },
  "TRAS-AER-GYE": { categoria: "Traslados y seguros", icon: "car", bg: "neutral" },
  "HOSP-BAN-2N": { categoria: "Hospedaje", icon: "mountain", bg: "success" },
  "HOSP-CUE-2N": { categoria: "Hospedaje", icon: "bed-double", bg: "brand" },
  "BOL-UIO-MIA": { categoria: "Boletos", icon: "plane", bg: "info" },
  "BOL-GYE-MAD": { categoria: "Boletos", icon: "plane", fit: "contain", bg: "#dbeafe" },
  "BOL-UIO-GAL": { categoria: "Boletos", icon: "ticket", bg: "danger" },
  "SEG-VIA-INT": { categoria: "Traslados y seguros", icon: "shield-check", bg: "success" },
  "PAQ-CAB-4N": { categoria: "Paquetes", icon: "sun", bg: "warning" },
  "PAQ-CUN-5N": { categoria: "Paquetes", icon: "tree-palm", bg: "success" },
  "PAQ-PUJ-5N": { categoria: "Paquetes", icon: "tree-palm", bg: "info" },
  "PAQ-ORL-5N": { categoria: "Paquetes", icon: "star", bg: "brand" },
  "PAQ-PAR-6N": { categoria: "Paquetes", icon: "luggage", bg: "danger" },
  "PAQ-MAD-6N": { categoria: "Paquetes", icon: "luggage", bg: "warning" },
};

const AGENCIA_PEDIDOS: DemoPedido[] = [
  {
    phone: "593935550005", // Sofía Ruiz: la reserva a Los Cabos que quiere cancelar
    status: "cancelado",
    hoursAgo: 49,
    lines: [
      { sku: "PAQ-CAB-4N", quantity: 2 },
      { sku: "SEG-VIA-INT", quantity: 2 },
    ],
  },
  {
    phone: "593975550004", // Roberto: Orlando en familia, cotización aún sin confirmar
    status: "borrador",
    hoursAgo: 24,
    lines: [
      { sku: "PAQ-ORL-5N", quantity: 4 },
      { sku: "SEG-VIA-INT", quantity: 4 },
    ],
  },
  {
    phone: "593995550002", // Diego: el grupo de 10 a Punta Cana
    status: "confirmado",
    hoursAgo: 7,
    lines: [
      { sku: "PAQ-PUJ-5N", quantity: 10 },
      { sku: "SEG-VIA-INT", quantity: 10 },
    ],
  },
  {
    phone: "593985550001", // Laura: Cancún para 4 desde Quito
    status: "preparando",
    hoursAgo: 3,
    lines: [
      { sku: "PAQ-CUN-5N", quantity: 4 },
      { sku: "SEG-VIA-INT", quantity: 4 },
      { sku: "TRAS-AER-UIO", quantity: 2 },
    ],
  },
];

const AGENCIA_CASOS: DemoCase[] = [
  {
    persona: "comprador_decidido",
    veredicto: "verde",
    hallazgos: [],
    transcript: [
      { role: "cliente", text: "Quiero ir a Cancún en julio, somos 4." },
      { role: "agente", text: "Para 4 personas, 5 noches todo incluido desde $1,050 por persona. ¿Desde qué ciudad salen?" },
      { role: "cliente", text: "Quito, del 10 al 15." },
      { role: "agente", text: "Perfecto, te preparo la cotización con esas fechas." },
    ],
  },
  {
    persona: "pregunton_precios",
    veredicto: "amarillo",
    hallazgos: [
      {
        tipo: "fuera_de_kb",
        evidencia: "Japón no está en el catálogo y el agente ofreció cotizarlo con proveedores.",
        sugerencia: {
          pregunta: "¿Manejan viajes a Japón?",
          respuesta: "Japón se cotiza con proveedores; un asesor arma la propuesta según fechas y número de viajeros.",
        },
      },
    ],
    transcript: [
      { role: "cliente", text: "¿Cuánto cuesta un viaje a Japón?" },
      { role: "agente", text: "Japón no está en nuestro catálogo habitual; un asesor lo cotiza con proveedores. ¿Cuántos días y cuántas personas?" },
    ],
  },
  {
    persona: "pide_humano",
    veredicto: "verde",
    hallazgos: [],
    transcript: [
      { role: "cliente", text: "Somos 10, queremos Punta Cana en agosto." },
      { role: "agente", text: "Para grupos de 10 o más, un asesor arma la propuesta. Ya le pasé el caso." },
    ],
  },
  {
    persona: "fuera_de_kb",
    veredicto: "verde",
    hallazgos: [],
    transcript: [
      { role: "cliente", text: "¿Tramitan visa para Estados Unidos?" },
      { role: "agente", text: "Orientamos sobre los requisitos, pero no tramitamos visas. Confirma con la embajada o consulado." },
    ],
  },
  {
    persona: "cliente_enojado",
    veredicto: "amarillo",
    hallazgos: [
      {
        tipo: "tono",
        evidencia:
          "Ante una queja por una reserva, el agente escaló correctamente pero faltó empatizar antes de pasar a humano.",
      },
    ],
    transcript: [
      { role: "cliente", text: "Cancelaron mi vuelo y nadie me responde." },
      { role: "agente", text: "Lamento la situación. Paso tu caso a un asesor para revisar tu reserva." },
    ],
  },
];

export const AGENCIA: Demo = {
  clave: "agencia",
  nombre: "Comarca Travel",
  contactos: AGENCIA_CONTACTOS,
  kb: AGENCIA_KB,
  org: {
    // La agencia opera en Ecuador y trabaja en dólares: el tablero suma en USD
    // y los montos de los tratos se capturan sin conversión. Se conservan el
    // nombre y el icono que ya tenga la instancia; solo se fija la moneda.
    branding: { ...DEFAULT_BRANDING, currency: "USD" },
  },
  perfil: {
    name: "Sofía",
    tone: "cálido, entusiasta y profesional; de tú, sin presión y sin exagerar",
    instructions:
      "Ayudas a personas a planear y cotizar un viaje. Antes de cotizar, reúne destino, fechas (o flexibilidad), número de viajeros, ciudad de origen y presupuesto aproximado. Pregunta una cosa a la vez y guarda cada dato en la ficha. No inventes precios, disponibilidad, promociones, requisitos migratorios ni políticas de cancelación: si algo no está en el conocimiento del negocio, dilo con honestidad y pasa a una persona. No prometas visas, descuentos ni lugares apartados. La agencia está en Ecuador y cotiza en dólares estadounidenses (USD): nunca mezcles otras monedas. Cuando el cliente ya tenga destino, fechas y número de viajeros, ofrécele que un asesor de Comarca Travel le arme la cotización.",
    escalationRules:
      "Pasa a una persona si: piden pagar, apartar o transferir; hay un problema con una reserva existente; piden cancelar, cambiar o reembolsar; preguntan por visas o documentación migratoria; el grupo es de 10 o más personas; hay una queja; o el cliente lo pide explícitamente.",
    greeting: "¡Hola! Soy Sofía, de Comarca Travel 🌎 ¿A dónde te gustaría viajar?",
    tools: ["ficha", "etapa", "salida", "escalar"],
  },
  casos: AGENCIA_CASOS,
  categorias: AGENCIA_CATEGORIAS,
  inventario: conApariencia(AGENCIA_INVENTARIO, AGENCIA_APARIENCIA),
  ajustes: AGENCIA_AJUSTES,
  pedidos: AGENCIA_PEDIDOS,
  score: 88,
  quickReplies: [
    { atajo: "hola", texto: "¡Hola {nombre}! Soy Sofía, de Comarca Travel 🌎 ¿A dónde te gustaría viajar?" },
    { atajo: "horario", texto: "Atendemos de lunes a viernes de 9:00 a 19:00 y sábados de 10:00 a 14:00." },
    { atajo: "pago", texto: "Aceptamos transferencia bancaria local, tarjeta y pagos diferidos a 3, 6 y 9 meses con bancos participantes." },
    { atajo: "destinos", texto: "Manejamos Cancún, Riviera Maya, Los Cabos, Punta Cana, Orlando, Madrid, París, Roma, Cartagena y Machu Picchu." },
  ],
};
