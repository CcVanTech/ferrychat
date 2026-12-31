import type { AccionAuditoria } from "@/lib/permisos/auditoria";
import {
  appNavGroups, argumentosDeAjustes, settingsSections, SETTINGS_ITEM, type ModulosDelMenu, type NavItem,
} from "@/lib/nav";
import {
  definicionDe, dependientesDe, esPermiso, PERMISOS, permisoDeDelegacion, requisitosDe, type Modulo, type Permiso,
} from "@/lib/permisos/catalogo";
import { definicionDeOperacion, GRUPOS_DE_OPERACIONES, IDS_DE_OPERACION } from "@/lib/permisos/operaciones";
import { puedeVerCampanas } from "@/lib/permisos/campanas";
import { evaluar, type Motivo, type Sujeto } from "@/lib/permisos/evaluar";
import { validarExcepcion } from "@/lib/permisos/excepciones";
import { clonarPerfil, type ClavePerfil, type Perfil } from "@/lib/permisos/perfiles";
import { ETIQUETA_PERFIL_SISTEMA, ETIQUETA_PERMISO } from "@/lib/permisos/etiquetas";

/**
 * 123 — Funciones puras de Ajustes → Equipo: resúmenes y textos. No deciden
 * ningún acceso: solo presentan lo que la API ya calculó.
 */

export const AREAS_PERMISOS: ReadonlyArray<{ area: string; permisos: readonly Permiso[] }> = [
  { area: "Equipo y auditoría", permisos: ["equipo.perfiles", "auditoria.ver", "equipo.ver", "equipo.alta"] },
  {
    area: "Conversaciones",
    permisos: ["conversaciones.ver", "conversaciones.responder", "conversaciones.eliminar", "respuestas.gestionar"],
  },
  { area: "Contactos", permisos: ["contactos.ver", "contactos.editar", "contactos.importar", "contactos.exportar"] },
  { area: "Pipeline y citas", permisos: ["ventas.operar"] },
  {
    area: "Pedidos y cobros",
    permisos: [
      "pedidos.ver", "pedidos.operar", "promociones.aplicar", "promociones.gestionar",
      "pedidos.autorizar_bajo_costo", "abonos.registrar", "abonos.anular",
    ],
  },
  {
    area: "Inventario y envíos",
    permisos: [
      "envios.operar", "etiquetas.ver_saldo", "inventario.ver", "inventario.existencias", "inventario.precios",
      "inventario.costos", "inventario.catalogo",
    ],
  },
  { area: "Resultados y datos", permisos: ["datos.exportar", "resultados.ver"] },
  {
    area: "Configuración",
    permisos: [
      "agente.configurar", "negocio.configurar", "marca.configurar", "canales.configurar",
      "integraciones.configurar",
    ],
  },
  // 143 — Delegar a llaves y asistentes, aparte de poder hacerlo en el CRM.
  ...Object.entries(GRUPOS_DE_OPERACIONES).map(([grupo, titulo]) => ({
    area: `Asistentes · ${titulo}`,
    permisos: IDS_DE_OPERACION.filter((op) => definicionDeOperacion(op).grupo === grupo).map(permisoDeDelegacion),
  })),
];

export function etiquetaPermiso(permiso: string): string {
  return esPermiso(permiso) ? ETIQUETA_PERMISO[permiso] : permiso;
}

export function moduloApagado(permiso: Permiso, modulos: Record<string, boolean>): boolean {
  const modulo = definicionDe(permiso).modulo;
  return modulo !== undefined && modulos[modulo] === false;
}

export const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

export const normalizar = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function resumenEquipo(personas: number, sinPerfil: number): string {
  return `${personas} ${personas === 1 ? "persona" : "personas"} · ${sinPerfil} sin perfil`;
}

export type TonoPerfil = "propietario" | "vendedor" | "bodega" | "sin_perfil" | "otro";

export function tonoPerfil(rolBase: string, perfil?: { tipo: string; clave?: string } | null): TonoPerfil {
  if (rolBase === "owner") return "propietario";
  if (!perfil || perfil.tipo === "sin_asignar") return "sin_perfil";
  if (perfil.tipo === "sistema" && (perfil.clave === "vendedor" || perfil.clave === "bodega")) return perfil.clave;
  return "otro";
}

/** Clases de color suave para avatar y perfil; solo tokens. */
export const CLASE_TONO: Record<TonoPerfil, string> = {
  propietario: "border-brand-soft bg-brand-tint text-brand-text",
  vendedor: "border-success-soft bg-success-tint text-success-text",
  bodega:
    "border-[color-mix(in_srgb,var(--marca-cian)_36%,var(--bg))] bg-[color-mix(in_srgb,var(--marca-cian)_18%,var(--bg))] text-[color-mix(in_srgb,var(--text)_85%,var(--marca-cian))]",
  sin_perfil: "border-border bg-transparent text-foreground",
  otro: "border-border bg-secondary text-text-2",
};

export type EventoActividad = {
  accion: string;
  permiso: string | null;
  resultado: string;
  antes: Record<string, unknown> | null;
  despues: Record<string, unknown> | null;
  createdAt?: string;
  actorTipo?: string;
  actorId?: string | null;
  objetivoId?: string | null;
  /** Nombres resueltos al leer; null si ya no existen. */
  actor?: string | null;
  persona?: string | null;
  perfil?: string | null;
};

/** Frase hecha (quién, qué, a quién) y, para los rechazos, el intento en infinitivo. */
type Partes = { a: string; p: string; x: string };
const FRASES: Record<AccionAuditoria, { hecho: (n: Partes) => string; intento: string }> = {
  "acceso.cuenta_creada": { hecho: ({ a, p }) => `${a} creó la cuenta de ${p}`, intento: "crear una cuenta del equipo" },
  "acceso.persona_retirada": { hecho: ({ a, p }) => `${a} quitó del equipo a ${p}`, intento: "quitar a alguien del equipo" },
  "acceso.cuenta_reactivada": { hecho: ({ a, p }) => `${a} volvió a añadir a ${p}`, intento: "volver a añadir a alguien" },
  "acceso.contrasena_restablecida": { hecho: ({ a, p }) => `${a} restableció la contraseña de ${p}`, intento: "restablecer una contraseña" },
  "acceso.contrasena_cambiada": { hecho: ({ a }) => `${a} cambió su contraseña`, intento: "cambiar su contraseña" },
  "acceso.perfil_creado": { hecho: ({ a, x }) => `${a} creó ${x}`, intento: "crear un perfil" },
  "acceso.perfil_editado": { hecho: ({ a, x }) => `${a} editó ${x}`, intento: "editar un perfil" },
  "acceso.perfil_borrado": { hecho: ({ a, x }) => `${a} borró ${x}`, intento: "borrar un perfil" },
  "acceso.perfil_asignado": { hecho: ({ a, p, x }) => `${a} asignó ${x} a ${p}`, intento: "asignar un perfil" },
  "acceso.perfil_desasignado": { hecho: ({ a, p, x }) => `${a} retiró ${x} a ${p}`, intento: "retirar un perfil" },
  "acceso.excepcion_creada": { hecho: ({ a, p }) => `${a} fijó una excepción a ${p}`, intento: "fijar una excepción" },
  "acceso.excepcion_cambiada": { hecho: ({ a, p }) => `${a} cambió una excepción de ${p}`, intento: "cambiar una excepción" },
  "acceso.excepcion_retirada": { hecho: ({ a, p }) => `${a} retiró una excepción de ${p}`, intento: "retirar una excepción" },
  "acceso.ultimo_propietario_intento": { hecho: ({ a }) => `${a} intentó cambiar al último propietario`, intento: "cambiar al último propietario" },
  "migracion.asignada": { hecho: ({ p, x }) => `La actualización asignó ${x} a ${p}`, intento: "asignar un perfil al actualizar" },
  "migracion.sin_asignar": { hecho: ({ p }) => `La actualización dejó sin perfil a ${p}`, intento: "migrar un perfil" },
  "migracion.revision_confirmada": { hecho: ({ a }) => `${a} confirmó la revisión de perfiles`, intento: "confirmar la revisión" },
  "autorizacion.denegada": { hecho: ({ a }) => `Se rechazó una acción de ${a} sin permiso`, intento: "hacer una acción sin permiso" },
  "autorizacion.politica_aplicada": { hecho: ({ a }) => `${a} aplicó los permisos del negocio`, intento: "aplicar los permisos" },
  "devolucion.registrar": { hecho: ({ a }) => `${a} registró una devolución`, intento: "registrar una devolución" },
  "devolucion.anular": { hecho: ({ a }) => `${a} anuló una devolución`, intento: "anular una devolución" },
  "pedido.borrador_creado": { hecho: ({ a }) => `${a} creó un borrador de pedido`, intento: "crear un borrador de pedido" },
  "pedido.borrador_editado": { hecho: ({ a }) => `${a} editó un borrador de pedido`, intento: "editar un borrador de pedido" },
  "pedido.autorizacion_costo": { hecho: ({ a }) => `${a} autorizó un pedido por debajo del costo`, intento: "autorizar un pedido bajo costo" },
  "precio.autorizacion_bajo_costo": { hecho: ({ a }) => `${a} autorizó un precio por debajo del costo`, intento: "autorizar un precio bajo costo" },
  "precio.autorizacion_revocada": {
    hecho: ({ a }) => `${a} revocó la autorización de un precio bajo costo`,
    intento: "revocar la autorización de un precio",
  },
  "privacidad.exportar": { hecho: ({ a }) => `${a} exportó datos de un contacto`, intento: "exportar datos de un contacto" },
  "privacidad.vista_previa": {
    hecho: ({ a }) => `${a} consultó la vista previa de datos de un contacto`,
    intento: "ver los datos de un contacto",
  },
  "privacidad.eliminar_contacto": { hecho: ({ a }) => `${a} eliminó un contacto`, intento: "eliminar un contacto" },
  "articulo.creado": { hecho: ({ a }) => `${a} creó un artículo`, intento: "crear un artículo" },
  "articulo.editado": { hecho: ({ a }) => `${a} editó un artículo`, intento: "editar un artículo" },
  "articulo.precio_cambiado": { hecho: ({ a }) => `${a} cambió el precio de un artículo`, intento: "cambiar un precio" },
  "articulo.costo_cambiado": { hecho: ({ a }) => `${a} cambió el costo de un artículo`, intento: "cambiar un costo" },
  "articulo.archivado": { hecho: ({ a }) => `${a} archivó un artículo`, intento: "archivar un artículo" },
  "articulo.eliminado": { hecho: ({ a }) => `${a} eliminó un artículo`, intento: "eliminar un artículo" },
  "conversacion.eliminada": { hecho: ({ a }) => `${a} eliminó una conversación`, intento: "eliminar una conversación" },
  "datos.exportados": { hecho: ({ a }) => `${a} exportó datos`, intento: "exportar datos" },
  "datos.importados": { hecho: ({ a }) => `${a} importó datos`, intento: "importar datos" },
  "ajustes.cambiados": { hecho: ({ a }) => `${a} cambió los ajustes`, intento: "cambiar los ajustes" },
  "canal.cambiado": { hecho: ({ a }) => `${a} cambió un canal`, intento: "cambiar un canal" },
  "llave.creada": { hecho: ({ a }) => `${a} creó una llave de API`, intento: "crear una llave de API" },
  "llave.revocada": { hecho: ({ a }) => `${a} revocó una llave de API`, intento: "revocar una llave de API" },
  "articulo.impuestos_programados": { hecho: ({ a }) => `${a} programó los impuestos de un artículo`, intento: "programar impuestos" },
  "categoria.creada": { hecho: ({ a }) => `${a} creó una categoría`, intento: "crear una categoría" },
  "categoria.editada": { hecho: ({ a }) => `${a} editó una categoría`, intento: "editar una categoría" },
  "categoria.eliminada": { hecho: ({ a }) => `${a} eliminó una categoría`, intento: "eliminar una categoría" },
  "familia.creada": { hecho: ({ a }) => `${a} creó una familia`, intento: "crear una familia" },
  "familia.editada": { hecho: ({ a }) => `${a} editó una familia`, intento: "editar una familia" },
  "familia.eliminada": { hecho: ({ a }) => `${a} eliminó una familia`, intento: "eliminar una familia" },
  "promocion.creada": { hecho: ({ a }) => `${a} creó una promoción`, intento: "crear una promoción" },
  "promocion.editada": { hecho: ({ a }) => `${a} editó una promoción`, intento: "editar una promoción" },
  "promocion.activada": { hecho: ({ a }) => `${a} activó una promoción`, intento: "activar una promoción" },
  "promocion.desactivada": { hecho: ({ a }) => `${a} desactivó una promoción`, intento: "desactivar una promoción" },
  "promocion.eliminada": { hecho: ({ a }) => `${a} eliminó una promoción`, intento: "eliminar una promoción" },
  "etapa.creada": { hecho: ({ a }) => `${a} creó una etapa del pipeline`, intento: "crear una etapa del pipeline" },
  "etapa.editada": { hecho: ({ a }) => `${a} editó una etapa del pipeline`, intento: "editar una etapa del pipeline" },
  "etapa.eliminada": { hecho: ({ a }) => `${a} eliminó una etapa del pipeline`, intento: "eliminar una etapa del pipeline" },
  "respuesta.creada": { hecho: ({ a }) => `${a} creó una respuesta rápida`, intento: "crear una respuesta rápida" },
  "respuesta.editada": { hecho: ({ a }) => `${a} editó una respuesta rápida`, intento: "editar una respuesta rápida" },
  "respuesta.eliminada": { hecho: ({ a }) => `${a} eliminó una respuesta rápida`, intento: "eliminar una respuesta rápida" },
  "conocimiento.creado": { hecho: ({ a }) => `${a} creó una entrada del conocimiento`, intento: "crear una entrada del conocimiento" },
  "conocimiento.editado": { hecho: ({ a }) => `${a} editó una entrada del conocimiento`, intento: "editar una entrada del conocimiento" },
  "conocimiento.eliminado": { hecho: ({ a }) => `${a} eliminó una entrada del conocimiento`, intento: "eliminar una entrada del conocimiento" },
  "app.revocada": { hecho: ({ a }) => `${a} revocó una app conectada`, intento: "revocar una app conectada" },
  "plantilla.creada": { hecho: ({ a }) => `${a} creó una plantilla`, intento: "crear una plantilla" },
  "agente.activado": { hecho: ({ a }) => `${a} activó el agente de IA`, intento: "activar el agente" },
};

const ACTOR_SIN_NOMBRE: Record<string, string> = {
  sistema: "El sistema", bot: "El bot", llave: "Una llave de acceso", oauth: "Una aplicación conectada",
};

const enLista = (l: string[]) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} y ${l.at(-1)}`);

const permisosDelDetalle = (d: Record<string, unknown> | null): string[] =>
  Array.isArray(d?.permisos) ? d.permisos.map(String) : [];

function partesDe(evento: EventoActividad, perfiles: ReadonlyArray<{ id: string; nombre: string }>): Partes {
  const detalle = evento.despues?.perfilSistema || evento.despues?.perfilId ? evento.despues : evento.antes;
  const clave = detalle?.perfilSistema;
  const perfil =
    evento.perfil ??
    (typeof clave === "string"
      ? ETIQUETA_PERFIL_SISTEMA[clave as keyof typeof ETIQUETA_PERFIL_SISTEMA]
      : perfiles.find((p) => p.id === detalle?.perfilId)?.nombre);
  return {
    a: evento.actor ?? ACTOR_SIN_NOMBRE[evento.actorTipo ?? ""] ?? "Alguien que ya no está",
    p: evento.persona ?? "una persona que ya no está",
    x: perfil ? `el perfil «${perfil}»` : "un perfil que ya no existe",
  };
}

/** «permitió «A» y «B»», «restringió «C»», «quitó la excepción de «D»». */
function frasesDeExcepcion(eventos: readonly EventoActividad[]): string[] {
  const porVerbo = new Map<string, string[]>();
  for (const e of eventos) {
    const retirada = e.accion === "acceso.excepcion_retirada";
    const verbo = retirada ? "quitó la excepción de" : e.despues?.efecto === "denegar" ? "restringió" : "permitió";
    const permiso = e.permiso ?? permisosDelDetalle(e.despues ?? e.antes)[0] ?? "";
    porVerbo.set(verbo, [...(porVerbo.get(verbo) ?? []), `«${etiquetaPermiso(permiso)}»`]);
  }
  return [...porVerbo].map(([verbo, permisos]) => `${verbo} ${enLista(permisos)}`);
}

export const intentoDe = (accion: string): string | null =>
  Object.prototype.hasOwnProperty.call(FRASES, accion) ? FRASES[accion as AccionAuditoria].intento : null;

export function fraseAuditoria(
  evento: EventoActividad,
  perfiles: ReadonlyArray<{ id: string; nombre: string }> = []
): string {
  const frase = Object.prototype.hasOwnProperty.call(FRASES, evento.accion)
    ? FRASES[evento.accion as AccionAuditoria]
    : null;
  const denegado = evento.resultado === "denegado";
  if (!frase) return `${denegado ? "Intento rechazado" : "Actividad registrada"} (${evento.accion}).`;

  const partes = partesDe(evento, perfiles);
  if (denegado) {
    const permiso = evento.permiso ? `: «${etiquetaPermiso(evento.permiso)}»` : "";
    return `Se rechazó un intento de ${partes.a} de ${frase.intento}${permiso}.`;
  }
  if (evento.accion.startsWith("acceso.excepcion")) return fraseDeGrupo([evento], perfiles);

  let texto = frase.hecho(partes);
  if (evento.accion === "acceso.cuenta_creada" && (evento.despues?.perfilSistema || evento.despues?.perfilId)) {
    texto += ` con ${partes.x}`;
  }
  if (evento.accion === "acceso.perfil_editado") {
    const antes = permisosDelDetalle(evento.antes);
    const despues = permisosDelDetalle(evento.despues);
    const nombres = (l: string[]) => enLista(l.map((p) => `«${etiquetaPermiso(p)}»`));
    const cambios = [
      [ "añadió", despues.filter((p) => !antes.includes(p)) ] as const,
      [ "quitó", antes.filter((p) => !despues.includes(p)) ] as const,
    ].filter(([, l]) => l.length).map(([v, l]) => `${v} ${nombres([...l])}`);
    if (cambios.length) texto += `: ${cambios.join("; ")}`;
  }
  return `${texto}.`;
}

/** Varias excepciones guardadas a la vez, sin repetir quién ni a quién. */
export function fraseDeGrupo(
  eventos: readonly EventoActividad[],
  perfiles: ReadonlyArray<{ id: string; nombre: string }> = []
): string {
  const [primero] = eventos;
  if (!primero) return "";
  if (!primero.accion.startsWith("acceso.excepcion") || primero.resultado === "denegado") {
    return fraseAuditoria(primero, perfiles);
  }
  const { a, p } = partesDe(primero, perfiles);
  return `${a} ${enLista(frasesDeExcepcion(eventos))} a ${p}.`;
}

/** Un lote se guarda en una transacción: misma hora, mismo actor y misma persona. */
export function agruparActividad<E extends EventoActividad>(eventos: readonly E[]): E[][] {
  const lote = (e: E) =>
    e.accion.startsWith("acceso.excepcion") && e.resultado === "permitido"
      ? `${e.createdAt}|${e.actorId}|${e.objetivoId}`
      : null;
  const grupos: E[][] = [];
  for (const e of eventos) {
    const ultimo = grupos.at(-1);
    if (ultimo && lote(e) !== null && lote(ultimo[0]!) === lote(e)) ultimo.push(e);
    else grupos.push([e]);
  }
  return grupos;
}

/* ---------- Vista previa de una persona: permisos y menú con un perfil ---------- */

type Persona = { userId: string; rolBase: string };
type Excepciones = Sujeto["excepciones"];
export type Motivos = Record<Permiso, Motivo>;

/** Decisión del evaluador compartido para cada permiso. `perfil: null` = sin asignar. */
export function motivosDe(
  persona: Persona,
  perfil: Perfil | null,
  excepciones: Excepciones,
  modulos: Readonly<Record<Modulo, boolean>>
): Motivos {
  const propietario = persona.rolBase === "owner";
  const sujeto: Sujeto = {
    usuarioId: persona.userId,
    membresia: { organizacionId: "vista", rolBase: persona.rolBase },
    perfil: propietario ? null : perfil,
    excepciones: propietario ? [] : excepciones,
  };
  return Object.fromEntries(
    PERMISOS.map((p) => [p, evaluar(sujeto, p, { organizacionId: "vista", modulos }).motivo])
  ) as Motivos;
}

export const concedidos = (motivos: Motivos) => PERMISOS.filter((p) => motivos[p] === "concedido");

export function permisosPrevistos(
  persona: Persona & { excepciones: Excepciones },
  perfil: Perfil | null,
  modulos: Readonly<Record<Modulo, boolean>>
): Permiso[] {
  return concedidos(motivosDe(persona, perfil, persona.excepciones, modulos));
}

/** Lo que el perfil y las excepciones le dan, aunque le falte el requisito. */
export const loTiene = (motivo: Motivo) => motivo === "concedido" || motivo === "requisito_ausente";

/** El requisito más básico que falta, para decir «Necesita «…»». */
export function requisitoQueFalta(permiso: Permiso, motivos: Motivos): Permiso | null {
  return requisitosDe(permiso).filter((r) => motivos[r] !== "concedido").at(-1) ?? null;
}

/** ¿Puede tener excepción con este perfil (en algún sentido)? */
export function admiteExcepcion(perfil: Perfil | null, permiso: string): boolean {
  return excepcionAplica(perfil, { permiso, efecto: "permitir" });
}

/**
 * Excepciones resultantes de dejar un permiso en `quiere`: vuelve a la guardada
 * si ya lo daba, se quita si basta el perfil y si no se crea. Nunca toca los
 * dependientes.
 */
export function conInterruptor(
  guardadas: ReadonlyMap<string, string>,
  borrador: ReadonlyMap<string, string>,
  permiso: Permiso,
  quiere: boolean,
  tiene: (excepciones: ReadonlyMap<string, string>) => boolean
): Map<string, string> {
  const nuevo = new Map(borrador);
  const antes = guardadas.get(permiso);
  nuevo.delete(permiso);
  if (antes && tiene(guardadas) === quiere) nuevo.set(permiso, antes);
  else if (tiene(nuevo) !== quiere) nuevo.set(permiso, quiere ? "permitir" : "denegar");
  return nuevo;
}

/** Lo que hay que enviar para pasar de unas excepciones a otras. */
export function cambiosEntre(antes: ReadonlyMap<string, string>, ahora: ReadonlyMap<string, string>) {
  return [...new Set([...antes.keys(), ...ahora.keys()])]
    .filter((p) => antes.get(p) !== ahora.get(p))
    .map((permiso) => ({ permiso, efecto: ahora.get(permiso) ?? "heredar" }));
}

const DELICADOS = new Set<Permiso>([
  "abonos.anular", "pedidos.autorizar_bajo_costo", "inventario.costos", "inventario.precios",
  "datos.exportar", "conversaciones.eliminar", "contactos.importar", "contactos.exportar", "equipo.alta", "promociones.gestionar",
]);

/** Aviso al permitir algo delicado, o null. */
export function alcanceDelicado(permiso: Permiso): string | null {
  if (!DELICADOS.has(permiso) && !permiso.endsWith(".configurar")) return null;
  if (permiso === "abonos.anular") return "Podrá anular abonos y también registrar o anular devoluciones.";
  if (permiso === "promociones.gestionar") return "Podrá crear, editar y eliminar promociones.";
  const e = ETIQUETA_PERMISO[permiso];
  if (permiso === "datos.exportar" || permiso === "equipo.alta") return `${e}.`;
  return `Podrá ${e.charAt(0).toLowerCase()}${e.slice(1)}.`;
}

/** ¿La excepción guardada surte efecto con este perfil? */
export function excepcionAplica(perfil: Perfil | null, e: { permiso: string; efecto: string }): boolean {
  return validarExcepcion(perfil, e.permiso, e.efecto).ok;
}

export type EntradaMenu = NavItem & { visible: boolean };
export type OpcionAjustes = { href: string; label: string; visible: boolean };
export type MenuDePersona = {
  grupos: { titulo: string; entradas: EntradaMenu[] }[];
  ajustes: { titulo: string; links: OpcionAjustes[] }[];
};

/**
 * El menú que verá la persona, calculado con las MISMAS funciones que pintan la
 * navegación. El universo es el del propietario con los módulos activos.
 * `entra: false` (sin perfil) deja todo oculto: esa persona no accede.
 */
export function menuDePersona(
  modulos: ModulosDelMenu,
  persona: { rolBase: string; entra: boolean; permisos: readonly Permiso[]; perfil?: string | null }
): MenuDePersona {
  const opciones = (role: string, permisos: readonly Permiso[], campanas: boolean, universo = false) => ({
    barra: appNavGroups({
      agenda: modulos.agenda, pedidos: modulos.pedidos, campanas,
      agente: modulos.agente === "activado", role, permisos,
    }),
    // En el universo entran también las entradas que el propietario no necesita («Apps conectadas»).
    ajustes: settingsSections({
      ...argumentosDeAjustes(modulos, role, permisos), ...(universo && { misApps: modulos.api }),
    }),
  });
  // `modulos.campanas` es la de quien mira (solo llega aquí el propietario).
  const todo = opciones("owner", PERMISOS, modulos.campanas, true);
  const suyo = opciones(persona.rolBase, persona.permisos,
    modulos.campanas && puedeVerCampanas(persona.rolBase, { perfil: persona.perfil ?? "sin_asignar" }));
  const ve = new Set(
    persona.entra
      ? [...suyo.barra.flatMap((g) => g.items), ...suyo.ajustes.flatMap((s) => s.links)].map((i) => i.href)
      : []
  );
  const primeroVisibles = <T extends { visible: boolean }>(l: T[]) =>
    [...l].sort((a, b) => Number(b.visible) - Number(a.visible));
  return {
    grupos: todo.barra.map((g) => ({
      titulo: g.title ?? "",
      entradas: g.items.map((i) => ({ ...i, visible: ve.has(i.href) })),
    })),
    ajustes: todo.ajustes
      // «Apps conectadas» sustituye a «API y MCP»: solo se enseña a quien la tendrá.
      .map((s) => ({ titulo: s.title, links: primeroVisibles(s.links
        .filter((l) => l.href !== "/settings/apps" || ve.has(l.href))
        .map((l) => ({ ...l, visible: ve.has(l.href) }))) }))
      .sort((a, b) => Number(b.links.some((l) => l.visible)) - Number(a.links.some((l) => l.visible))),
  };
}

/** Entradas principales (sin «Ajustes», que se cuenta por sus opciones). */
function entradasPrincipales(menu: MenuDePersona): EntradaMenu[] {
  return menu.grupos.flatMap((g) => g.entradas).filter((e) => e.href !== SETTINGS_ITEM.href);
}

function visiblesDe(menu: MenuDePersona): Map<string, string> {
  return new Map(
    [...entradasPrincipales(menu), ...menu.ajustes.flatMap((s) => s.links)]
      .filter((i) => i.visible)
      .map((i) => [i.href, i.label])
  );
}

const cuantos = (n: number) => `${n} ${n === 1 ? "permiso" : "permisos"}`;

export function diferenciaPermisos(antes: readonly Permiso[], ahora: readonly Permiso[]) {
  const gana = ahora.filter((p) => !antes.includes(p));
  const pierde = antes.filter((p) => !ahora.includes(p));
  const partes = [
    gana.length ? `gana ${cuantos(gana.length)}` : "",
    pierde.length ? `pierde ${gana.length ? pierde.length : cuantos(pierde.length)}` : "",
  ].filter(Boolean);
  const texto = partes.length ? partes.join(" y ") : "sus permisos no cambian";
  return { gana, pierde, resumen: texto[0]!.toUpperCase() + texto.slice(1) };
}

/** «En el menú: gana A y B; pierde X, Y y 3 más», o null si el menú no cambia. */
export function diferenciaMenu(antes: MenuDePersona, ahora: MenuDePersona): string | null {
  const a = visiblesDe(antes);
  const b = visiblesDe(ahora);
  const lado = (verbo: string, l: string[]) =>
    l.length === 0 ? ""
    : l.length === 1 ? `${verbo} ${l[0]}`
    : l.length === 2 ? `${verbo} ${l[0]} y ${l[1]}`
    : `${verbo} ${l[0]}, ${l[1]} y ${l.length - 2} más`;
  const partes = [
    lado("gana", [...b].filter(([h]) => !a.has(h)).map(([, n]) => n)),
    lado("pierde", [...a].filter(([h]) => !b.has(h)).map(([, n]) => n)),
  ].filter(Boolean);
  return partes.length ? `En el menú: ${partes.join("; ")}` : null;
}

/** Cuántas entradas principales se ven (contador de la pestaña Menú). */
export const contarEntradas = (menu: MenuDePersona) =>
  menu.grupos.flatMap((g) => g.entradas).filter((e) => e.visible).length;

/* ---------- Perfiles ---------- */

/** Quién tiene un perfil (`id` es la clave del fijo o el id del personalizado). */
export function personasDePerfil<M extends { esPropietario: boolean; perfil: { tipo: string; clave?: string; id?: string } }>(
  miembros: readonly M[],
  id: string
): M[] {
  return miembros.filter((m) => !m.esPropietario && (m.perfil.clave === id || m.perfil.id === id));
}

/** Lo que da un perfil a secas, con las mismas funciones que la vista de una persona. */
export function vistaDePerfil(modulos: ModulosDelMenu, perfil: Perfil) {
  const activos = { pedidos: modulos.pedidos, agenda: modulos.agenda, api: modulos.api };
  const motivos = motivosDe({ userId: "perfil", rolBase: "member" }, perfil, [], activos);
  const permitidos = concedidos(motivos);
  return { modulos: activos, motivos, permitidos, menu: menuDePersona(modulos, { rolBase: "member", entra: true, permisos: permitidos,
    perfil: perfil.tipo === "sistema" ? perfil.clave : "personalizado" }) };
}

export type EdicionPerfil = {
  seleccion: string[];
  /** Por cada permiso apagado, los que arrastró: vuelven si se reactiva. */
  memoria: Partial<Record<string, string[]>>;
};

/** Encender arrastra los requisitos (y lo que se apagó con él); apagar, los dependientes. */
export function alternarEnPerfil({ seleccion, memoria }: EdicionPerfil, permiso: Permiso) {
  const encender = !seleccion.includes(permiso);
  const candidatos = encender
    ? [...new Set([...requisitosDe(permiso), ...(memoria[permiso] ?? [])])]
    : dependientesDe(permiso);
  const otros = candidatos.filter((p) => seleccion.includes(p) !== encender);
  const todos: string[] = [permiso, ...otros];
  const nueva = { ...memoria };
  delete nueva[permiso];
  if (!encender && otros.length) nueva[permiso] = otros;
  return {
    seleccion: encender ? [...seleccion, ...todos] : seleccion.filter((p) => !todos.includes(p)),
    memoria: nueva,
    aviso: otros.length
      ? `También se ${encender ? "encendió" : "apagó"}: ${otros.map(etiquetaPermiso).join(", ")}.`
      : "",
  };
}

/** La señal de una fila al editar un perfil: una sola, o ninguna. */
export function senalDeFila(guardados: readonly string[], edicion: EdicionPerfil, permiso: string): string | null {
  const ahora = edicion.seleccion.includes(permiso);
  if (ahora === guardados.includes(permiso)) return null;
  const causa = ahora ? undefined : Object.keys(edicion.memoria).find((k) => edicion.memoria[k]?.includes(permiso));
  return causa ? `Se apaga con «${etiquetaPermiso(causa)}»` : "Cambiado";
}

/** Permisos guardados sin su requisito (perfiles anteriores a las dependencias). */
export function sinRequisito(seleccion: readonly string[]): string[] {
  return seleccion.filter((p) => esPermiso(p) && requisitosDe(p).some((r) => !seleccion.includes(r)));
}

export function completarRequisitos(seleccion: readonly string[]): string[] {
  return [...new Set([...seleccion, ...seleccion.flatMap((p) => (esPermiso(p) ? requisitosDe(p) : []))])];
}

/** «Quita 5 permisos», «Añade 2 y quita 1»… u otra cosa si no cambian permisos. */
export function resumenCambioPerfil(antes: readonly string[], ahora: readonly string[]) {
  const anade = ahora.filter((p) => !antes.includes(p)) as Permiso[];
  const quita = antes.filter((p) => !ahora.includes(p)) as Permiso[];
  const texto = anade.length && quita.length ? `Añade ${anade.length} y quita ${quita.length}`
    : anade.length ? `Añade ${plural(anade.length, "permiso", "permisos")}`
    : quita.length ? `Quita ${plural(quita.length, "permiso", "permisos")}`
    : "Sin cambios en los permisos";
  return { anade, quita, texto };
}

/** Lo que se copia al duplicar y lo que un perfil personalizado no puede tener. */
export function copiaDePerfil(
  nombre: string,
  origen: { tipo: "sistema"; clave: ClavePerfil; permisos: readonly string[] } | { tipo: "personalizado"; permisos: readonly string[] },
  existentes: readonly string[]
) {
  const permisos: string[] = origen.tipo === "sistema"
    ? clonarPerfil(origen.clave).map((c) => c.permiso)
    : [...origen.permisos];
  let propuesto = `Copia de ${nombre}`;
  for (let i = 2; existentes.includes(propuesto); i++) propuesto = `Copia de ${nombre} ${i}`;
  return { nombre: propuesto.slice(0, 80), permisos, omitidos: origen.permisos.filter((p) => !permisos.includes(p)) };
}
