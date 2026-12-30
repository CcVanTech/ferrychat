/**
 * 098 — Catálogo de permisos. Vive en código: una clave guardada en la base que
 * no esté aquí no concede nada. Puro: sin base de datos, sin Next, sin SDK de
 * identidad. Matriz: `docs/contratos/permisos/matriz-permisos.md`.
 */

/**
 * 137 — Lecturas comerciales para llaves y apps. Cada una se concede aparte:
 * `read` NO las incluye y ninguna credencial anterior las tiene.
 */
export const ALCANCES_COMERCIALES = ["catalog_read", "stock_read", "orders_read", "promos_read"] as const;
export type AlcanceComercial = (typeof ALCANCES_COMERCIALES)[number];

export const ALCANCES_CREDENCIAL = ["read", "operate", "send", "configure", ...ALCANCES_COMERCIALES] as const;
export type AlcanceCredencial = (typeof ALCANCES_CREDENCIAL)[number];

export function esAlcanceComercial(valor: string): valor is AlcanceComercial {
  return (ALCANCES_COMERCIALES as readonly string[]).includes(valor);
}

/** 137 — `read` va con todo, salvo con una credencial pedida solo para lecturas comerciales. */
export function exigeLectura(alcances: readonly string[]): boolean {
  return alcances.length === 0 || alcances.some((a) => !esAlcanceComercial(a));
}

/** 137 — La puerta que abre una credencial: la API v1 o el servidor MCP. */
export const CANALES = ["api", "mcp"] as const;
export type Canal = (typeof CANALES)[number];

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
  soloPorExcepcionEn?: readonly ("admin" | "supervisor")[];
  /** Perfiles predefinidos a los que una excepción no puede concederlo. */
  nuncaPorExcepcionEn?: readonly ("supervisor" | "vendedor" | "bodega")[];
  /** Ningún perfil personalizado (ni clon) lo recibe (D-10, `equipo.alta`). */
  soloPredefinidos?: true;
  /**
   * Permisos sin los cuales este no surte efecto (dependencia directa; el
   * evaluador sigue la cadena). Solo recorta: nunca concede.
   */
  requiere?: readonly string[];
};

const pedidos = { modulo: "pedidos" } as const;
const conPedidos = { modulo: "pedidos", requiere: ["pedidos.ver"] } as const;
const conInventario = { modulo: "pedidos", requiere: ["inventario.ver"] } as const;
const conHilos = ["conversaciones.ver"] as const;
const configurar = { credencial: ["configure"] } as const;

export const CATALOGO = {
  "equipo.perfiles": { protegido: true },
  "auditoria.ver": { protegido: true },
  "equipo.ver": {},
  /** El perfil Admin lo trae (se retira por excepción); ningún otro perfil, ni personalizado, puede recibirlo. */
  "equipo.alta": { soloPredefinidos: true, nuncaPorExcepcionEn: ["supervisor", "vendedor", "bodega"], requiere: ["equipo.ver"] },
  "conversaciones.ver": { credencial: ["read"] },
  "conversaciones.responder": { credencial: ["operate", "send"], requiere: conHilos },
  "conversaciones.eliminar": { requiere: conHilos },
  "contactos.ver": { credencial: ["read"] },
  "contactos.editar": { credencial: ["operate"], requiere: ["contactos.ver"] },
  "contactos.importar": { requiere: ["contactos.ver"] },
  /** 133 — Sacar la lista a CSV. Solo propietario y Admin de serie; nunca por credencial. */
  "contactos.exportar": { requiere: ["contactos.ver"] },
  "ventas.operar": { credencial: ["read", "operate"] },
  "pedidos.ver": { ...pedidos, credencial: ["orders_read"] },
  "pedidos.operar": conPedidos,
  "promociones.aplicar": { ...conPedidos, credencial: ["promos_read"] },
  /** La lista de promociones (`GET /api/promos`) exige `aplicar`. */
  "promociones.gestionar": { modulo: "pedidos", requiere: ["promociones.aplicar"] },
  /** 117 — Permiso independiente para autorizar ventas por debajo del costo: solo propietario o concesión explícita en Admin/Supervisor. */
  "pedidos.autorizar_bajo_costo": { modulo: "pedidos", soloPorExcepcionEn: ["admin", "supervisor"], nuncaPorExcepcionEn: ["vendedor", "bodega"], soloPredefinidos: true, requiere: ["pedidos.ver"] },
  "abonos.registrar": conPedidos,
  "abonos.anular": { modulo: "pedidos", nuncaPorExcepcionEn: ["vendedor", "bodega"], soloPredefinidos: true, requiere: ["pedidos.ver"] },
  "envios.operar": pedidos,
  /** 128 — El saldo en la etiqueta de contraentrega. Solo afecta a la etiqueta: no abre precios ni pagos. */
  "etiquetas.ver_saldo": { modulo: "pedidos", requiere: ["envios.operar"] },
  "inventario.ver": { ...pedidos, credencial: ["catalog_read", "stock_read"] },
  "inventario.existencias": { ...conInventario, credencial: ["stock_read"] },
  "inventario.precios": conInventario,
  "inventario.costos": conInventario,
  "inventario.catalogo": conInventario,
  "datos.exportar": {},
  "resultados.ver": {},
  "respuestas.gestionar": { ...configurar, requiere: conHilos },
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
  return (def.soloPorExcepcionEn as readonly string[]).includes(clave);
}

/** Requisitos de un permiso siguiendo la cadena, del más cercano al más lejano. */
export function requisitosDe(permiso: Permiso): Permiso[] {
  return (definicionDe(permiso).requiere ?? []).flatMap((r) => [r as Permiso, ...requisitosDe(r as Permiso)]);
}

/** Permisos que dejan de surtir efecto sin este. */
export function dependientesDe(permiso: Permiso): Permiso[] {
  return PERMISOS.filter((p) => requisitosDe(p).includes(permiso));
}
