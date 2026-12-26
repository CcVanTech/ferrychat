import type { AccionAuditoria } from "@/lib/permisos/auditoria";
import {
  appNavGroups, argumentosDeAjustes, settingsSections, SETTINGS_ITEM, type ModulosDelMenu, type NavItem,
} from "@/lib/nav";
import { definicionDe, dependientesDe, esPermiso, PERMISOS, requisitosDe, type Modulo, type Permiso } from "@/lib/permisos/catalogo";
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
  { area: "Contactos", permisos: ["contactos.ver", "contactos.editar", "contactos.importar"] },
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
      "envios.operar", "inventario.ver", "inventario.existencias", "inventario.precios",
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

/** Frase hecha y, para los rechazos, el intento en infinitivo. */
const FRASES: Record<AccionAuditoria, { hecho: string; intento: string }> = {
  "acceso.cuenta_creada": { hecho: "Se creó una cuenta del equipo", intento: "crear una cuenta del equipo" },
  "acceso.perfil_creado": { hecho: "Se creó un perfil personalizado", intento: "crear un perfil" },
  "acceso.perfil_editado": { hecho: "Se editó un perfil personalizado", intento: "editar un perfil" },
  "acceso.perfil_borrado": { hecho: "Se borró un perfil personalizado", intento: "borrar un perfil" },
  "acceso.perfil_asignado": { hecho: "Se asignó un perfil a una persona del equipo", intento: "asignar un perfil" },
  "acceso.perfil_desasignado": { hecho: "Se retiró el perfil de una persona del equipo", intento: "retirar un perfil" },
  "acceso.excepcion_creada": { hecho: "Se fijó una excepción individual", intento: "fijar una excepción" },
  "acceso.excepcion_cambiada": { hecho: "Se cambió una excepción individual", intento: "cambiar una excepción" },
  "acceso.excepcion_retirada": { hecho: "Se retiró una excepción individual", intento: "retirar una excepción" },
  "acceso.ultimo_propietario_intento": {
    hecho: "Se intentó cambiar al último propietario",
    intento: "cambiar al último propietario",
  },
  "migracion.asignada": { hecho: "La actualización asignó un perfil a una persona", intento: "asignar un perfil al actualizar" },
  "migracion.sin_asignar": { hecho: "La actualización dejó a una persona sin perfil", intento: "migrar un perfil" },
  "migracion.revision_confirmada": { hecho: "Se confirmó la revisión de perfiles", intento: "confirmar la revisión" },
  "autorizacion.denegada": { hecho: "Se rechazó una acción sin permiso", intento: "hacer una acción sin permiso" },
  "autorizacion.politica_aplicada": { hecho: "Se aplicaron los permisos del negocio", intento: "aplicar los permisos" },
  "devolucion.registrar": { hecho: "Se registró una devolución", intento: "registrar una devolución" },
  "devolucion.anular": { hecho: "Se anuló una devolución", intento: "anular una devolución" },
  "pedido.autorizacion_costo": { hecho: "Se autorizó un pedido por debajo del costo", intento: "autorizar un pedido bajo costo" },
  "precio.autorizacion_bajo_costo": { hecho: "Se autorizó un precio por debajo del costo", intento: "autorizar un precio bajo costo" },
  "precio.autorizacion_revocada": {
    hecho: "Se revocó la autorización de un precio bajo costo",
    intento: "revocar la autorización de un precio",
  },
  "privacidad.exportar": { hecho: "Se exportaron datos de un contacto", intento: "exportar datos de un contacto" },
  "privacidad.vista_previa": {
    hecho: "Se consultó la vista previa de datos de un contacto",
    intento: "ver los datos de un contacto",
  },
  "privacidad.eliminar_contacto": { hecho: "Se eliminó un contacto", intento: "eliminar un contacto" },
};

type Detalle = Record<string, unknown> | null;

export function fraseAuditoria(
  evento: { accion: string; permiso: string | null; resultado: string; antes: Detalle; despues: Detalle },
  perfiles: ReadonlyArray<{ id: string; nombre: string }> = []
): string {
  const frase = Object.prototype.hasOwnProperty.call(FRASES, evento.accion)
    ? FRASES[evento.accion as AccionAuditoria]
    : null;
  const denegado = evento.resultado === "denegado";
  if (!frase) return `${denegado ? "Intento rechazado" : "Actividad registrada"} (${evento.accion}).`;

  const detalle = evento.despues ?? evento.antes;
  const clave = detalle?.perfilSistema;
  const nombre =
    typeof clave === "string"
      ? ETIQUETA_PERFIL_SISTEMA[clave as keyof typeof ETIQUETA_PERFIL_SISTEMA]
      : perfiles.find((p) => p.id === detalle?.perfilId)?.nombre;
  const permiso = evento.permiso
    ?? (evento.accion.startsWith("acceso.excepcion") && Array.isArray(detalle?.permisos) ? String(detalle.permisos[0]) : null);

  let texto = denegado ? `Se rechazó un intento de ${frase.intento}` : frase.hecho;
  if (nombre) texto += `: «${nombre}»`;
  if (permiso) {
    const efecto = detalle?.efecto === "denegar" ? " (denegar)" : detalle?.efecto === "permitir" ? " (permitir)" : "";
    texto += `${nombre ? ", " : ": "}«${etiquetaPermiso(permiso)}»${efecto}`;
  }
  return `${texto}.`;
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
  "datos.exportar", "conversaciones.eliminar", "contactos.importar", "equipo.alta", "promociones.gestionar",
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
  persona: { rolBase: string; entra: boolean; permisos: readonly Permiso[] }
): MenuDePersona {
  const opciones = (role: string, permisos: readonly Permiso[]) => ({
    barra: appNavGroups({
      agenda: modulos.agenda, pedidos: modulos.pedidos, campanas: modulos.campanas,
      agente: modulos.agente === "activado", role, permisos,
    }),
    ajustes: settingsSections(argumentosDeAjustes(modulos, role, permisos)),
  });
  const todo = opciones("owner", PERMISOS);
  const suyo = opciones(persona.rolBase, persona.permisos);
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
      .map((s) => ({ titulo: s.title, links: primeroVisibles(s.links.map((l) => ({ ...l, visible: ve.has(l.href) }))) }))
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
  return { modulos: activos, motivos, permitidos, menu: menuDePersona(modulos, { rolBase: "member", entra: true, permisos: permitidos }) };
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
