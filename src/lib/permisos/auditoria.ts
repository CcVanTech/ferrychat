import { esPermiso } from "./catalogo";
import { esPerfilSistema } from "./perfiles";

/**
 * 118 — Copia cerrada de los formatos y motivos internos de la copia parcial.
 * El motor de permisos solo importa módulos relativos de `lib/permisos`; una
 * prueba unitaria verifica que ambos catálogos coinciden con
 * `@/lib/privacidad-exportacion`.
 */
const FORMATOS_COPIA = ["pdf", "json"] as const;
type FormatoCopia = (typeof FORMATOS_COPIA)[number];
const MOTIVOS_COPIA = [
  "solicitud_cliente",
  "requerimiento_legal",
  "revision_administrativa",
  "otro_autorizado",
] as const;
type MotivoCopia = (typeof MOTIVOS_COPIA)[number];
const esFormatoCopia = (valor: unknown): valor is FormatoCopia =>
  typeof valor === "string" && (FORMATOS_COPIA as readonly string[]).includes(valor);
const esMotivoCopia = (valor: unknown): valor is MotivoCopia =>
  typeof valor === "string" && (MOTIVOS_COPIA as readonly string[]).includes(valor);

/**
 * 098 — Auditoría de autorización. Puro: define el catálogo cerrado de
 * acciones y la forma estricta de `antes` / `despues`, que solo admite IDs de
 * perfil, claves de permiso, efectos y motivos de catálogo cerrado. Nunca
 * nombres, correos, teléfonos, textos libres ni secretos
 * (`docs/contratos/permisos/auditoria.md`).
 */

export const ACCIONES_AUDITORIA = [
  "acceso.cuenta_creada",
  // 129 — ciclo de vida de las cuentas del equipo
  "acceso.persona_retirada",
  "acceso.cuenta_reactivada",
  "acceso.contrasena_restablecida",
  "acceso.contrasena_cambiada",
  "acceso.perfil_creado",
  "acceso.perfil_editado",
  "acceso.perfil_borrado",
  "acceso.perfil_asignado",
  "acceso.perfil_desasignado",
  "acceso.excepcion_creada",
  "acceso.excepcion_cambiada",
  "acceso.excepcion_retirada",
  "acceso.ultimo_propietario_intento",
  "migracion.asignada",
  "migracion.sin_asignar",
  "migracion.revision_confirmada",
  "autorizacion.denegada",
  "autorizacion.politica_aplicada",
  // 109 — devoluciones manuales (C05)
  "devolucion.registrar",
  "devolucion.anular",
  // 117 — autorización de venta bajo costo
  "pedido.autorizacion_costo",
  // 143 — borradores escritos por una llave o app
  "pedido.borrador_creado",
  "pedido.borrador_editado",
  "precio.autorizacion_bajo_costo",
  "precio.autorizacion_revocada",
  // 118 — privacidad: exportación acotada, vista previa y cierre de borrado 026
  "privacidad.exportar",
  "privacidad.vista_previa",
  "privacidad.eliminar_contacto",
  // 124 — Actividad del negocio: constancia de cambios sensibles
  "articulo.creado",
  "articulo.editado",
  "articulo.precio_cambiado",
  "articulo.costo_cambiado",
  "articulo.archivado",
  "articulo.eliminado",
  "conversacion.eliminada",
  "datos.exportados",
  "datos.importados",
  "ajustes.cambiados",
  "canal.cambiado",
  "llave.creada",
  "llave.revocada",
  "agente.activado",
  "articulo.impuestos_programados",
  "categoria.creada",
  "categoria.editada",
  "categoria.eliminada",
  "familia.creada",
  "familia.editada",
  "familia.eliminada",
  "promocion.creada",
  "promocion.editada",
  "promocion.activada",
  "promocion.desactivada",
  "promocion.eliminada",
  "etapa.creada",
  "etapa.editada",
  "etapa.eliminada",
  "app.revocada",
  "plantilla.creada",
  "respuesta.creada",
  "respuesta.editada",
  "respuesta.eliminada",
  "conocimiento.creado",
  "conocimiento.editado",
  "conocimiento.eliminado",
] as const;

/** 124 — Qué se exportó o importó, qué sección de Ajustes y qué canal. Nunca valores. */
export const TIPOS_DE_DATOS = ["inventario", "movimientos", "respaldo_inventario", "contactos"] as const;
export const SECCIONES_DE_AJUSTES = [
  "empresa", "pagos", "cobro", "impresion", "marca", "apariencia", "ia", "anuncios",
  "agenda", "zoom", "google", "webhook", "agente", "zona",
] as const;
export const CANALES_AUDITORIA = ["whatsapp", "instagram", "messenger", "tiktok"] as const;

export type AccionAuditoria = (typeof ACCIONES_AUDITORIA)[number];

export const TIPOS_ACTOR_AUDITORIA = ["sesion", "llave", "oauth", "bot", "sistema"] as const;
export type TipoActorAuditoria = (typeof TIPOS_ACTOR_AUDITORIA)[number];

export const RESULTADOS_AUDITORIA = ["permitido", "denegado"] as const;
export type ResultadoAuditoria = (typeof RESULTADOS_AUDITORIA)[number];

export const TIPOS_OBJETIVO_AUDITORIA = ["membresia", "perfil", "organizacion", "pedido", "articulo", "contacto", "conversacion",
  "categoria", "familia", "promocion", "etapa", "app", "plantilla", "respuesta", "conocimiento"] as const;
export type TipoObjetivoAuditoria = (typeof TIPOS_OBJETIVO_AUDITORIA)[number];

export const MOTIVOS_SIN_ASIGNAR = [
  "rol_compuesto",
  "rol_desconocido",
  "membresia_ambigua",
  "membresia_repetida",
  "manual",
] as const;
export type MotivoSinAsignar = (typeof MOTIVOS_SIN_ASIGNAR)[number];

export const EFECTOS_AUDITORIA = ["permitir", "denegar", "heredar"] as const;
export type EfectoAuditoria = (typeof EFECTOS_AUDITORIA)[number];

/** Límite por actor y minuto para no inundar la auditoría con denegaciones. */
export const LIMITE_DENEGACIONES_POR_MINUTO = 10;

export type DetalleAuditoria = {
  /** ID interno opaco de un perfil personalizado. */
  perfilId?: string;
  /** Clave fija de un perfil predefinido (no es un nombre escrito por nadie). */
  perfilSistema?: string;
  /** Claves del catálogo de permisos, nunca texto libre. */
  permisos?: readonly string[];
  efecto?: string;
  motivo?: string;
  /** 118 — Formato y motivo interno estructurado de una copia parcial; sin texto libre. */
  formato?: FormatoCopia;
  motivoOperativo?: MotivoCopia;
  /** 124 — Importes en centavos, IVA en puntos base y contadores. */
  precioCentavos?: number;
  costoCentavos?: number;
  ivaPb?: number;
  cantidad?: number;
  tipoDatos?: (typeof TIPOS_DE_DATOS)[number];
  seccion?: (typeof SECCIONES_DE_AJUSTES)[number];
  canal?: (typeof CANALES_AUDITORIA)[number];
};

const NUMERICOS = ["precioCentavos", "costoCentavos", "ivaPb", "cantidad"] as const;
const DE_CATALOGO = {
  tipoDatos: TIPOS_DE_DATOS,
  seccion: SECCIONES_DE_AJUSTES,
  canal: CANALES_AUDITORIA,
} as const;

export type MotivoAuditoriaInvalida =
  | "detalle_invalido"
  | "campo_no_permitido"
  | "valor_no_permitido";

export class ErrorAuditoria extends Error {
  constructor(public readonly motivo: MotivoAuditoriaInvalida) {
    super(`Auditoría rechazada: ${motivo}`);
    this.name = "ErrorAuditoria";
  }
}

const CLAVES_DETALLE = [
  "perfilId",
  "perfilSistema",
  "permisos",
  "efecto",
  "motivo",
  "formato",
  "motivoOperativo",
  "precioCentavos",
  "costoCentavos",
  "ivaPb",
  "cantidad",
  "tipoDatos",
  "seccion",
  "canal",
] as const;
const ID_OPACO = /^[A-Za-z0-9_.:-]{1,160}$/;

export function esAccionAuditoria(valor: string): valor is AccionAuditoria {
  return (ACCIONES_AUDITORIA as readonly string[]).includes(valor);
}

export function esTipoActorAuditoria(valor: string): valor is TipoActorAuditoria {
  return (TIPOS_ACTOR_AUDITORIA as readonly string[]).includes(valor);
}

export function esResultadoAuditoria(valor: string): valor is ResultadoAuditoria {
  return (RESULTADOS_AUDITORIA as readonly string[]).includes(valor);
}

export function esTipoObjetivoAuditoria(valor: string): valor is TipoObjetivoAuditoria {
  return (TIPOS_OBJETIVO_AUDITORIA as readonly string[]).includes(valor);
}

export function esMotivoSinAsignar(valor: string): valor is MotivoSinAsignar {
  return (MOTIVOS_SIN_ASIGNAR as readonly string[]).includes(valor);
}

export function esEfectoAuditoria(valor: string): valor is EfectoAuditoria {
  return (EFECTOS_AUDITORIA as readonly string[]).includes(valor);
}

/** Valida un ID opaco (no admite espacios, `@`, ni texto libre). */
export function esIdOpaco(valor: string): boolean {
  return ID_OPACO.test(valor);
}

/**
 * Deja solo la forma permitida de `antes` / `despues`. Lanza `ErrorAuditoria`
 * ante cualquier clave o valor fuera del catálogo; nunca repite el valor
 * recibido en el error.
 */
export function sanearDetalle(valor: unknown): DetalleAuditoria | null {
  if (valor === null || valor === undefined) return null;
  if (typeof valor !== "object" || Array.isArray(valor)) throw new ErrorAuditoria("detalle_invalido");

  const salida: DetalleAuditoria = {};
  for (const [clave, bruto] of Object.entries(valor as Record<string, unknown>)) {
    if (bruto === undefined || bruto === null) continue;
    if (!(CLAVES_DETALLE as readonly string[]).includes(clave)) throw new ErrorAuditoria("campo_no_permitido");
    if ((NUMERICOS as readonly string[]).includes(clave)) {
      if (!Number.isSafeInteger(bruto) || (bruto as number) < 0) throw new ErrorAuditoria("valor_no_permitido");
      salida[clave as (typeof NUMERICOS)[number]] = bruto as number;
      continue;
    }
    if (Object.hasOwn(DE_CATALOGO, clave)) {
      const k = clave as keyof typeof DE_CATALOGO;
      if (!(DE_CATALOGO[k] as readonly unknown[]).includes(bruto)) throw new ErrorAuditoria("valor_no_permitido");
      (salida as Record<string, unknown>)[k] = bruto;
      continue;
    }
    switch (clave) {
      case "perfilId":
        if (typeof bruto !== "string" || !esIdOpaco(bruto)) throw new ErrorAuditoria("valor_no_permitido");
        salida.perfilId = bruto;
        break;
      case "perfilSistema":
        if (typeof bruto !== "string" || !esPerfilSistema(bruto)) throw new ErrorAuditoria("valor_no_permitido");
        salida.perfilSistema = bruto;
        break;
      case "permisos": {
        if (!Array.isArray(bruto) || bruto.length > 200) throw new ErrorAuditoria("valor_no_permitido");
        const permisos = new Set<string>();
        for (const p of bruto) {
          if (typeof p !== "string" || !esPermiso(p)) throw new ErrorAuditoria("valor_no_permitido");
          permisos.add(p);
        }
        salida.permisos = [...permisos].sort();
        break;
      }
      case "efecto":
        if (typeof bruto !== "string" || !esEfectoAuditoria(bruto)) throw new ErrorAuditoria("valor_no_permitido");
        salida.efecto = bruto;
        break;
      case "motivo":
        if (typeof bruto !== "string" || !esMotivoSinAsignar(bruto)) throw new ErrorAuditoria("valor_no_permitido");
        salida.motivo = bruto;
        break;
      case "formato":
        if (!esFormatoCopia(bruto)) throw new ErrorAuditoria("valor_no_permitido");
        salida.formato = bruto;
        break;
      case "motivoOperativo":
        if (!esMotivoCopia(bruto)) throw new ErrorAuditoria("valor_no_permitido");
        salida.motivoOperativo = bruto;
        break;
    }
  }
  return Object.keys(salida).length > 0 ? salida : null;
}
