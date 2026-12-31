/**
 * 143 — Catálogo ÚNICO de operaciones delegables a llaves y apps (MCP, API v1,
 * OAuth, consentimiento y Equipo). Una operación es a la vez el alcance que se
 * consiente, lo que exige cada ruta v1 y lo que puede delegar un perfil
 * (`delegar.<id>`). Puro: sin base de datos ni Next, y sin importar `catalogo`.
 *
 * Los alcances anteriores a 143 (`read`, `operate`…) son PAQUETES: se expanden
 * a las operaciones que ya permitían, ni una más. Una operación nueva no
 * declara `paquete`, así que ninguna credencial anterior la gana.
 */

export const PAQUETES = [
  "read", "operate", "send", "configure", "catalog_read", "stock_read", "orders_read", "promos_read",
] as const;
export type Paquete = (typeof PAQUETES)[number];

export const GRUPOS_DE_OPERACIONES = {
  contactos: "Contactos",
  conversaciones: "Conversaciones",
  ventas: "Pipeline y citas",
  catalogo: "Catálogo e inventario",
  pedidos: "Pedidos",
  promociones: "Promociones",
  agente: "Agente y conocimiento",
  negocio: "Configuración del negocio",
} as const;
export type GrupoDeOperacion = keyof typeof GRUPOS_DE_OPERACIONES;

type Metodo = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

export type Definicion = {
  grupo: GrupoDeOperacion;
  titulo: string;
  detalle: string;
  /** Permisos del CRM que la persona debe tener HOY (todos). */
  requiere: readonly string[];
  modulo?: "pedidos" | "agenda";
  /** Alcance anterior que ya la concedía. Las operaciones nuevas no lo tienen. */
  paquete?: Paquete;
  /** Borra, cambia cómo contesta el agente, o sale hacia el cliente: nunca se marca en bloque. */
  sensible?: true;
  /** Rutas de `/api/v1` que abre, sin el prefijo `/api/`. */
  rutas: readonly (readonly [Metodo, string])[];
};

const conversaciones = "conversaciones" as const;
const ventas = "ventas" as const;
const agente = "agente" as const;
const negocio = "negocio" as const;
const enAgenda = { modulo: "agenda" } as const;
const enPedidos = { modulo: "pedidos" } as const;
const delAgente = { grupo: agente, requiere: ["agente.configurar"], paquete: "configure" } as const;
const delNegocio = { grupo: negocio, requiere: ["negocio.configurar"], paquete: "configure" } as const;
const deRespuestas = { grupo: conversaciones, requiere: ["respuestas.gestionar"], paquete: "configure" } as const;

export const OPERACIONES = {
  "contacts.read": {
    grupo: "contactos", titulo: "Ver contactos", detalle: "Buscar contactos y ver su ficha.",
    requiere: ["contactos.ver"], paquete: "read",
    rutas: [["GET", "v1/contacts"], ["GET", "v1/contacts/:id"]],
  },
  "contacts.create": {
    grupo: "contactos", titulo: "Crear contactos", detalle: "Dar de alta contactos y su tarjeta en el pipeline.",
    requiere: ["contactos.editar"], paquete: "operate",
    rutas: [["POST", "v1/contacts"]],
  },
  "contacts.update": {
    grupo: "contactos", titulo: "Editar contactos", detalle: "Nombre, notas, archivo y pausa de la IA.",
    requiere: ["contactos.editar"], paquete: "operate",
    rutas: [["PATCH", "v1/contacts/:id"]],
  },
  "conversations.read": {
    grupo: conversaciones, titulo: "Leer conversaciones", detalle: "Conversaciones, mensajes y notas internas.",
    requiere: ["conversaciones.ver"], paquete: "read",
    rutas: [["GET", "v1/conversations"], ["GET", "v1/conversations/:id/messages"], ["GET", "v1/conversations/:id/notes"]],
  },
  "notes.create": {
    grupo: conversaciones, titulo: "Dejar notas internas", detalle: "El cliente no las ve.",
    requiere: ["conversaciones.responder"], paquete: "operate",
    rutas: [["POST", "v1/conversations/:id/notes"]],
  },
  "messages.send": {
    grupo: conversaciones, titulo: "Mandar mensajes al cliente", detalle: "Escribe por WhatsApp y pausa la IA de esa conversación.",
    requiere: ["conversaciones.responder"], paquete: "send", sensible: true,
    rutas: [["POST", "v1/conversations/:id/messages"]],
  },
  "quick_replies.read": {
    ...deRespuestas, titulo: "Ver respuestas rápidas", detalle: "Atajos y textos guardados.",
    rutas: [["GET", "v1/quick-replies"]],
  },
  "quick_replies.write": {
    ...deRespuestas, titulo: "Crear y editar respuestas rápidas", detalle: "Atajos y textos del equipo.",
    rutas: [["POST", "v1/quick-replies"], ["PATCH", "v1/quick-replies/:id"]],
  },
  "quick_replies.delete": {
    ...deRespuestas, titulo: "Borrar respuestas rápidas", detalle: "Por el MCP pide tu aprobación.", sensible: true,
    rutas: [["DELETE", "v1/quick-replies/:id"]],
  },
  "pipeline.read": {
    grupo: ventas, titulo: "Ver el embudo", detalle: "Etapas del pipeline.",
    requiere: ["ventas.operar"], paquete: "read",
    rutas: [["GET", "v1/pipeline/stages"]],
  },
  "leads.update": {
    grupo: ventas, titulo: "Mover tarjetas", detalle: "Cambiar etapa, monto y prioridad.",
    requiere: ["ventas.operar"], paquete: "operate",
    rutas: [["PATCH", "v1/leads/:id"]],
  },
  "bookings.read": {
    grupo: ventas, titulo: "Ver citas", detalle: "Citas y horarios bloqueados.",
    requiere: ["ventas.operar"], paquete: "read", ...enAgenda,
    rutas: [["GET", "v1/bookings"]],
  },
  "bookings.create": {
    grupo: ventas, titulo: "Agendar y bloquear horarios", detalle: "Crea citas en la agenda del negocio.",
    requiere: ["ventas.operar"], paquete: "operate", ...enAgenda,
    rutas: [["POST", "v1/bookings"]],
  },
  "catalog.read": {
    grupo: "catalogo", titulo: "Ver catálogo", detalle: "Productos, categorías y familias. Sin costos ni márgenes.",
    requiere: ["inventario.ver"], paquete: "catalog_read", ...enPedidos,
    rutas: [["GET", "v1/products"], ["GET", "v1/categories"], ["GET", "v1/families"]],
  },
  "stock.read": {
    grupo: "catalogo", titulo: "Ver existencias", detalle: "Cantidad, mínimo y disponibilidad.",
    requiere: ["inventario.ver"], paquete: "stock_read", ...enPedidos,
    rutas: [["GET", "v1/stock"]],
  },
  "stock_movements.read": {
    grupo: "catalogo", titulo: "Ver movimientos de inventario", detalle: "Historial de entradas y salidas.",
    requiere: ["inventario.existencias"], paquete: "stock_read", ...enPedidos,
    rutas: [["GET", "v1/stock/movements"]],
  },
  "orders.read": {
    grupo: "pedidos", titulo: "Ver pedidos", detalle: "Pedidos y sus estados. Sin direcciones ni notas.",
    requiere: ["pedidos.ver"], paquete: "orders_read", ...enPedidos,
    rutas: [["GET", "v1/orders"], ["GET", "v1/orders/:id"]],
  },
  "orders.create": {
    grupo: "pedidos", titulo: "Crear pedidos en borrador", detalle: "Sin confirmar: no descuenta existencias ni cobra.",
    requiere: ["pedidos.ver", "pedidos.operar"], ...enPedidos,
    rutas: [["POST", "v1/orders"]],
  },
  "orders.update": {
    grupo: "pedidos", titulo: "Editar pedidos en borrador", detalle: "Productos, cantidades y entrega. Solo borradores.",
    requiere: ["pedidos.ver", "pedidos.operar"], ...enPedidos,
    rutas: [["PATCH", "v1/orders/:id"]],
  },
  "products.create": {
    grupo: "catalogo", titulo: "Crear productos", detalle: "Con su precio e IVA. Sin existencias ni costo.",
    requiere: ["inventario.catalogo", "inventario.precios"], ...enPedidos,
    rutas: [["POST", "v1/products"]],
  },
  "products.update": {
    grupo: "catalogo", titulo: "Editar productos", detalle: "Nombre, SKU, descripción, mínimo, categoría y familia.",
    requiere: ["inventario.catalogo"], ...enPedidos,
    rutas: [["PATCH", "v1/products/:id"]],
  },
  "products.price_update": {
    grupo: "catalogo", titulo: "Cambiar precios e IVA", detalle: "Afecta a lo que se cobra. Por el MCP pide tu aprobación.",
    requiere: ["inventario.precios"], ...enPedidos, sensible: true,
    rutas: [["PUT", "v1/products/:id/price"]],
  },
  "promotions.apply": {
    grupo: "promociones", titulo: "Aplicar códigos a borradores", detalle: "Pone o quita el código; el cupo se usa al confirmar.",
    requiere: ["promociones.aplicar"], ...enPedidos,
    rutas: [["PUT", "v1/orders/:id/promo"]],
  },
  "promotions.create": {
    grupo: "promociones", titulo: "Crear promociones", detalle: "Cambia lo que se cobra. Por el MCP pide tu aprobación.",
    requiere: ["promociones.gestionar"], ...enPedidos, sensible: true,
    rutas: [["POST", "v1/promotions"]],
  },
  "promotions.update": {
    grupo: "promociones", titulo: "Editar y pausar promociones", detalle: "Cambia lo que se cobra. Por el MCP pide tu aprobación.",
    requiere: ["promociones.gestionar"], ...enPedidos, sensible: true,
    rutas: [["PATCH", "v1/promotions/:id"]],
  },
  "promotions.read": {
    grupo: "promociones", titulo: "Ver promociones vigentes", detalle: "Condiciones y vigencia. No aplica ni cambia nada.",
    requiere: ["promociones.aplicar"], paquete: "promos_read", ...enPedidos,
    rutas: [["GET", "v1/promotions"]],
  },
  "agent.read": {
    ...delAgente, titulo: "Ver agente y conocimiento", detalle: "Instrucciones, conocimiento, estado y diagnóstico.",
    rutas: [["GET", "v1/agent/profile"], ["GET", "v1/agent/readiness"], ["GET", "v1/brain"], ["GET", "v1/knowledge"], ["GET", "v1/knowledge/size"]],
  },
  "agent.update": {
    ...delAgente, titulo: "Cambiar el agente", detalle: "Instrucciones, rol y encendido: cambia cómo contesta a todos.", sensible: true,
    rutas: [["PUT", "v1/agent/profile"], ["POST", "v1/agent/preset"]],
  },
  "agent.simulate": {
    ...delAgente, titulo: "Simular conversaciones", detalle: "Prueba el agente sin WhatsApp; gasta saldo de IA.",
    rutas: [["POST", "v1/agent/simulate"]],
  },
  "knowledge.write": {
    ...delAgente, titulo: "Agregar y editar conocimiento", detalle: "Lo que el agente sabe del negocio.",
    rutas: [["POST", "v1/knowledge"], ["PATCH", "v1/knowledge/:id"]],
  },
  "knowledge.delete": {
    ...delAgente, titulo: "Borrar conocimiento", detalle: "Por el MCP pide tu aprobación.", sensible: true,
    rutas: [["DELETE", "v1/knowledge/:id"]],
  },
  "ai.read": {
    grupo: agente, titulo: "Ver el proveedor de IA", detalle: "Proveedor, modelo y últimos 4 de la llave.",
    requiere: ["integraciones.configurar"], paquete: "configure",
    rutas: [["GET", "v1/ai"]],
  },
  "ai.update": {
    grupo: agente, titulo: "Guardar la llave de IA", detalle: "Cambia el proveedor, el modelo o la llave.",
    requiere: ["integraciones.configurar"], paquete: "configure", sensible: true,
    rutas: [["PUT", "v1/ai"]],
  },
  "calendar.read": {
    ...delNegocio, titulo: "Ver la agenda configurada", detalle: "Horarios y huecos disponibles.", ...enAgenda,
    rutas: [["GET", "v1/calendar/settings"], ["GET", "v1/calendar/availability"]],
  },
  "calendar.update": {
    ...delNegocio, titulo: "Configurar la agenda", detalle: "Días, horarios y duración de las citas.", ...enAgenda,
    rutas: [["PUT", "v1/calendar/settings"]],
  },
  "stages.write": {
    ...delNegocio, titulo: "Crear y editar etapas", detalle: "Columnas del pipeline.",
    rutas: [["POST", "v1/pipeline/stages"], ["PATCH", "v1/pipeline/stages/:id"]],
  },
  "stages.delete": {
    ...delNegocio, titulo: "Borrar etapas", detalle: "Mueve sus tarjetas. Por el MCP pide tu aprobación.", sensible: true,
    rutas: [["DELETE", "v1/pipeline/stages/:id"]],
  },
} as const satisfies Record<string, Definicion>;

export type Operacion = keyof typeof OPERACIONES;
export const IDS_DE_OPERACION = Object.keys(OPERACIONES) as Operacion[];

export const definicionDeOperacion = (op: Operacion): Definicion => OPERACIONES[op];

/** Lo que se puede guardar en una credencial: paquetes anteriores u operaciones. */
export const ALCANCES = [...PAQUETES, ...IDS_DE_OPERACION] as const;
export type Alcance = Paquete | Operacion;

export const esOperacion = (v: string): v is Operacion => Object.prototype.hasOwnProperty.call(OPERACIONES, v);
export const esPaquete = (v: string): v is Paquete => (PAQUETES as readonly string[]).includes(v);

export const operacionesDelPaquete = (p: Paquete): Operacion[] =>
  IDS_DE_OPERACION.filter((op) => definicionDeOperacion(op).paquete === p);

/** Las operaciones que nombran estos alcances; lo desconocido no concede nada. */
export function expandirAlcances(alcances: readonly string[]): Operacion[] {
  const pedidas = new Set(alcances.flatMap((a) => (esPaquete(a) ? operacionesDelPaquete(a) : esOperacion(a) ? [a] : [])));
  return IDS_DE_OPERACION.filter((op) => pedidas.has(op));
}

/**
 * Lo de un token que cabe en lo concedido a su app, comparando OPERACIONES: un
 * paquete del token reducido a operaciones (o al revés) sigue valiendo en lo
 * que coincide, y nunca más.
 */
export function recortarAConcedido(alcances: readonly string[], concedidos: readonly string[]): Alcance[] {
  const tope = expandirAlcances(concedidos);
  return [...new Set(alcances.flatMap((a): Alcance[] =>
    concedidos.includes(a) ? [a as Alcance] : expandirAlcances([a]).filter((op) => tope.includes(op))))];
}

/** Configuración: decide el rol con el que corre el handler compartido. */
export const esDeConfiguracion = (op: Operacion) =>
  definicionDeOperacion(op).requiere.some((p) => p.endsWith(".configurar") || p === "respuestas.gestionar");

/** La operación de una ruta v1, con ids reales o plantillas (`{id}`). */
export function operacionDeRuta(pathname: string, metodo: string): Operacion | undefined {
  const partes = pathname.replace(/^\/api\//, "").replace(/\/$/, "").split("/");
  const verbo = metodo === "HEAD" ? "GET" : metodo;
  const encaja = (plantilla: string, exacta: boolean) => {
    const segmentos = plantilla.split("/");
    return segmentos.length === partes.length &&
      segmentos.every((s, i) => (!exacta && s.startsWith(":") ? !!partes[i] : s === partes[i]));
  };
  const buscar = (exacta: boolean) => IDS_DE_OPERACION.find((op) =>
    definicionDeOperacion(op).rutas.some(([m, r]) => m === verbo && encaja(r, exacta)));
  return buscar(true) ?? buscar(false);
}

/** Una opción del selector de operaciones (consentimiento y creación de llaves). */
export type OpcionDeOperacion = {
  id: Operacion;
  titulo: string;
  detalle: string;
  sensible: boolean;
  /** Por qué no se puede marcar; null = se puede. */
  motivo: string | null;
};
export type GrupoDeOpciones = { id: GrupoDeOperacion; titulo: string; opciones: OpcionDeOperacion[] };

const SIN_DELEGACION = "Tu acceso vigente no permite delegar esto.";

export function gruposDeOperaciones(
  ofrecidas: readonly Operacion[],
  puede: (op: Operacion) => boolean,
): GrupoDeOpciones[] {
  return (Object.keys(GRUPOS_DE_OPERACIONES) as GrupoDeOperacion[]).flatMap((grupo) => {
    const opciones = ofrecidas.filter((op) => definicionDeOperacion(op).grupo === grupo).map((op) => {
      const { titulo, detalle, sensible } = definicionDeOperacion(op);
      return { id: op, titulo, detalle, sensible: sensible === true, motivo: puede(op) ? null : SIN_DELEGACION };
    });
    return opciones.length ? [{ id: grupo, titulo: GRUPOS_DE_OPERACIONES[grupo], opciones }] : [];
  });
}
