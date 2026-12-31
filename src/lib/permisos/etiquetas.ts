import { permisoDeDelegacion, type Permiso, type PermisoDeDelegacion } from "./catalogo";
import { definicionDeOperacion, IDS_DE_OPERACION } from "./operaciones";
import type { ClavePerfil } from "./perfiles";

/** 098 — Etiquetas en español para la UI de perfiles (el catálogo no cambia). */

export const ETIQUETA_PERFIL_SISTEMA: Record<ClavePerfil, string> = {
  admin: "Admin",
  supervisor: "Supervisor",
  vendedor: "Vendedor",
  bodega: "Bodega",
};

export const ETIQUETA_PERFIL: Record<ClavePerfil | "propietario" | "sin_asignar", string> = {
  propietario: "Propietario",
  admin: "Admin",
  supervisor: "Supervisor",
  vendedor: "Vendedor",
  bodega: "Bodega",
  sin_asignar: "Sin asignar",
};

const ETIQUETA_DELEGACION = Object.fromEntries(
  IDS_DE_OPERACION.map((op) => [permisoDeDelegacion(op), `Delegar: ${definicionDeOperacion(op).titulo}`]),
) as Record<PermisoDeDelegacion, string>;

export const ETIQUETA_PERMISO: Record<Permiso, string> = {
  ...ETIQUETA_DELEGACION,
  "equipo.perfiles": "Gestionar perfiles, asignaciones y excepciones",
  "auditoria.ver": "Consultar auditoría",
  "equipo.ver": "Ver equipo",
  "equipo.alta": "Alta operativa de cuentas",
  "conversaciones.ver": "Ver conversaciones",
  "conversaciones.responder": "Responder conversaciones",
  "conversaciones.eliminar": "Eliminar conversaciones",
  "contactos.ver": "Ver contactos",
  "contactos.editar": "Editar contactos",
  "contactos.importar": "Importar contactos",
  "contactos.exportar": "Exportar contactos",
  "ventas.operar": "Operar pipeline y citas",
  "pedidos.ver": "Ver pedidos",
  "pedidos.operar": "Operar pedidos",
  "promociones.aplicar": "Aplicar promociones",
  "promociones.gestionar": "Gestionar promociones",
  "pedidos.autorizar_bajo_costo": "Autorizar ventas por debajo del costo",
  "abonos.registrar": "Registrar abonos",
  "abonos.anular": "Anular abonos",
  "envios.operar": "Operar envíos",
  "etiquetas.ver_saldo": "Ver saldo en etiquetas de contraentrega",
  "inventario.ver": "Ver inventario",
  "inventario.existencias": "Ajustar y reponer existencias",
  "inventario.precios": "Cambiar precios e IVA",
  "inventario.costos": "Ver y editar costos y márgenes",
  "inventario.catalogo": "Gestionar catálogo",
  "datos.exportar": "Exportar datos",
  "resultados.ver": "Ver resultados globales",
  "respuestas.gestionar": "Gestionar respuestas rápidas",
  "agente.configurar": "Configurar agente y conocimiento",
  "negocio.configurar": "Configurar negocio",
  "marca.configurar": "Configurar marca",
  "canales.configurar": "Configurar canales",
  "integraciones.configurar": "Configurar integraciones",
};

/**
 * 098 — Aviso para una instalación previa que todavía no aplica la política.
 */
export const AVISO_PERMISOS_PREPARATORIO =
  "Las reglas de permisos se guardan, pero todavía no controlan operaciones comerciales: no restringen ventas, cobros ni inventario. La vista previa de permisos efectivos es informativa y prevista; no cambia accesos hasta que el propietario aplique los permisos revisados.";
