import { eq, inArray } from "drizzle-orm";
import type { getDb } from "@/lib/db";
import { schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { DEFAULT_BRANDING, normalizeBranding, type Branding } from "@/lib/branding";
import { RESPUESTAS_DEMO } from "@/server/quick-replies";

/**
 * Negocios de demostración (FR-075).
 *
 * `seedDemo` acepta el negocio a sembrar. `pnpm seed:ferreteria` y
 * `pnpm seed:agencia` llaman a este módulo con `--reset`, que borra los datos
 * de dominio de la organización (contactos, conversaciones, leads, citas,
 * Laboratorio, respuestas rápidas y KB) y vuelve a sembrar. No borra la
 * organización, el usuario, la marca, la IA ni el pipeline.
 *
 * El hueco de garantías/devoluciones de la ferretería es INTENCIONAL: el
 * Laboratorio encuentra algo real en la primera corrida.
 */

type Db = ReturnType<typeof getDb>;

type DemoMessage = { dir: "in" | "out"; text: string; hoursAgo: number; ai?: boolean };
type DemoContact = {
  phone: string;
  name: string;
  notes?: string;
  stage: string;
  thread: DemoMessage[];
};
type DemoKb = {
  kind: "qa" | "block";
  question?: string;
  answer?: string;
  content?: string;
};
type DemoCase = {
  persona: string;
  veredicto: "verde" | "amarillo" | "rojo";
  hallazgos: unknown[];
  transcript: { role: string; text: string }[];
};
type DemoProfile = {
  name: string;
  tone: string;
  instructions: string;
  escalationRules: string;
  greeting: string;
  tools: string[];
};
type DemoQuickReply = { atajo: string; texto: string };
/**
 * Datos de la organización que acompañan a la demo. Solo se tocan los que la
 * demo declara: una demo sin `branding` deja la marca existente intacta.
 */
type DemoOrg = { branding?: Branding };

export type DemoClave = "ferreteria" | "agencia";

type Demo = {
  clave: DemoClave;
  nombre: string;
  contactos: DemoContact[];
  kb: DemoKb[];
  perfil: DemoProfile;
  casos: DemoCase[];
  score: number;
  quickReplies: DemoQuickReply[];
  org?: DemoOrg;
};

const HOURS = 60 * 60 * 1000;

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

const FERRETERIA: Demo = {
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
};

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

const AGENCIA: Demo = {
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
  score: 88,
  quickReplies: [
    { atajo: "hola", texto: "¡Hola {nombre}! Soy Sofía, de Comarca Travel 🌎 ¿A dónde te gustaría viajar?" },
    { atajo: "horario", texto: "Atendemos de lunes a viernes de 9:00 a 19:00 y sábados de 10:00 a 14:00." },
    { atajo: "pago", texto: "Aceptamos transferencia bancaria local, tarjeta y pagos diferidos a 3, 6 y 9 meses con bancos participantes." },
    { atajo: "destinos", texto: "Manejamos Cancún, Riviera Maya, Los Cabos, Punta Cana, Orlando, Madrid, París, Roma, Cartagena y Machu Picchu." },
  ],
};

export const DEMOS: Record<DemoClave, Demo> = {
  ferreteria: FERRETERIA,
  agencia: AGENCIA,
};

export function demoPorClave(clave: string | undefined): Demo {
  const normalizada = (clave ?? "ferreteria").trim().toLowerCase();
  if (normalizada in DEMOS) return DEMOS[normalizada as DemoClave];
  throw new Error(
    `Demo desconocida: ${clave}. Usa "ferreteria" o "agencia".`
  );
}

/**
 * Borra los datos de dominio de la organización. No toca organización,
 * usuario, marca, IA, pipeline ni etapas.
 */
async function resetDomain(db: Db, organizationId: string): Promise<void> {
  await db.delete(schema.message).where(eq(schema.message.organizationId, organizationId));
  await db
    .delete(schema.conversationNote)
    .where(eq(schema.conversationNote.organizationId, organizationId));
  await db.delete(schema.booking).where(eq(schema.booking.organizationId, organizationId));
  await db
    .delete(schema.conversation)
    .where(eq(schema.conversation.organizationId, organizationId));
  await db.delete(schema.lead).where(eq(schema.lead.organizationId, organizationId));
  await db.delete(schema.contact).where(eq(schema.contact.organizationId, organizationId));
  await db
    .delete(schema.agentTestCase)
    .where(eq(schema.agentTestCase.organizationId, organizationId));
  await db
    .delete(schema.agentTestRun)
    .where(eq(schema.agentTestRun.organizationId, organizationId));
  await db.delete(schema.quickReply).where(eq(schema.quickReply.organizationId, organizationId));
  await db.delete(schema.kbEntry).where(eq(schema.kbEntry.organizationId, organizationId));
}

export async function seedDemo(
  db: Db,
  organizationId: string,
  demo: Demo = DEMOS.ferreteria,
  opts: { reset?: boolean } = {}
): Promise<{ contacts: number; kbEntries: number; cliente: DemoClave }> {
  const demoPhones = demo.contactos.map((c) => c.phone);

  if (opts.reset) {
    await resetDomain(db, organizationId);
  } else {
    // Idempotencia suave: limpiar solo los contactos de ESTE demo.
    const prevContacts = await db
      .select({ id: schema.contact.id })
      .from(schema.contact)
      .where(inArray(schema.contact.phone, demoPhones));
    const prevIds = prevContacts.map((c) => c.id);
    if (prevIds.length > 0) {
      const prevConvs = await db
        .select({ id: schema.conversation.id })
        .from(schema.conversation)
        .where(inArray(schema.conversation.contactId, prevIds));
      const convIds = prevConvs.map((c) => c.id);
      if (convIds.length > 0) {
        await db
          .delete(schema.message)
          .where(inArray(schema.message.conversationId, convIds));
        await db
          .delete(schema.conversation)
          .where(inArray(schema.conversation.id, convIds));
      }
      await db.delete(schema.lead).where(inArray(schema.lead.contactId, prevIds));
      await db.delete(schema.contact).where(inArray(schema.contact.id, prevIds));
    }
    await db.delete(schema.kbEntry).where(eq(schema.kbEntry.organizationId, organizationId));
    await db
      .delete(schema.agentTestCase)
      .where(eq(schema.agentTestCase.organizationId, organizationId));
    await db
      .delete(schema.agentTestRun)
      .where(eq(schema.agentTestRun.organizationId, organizationId));
  }

  const stages = await db
    .select()
    .from(schema.pipelineStage)
    .where(eq(schema.pipelineStage.organizationId, organizationId));
  const stageByName = new Map(stages.map((s) => [s.name, s.id]));
  const fallbackStage = stages[0]?.id;
  if (!fallbackStage) throw new Error("La organización no tiene etapas");

  const now = Date.now();
  let position = 0;
  for (const contacto of demo.contactos) {
    const contactId = newId("contact");
    await db.insert(schema.contact).values({
      id: contactId,
      organizationId,
      phone: contacto.phone,
      waIdentity: contacto.phone,
      name: contacto.name,
      notes: contacto.notes ?? null,
    });

    const lastInbound = contacto.thread
      .filter((t) => t.dir === "in")
      .reduce((min, t) => Math.min(min, t.hoursAgo), Infinity);
    const lastMessage = contacto.thread.reduce(
      (min, t) => Math.min(min, t.hoursAgo),
      Infinity
    );

    const conversationId = newId("conversation");
    await db.insert(schema.conversation).values({
      id: conversationId,
      organizationId,
      contactId,
      lastInboundAt: new Date(now - lastInbound * HOURS),
      lastMessageAt: new Date(now - lastMessage * HOURS),
      unreadCount: contacto.thread[contacto.thread.length - 1]?.dir === "in" ? 1 : 0,
    });

    for (const msg of contacto.thread) {
      const at = new Date(now - msg.hoursAgo * HOURS);
      await db.insert(schema.message).values({
        id: newId("message"),
        organizationId,
        conversationId,
        waMessageId: `wamid.demo.${newId("message")}`,
        direction: msg.dir,
        type: "text",
        text: msg.text,
        status: msg.dir === "in" ? "delivered" : "read",
        aiGenerated: msg.ai ?? false,
        origin: msg.ai ? "ai" : "operator",
        waTimestamp: at,
        createdAt: at,
      });
    }

    await db.insert(schema.lead).values({
      id: newId("lead"),
      organizationId,
      contactId,
      stageId: stageByName.get(contacto.stage) ?? fallbackStage,
      position: position++,
      lastActivityAt: new Date(now - lastMessage * HOURS),
    });
  }

  for (const entry of demo.kb) {
    await db.insert(schema.kbEntry).values({
      id: newId("kbEntry"),
      organizationId,
      kind: entry.kind,
      question: entry.question ?? null,
      answer: entry.answer ?? null,
      content: entry.content ?? null,
    });
  }

  await db
    .update(schema.agentProfile)
    .set({
      name: demo.perfil.name,
      tone: demo.perfil.tone,
      instructions: demo.perfil.instructions,
      escalationRules: demo.perfil.escalationRules,
      greeting: demo.perfil.greeting,
      tools: demo.perfil.tools,
      updatedAt: new Date(),
    })
    .where(eq(schema.agentProfile.organizationId, organizationId));

  if (demo.org?.branding) {
    await applyBranding(db, organizationId, demo.org.branding);
  }

  const runId = newId("testRun");
  await db.insert(schema.agentTestRun).values({
    id: runId,
    organizationId,
    status: "done",
    score: demo.score,
    startedAt: new Date(now - 24 * HOURS),
    finishedAt: new Date(now - 24 * HOURS + 3 * 60 * 1000),
  });
  for (const c of demo.casos) {
    await db.insert(schema.agentTestCase).values({
      id: newId("testCase"),
      organizationId,
      runId,
      persona: c.persona,
      status: "done",
      veredicto: c.veredicto,
      hallazgos: c.hallazgos,
      transcript: c.transcript,
    });
  }

  if (demo.quickReplies.length > 0) {
    await db
      .insert(schema.quickReply)
      .values(
        demo.quickReplies.map((r) => ({
          id: newId("quickReply"),
          organizationId,
          ...r,
        }))
      )
      .onConflictDoNothing({
        target: [schema.quickReply.organizationId, schema.quickReply.atajo],
      });
  }

  return {
    contacts: demo.contactos.length,
    kbEntries: demo.kb.length,
    cliente: demo.clave,
  };
}

/**
 * Fija la moneda de la demo sin pisar lo que ya configuró el dueño (nombre de
 * la marca e icono). `organization.metadata` es el JSON de Better Auth, así que
 * se lee y se reescribe entero, como hace `saveBranding`.
 */
async function applyBranding(
  db: Db,
  organizationId: string,
  branding: Branding
): Promise<void> {
  const rows = await db
    .select({ metadata: schema.organization.metadata })
    .from(schema.organization)
    .where(eq(schema.organization.id, organizationId))
    .limit(1);
  let meta: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(rows[0]?.metadata ?? "null") as unknown;
    if (typeof parsed === "object" && parsed !== null) {
      meta = parsed as Record<string, unknown>;
    }
  } catch {
    meta = {};
  }
  const prev = (meta.branding ?? {}) as Partial<Branding>;
  meta.branding = normalizeBranding({ ...prev, currency: branding.currency });
  await db
    .update(schema.organization)
    .set({ metadata: JSON.stringify(meta) })
    .where(eq(schema.organization.id, organizationId));
}

/** true si la organización aún no tiene datos de dominio (para el botón). */
export async function isDomainEmpty(
  db: Db,
  organizationId: string
): Promise<boolean> {
  const rows = await db
    .select({ id: schema.contact.id })
    .from(schema.contact)
    .where(eq(schema.contact.organizationId, organizationId))
    .limit(1);
  return rows.length === 0;
}
