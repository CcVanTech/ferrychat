/**
 * 098 — Catálogo de permisos. Vive en código: una clave guardada en la base que
 * no esté aquí no concede nada. Puro: sin base de datos, sin Next, sin SDK de
 * identidad. Matriz: `docs/contratos/permisos/matriz-permisos.md`.
 */

export const ALCANCES_CREDENCIAL = ["read", "operate", "send", "configure"] as const;
export type AlcanceCredencial = (typeof ALCANCES_CREDENCIAL)[number];

export type Modulo = "pedidos" | "agenda" | "api";

/** Hoy solo existe `todos` (dentro de la organización); `asignados` y `equipo` están reservados. */
export const ALCANCE_VIGENTE = "todos";

type Definicion = {
  /** Solo el rol base propietario: ni perfil ni excepción lo conceden. */
  protegido?: true;
  /** Módulo que debe estar habilitado. */
  modulo?: Modulo;
  /** Alcances de llave u OAuth bajo los que puede ejercerse. Sin ellos, nunca por credencial. */
  credencial?: readonly AlcanceCredencial[];
  /** No lo incluye ningún perfil: solo una excepción sobre el perfil predefinido indicado. */
  soloPorExcepcionEn?: "admin" | readonly ("admin" | "supervisor")[];
  /** Perfiles predefinidos a los que una excepción no puede concederlo. */
  nuncaPorExcepcionEn?: readonly ("vendedor" | "bodega")[];
  /** D-10 abierta: ningún perfil personalizado (ni clon) lo recibe. */
  soloPredefinidos?: true;
};

const pedidos = { modulo: "pedidos" } as const;
const configurar = { credencial: ["configure"] } as const;

export const CATALOGO = {
  "equipo.perfiles": { protegido: true },
  "auditoria.ver": { protegido: true },
  "equipo.ver": {},
  "equipo.alta": { soloPorExcepcionEn: "admin" },
  "conversaciones.ver": { credencial: ["read"] },
  "conversaciones.responder": { credencial: ["operate", "send"] },
  "conversaciones.eliminar": {},
  "contactos.ver": { credencial: ["read"] },
  "contactos.editar": { credencial: ["operate"] },
  "contactos.importar": {},
  "ventas.operar": { credencial: ["read", "operate"] },
  "pedidos.ver": pedidos,
  "pedidos.operar": pedidos,
  "promociones.aplicar": pedidos,
  "promociones.gestionar": pedidos,
  /** 117 — Permiso independiente para autorizar ventas por debajo del costo: solo propietario o concesión explícita en Admin/Supervisor. */
  "pedidos.autorizar_bajo_costo": { modulo: "pedidos", soloPorExcepcionEn: ["admin", "supervisor"], nuncaPorExcepcionEn: ["vendedor", "bodega"], soloPredefinidos: true },
  "abonos.registrar": pedidos,
  "abonos.anular": { modulo: "pedidos", nuncaPorExcepcionEn: ["vendedor", "bodega"], soloPredefinidos: true },
  "envios.operar": pedidos,
  "inventario.ver": pedidos,
  "inventario.existencias": pedidos,
  "inventario.precios": pedidos,
  "inventario.costos": pedidos,
  "inventario.catalogo": pedidos,
  "datos.exportar": {},
  "resultados.ver": {},
  "respuestas.gestionar": configurar,
  "agente.configurar": configurar,
  "negocio.configurar": configurar,
  /** Marca y canales Instagram/Messenger/TikTok: hoy solo del propietario. */
  "marca.configurar": {},
  "canales.configurar": {},
  "integraciones.configurar": configurar,
} as const satisfies Record<string, Definicion>;

export type Permiso = keyof typeof CATALOGO;

export const PERMISOS = Object.keys(CATALOGO) as Permiso[];

export function esPermiso(valor: string): valor is Permiso {
  return Object.prototype.hasOwnProperty.call(CATALOGO, valor);
}

export function definicionDe(permiso: Permiso): Definicion {
  return CATALOGO[permiso];
}

/** ¿La clave de perfil indicada puede recibir el permiso por excepción explícita? */
export function permiteExcepcionEn(permiso: Permiso, clave: string | null): boolean {
  const def = definicionDe(permiso);
  if (!def.soloPorExcepcionEn) return true;
  if (clave === null) return false;
  return typeof def.soloPorExcepcionEn === "string"
    ? clave === def.soloPorExcepcionEn
    : (def.soloPorExcepcionEn as readonly string[]).includes(clave);
}
