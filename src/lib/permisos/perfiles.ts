import { ALCANCE_VIGENTE, definicionDe, esPermiso, PERMISOS, permisoDeDelegacion, type Permiso } from "./catalogo";
import { definicionDeOperacion, IDS_DE_OPERACION } from "./operaciones";

/**
 * 098 — Perfiles predefinidos y reglas de los personalizados. El propietario no
 * es un perfil asignable: lo define el rol base `owner`.
 */

export const PERFILES_SISTEMA = ["admin", "supervisor", "vendedor", "bodega"] as const;
export type ClavePerfil = (typeof PERFILES_SISTEMA)[number];

/** Lo que se guarda de un perfil personalizado; llega de la base, así que sin tipar. */
export type Concesion = { permiso: string; alcance: string };

export type Perfil =
  | { tipo: "sistema"; clave: ClavePerfil }
  | { tipo: "personalizado"; concesiones: readonly Concesion[] };

/**
 * 143 — Los predefinidos siguen delegando lo que ya podían (la delegación solo
 * recorta: sin el permiso del CRM no sirve). Lo nuevo lo enciende la propietaria.
 */
export const DELEGACION_HEREDADA: readonly Permiso[] = IDS_DE_OPERACION
  .filter((op) => definicionDeOperacion(op).paquete).map(permisoDeDelegacion);

const VENDEDOR: Permiso[] = [
  "conversaciones.ver",
  "conversaciones.responder",
  "contactos.ver",
  "contactos.editar",
  "ventas.operar",
  "pedidos.ver",
  "pedidos.operar",
  "promociones.aplicar",
  "abonos.registrar",
  "envios.operar",
  "etiquetas.ver_saldo",
  "inventario.ver",
  ...DELEGACION_HEREDADA,
];

const SUPERVISOR: Permiso[] = [...VENDEDOR, "inventario.existencias", "resultados.ver"];

const BODEGA: Permiso[] = [
  "envios.operar", "etiquetas.ver_saldo", "inventario.ver", "inventario.existencias", ...DELEGACION_HEREDADA,
];

/** Todo lo delegable menos marca y canales, que hoy son solo del propietario. */
const ADMIN: Permiso[] = PERMISOS.filter((p) => {
  const d = definicionDe(p);
  return !d.protegido && !d.soloPorExcepcionEn && p !== "marca.configurar" && p !== "canales.configurar";
});

export const PERMISOS_PERFIL: Record<ClavePerfil, ReadonlySet<Permiso>> = {
  admin: new Set(ADMIN),
  supervisor: new Set(SUPERVISOR),
  vendedor: new Set(VENDEDOR),
  bodega: new Set(BODEGA),
};

/**
 * Perfil de migración para quien hoy es `member`: lo de Vendedor más las
 * existencias. Sin precios, catálogo, exportación, resultados ni configuración.
 */
export const EQUIPO_TRANSITORIO: readonly Permiso[] = [...VENDEDOR, "inventario.existencias"];

export function esPerfilSistema(clave: string): clave is ClavePerfil {
  return (PERFILES_SISTEMA as readonly string[]).includes(clave);
}

export type ErrorDePerfil = {
  permiso: string;
  motivo: "desconocido" | "protegido" | "solo_por_excepcion" | "solo_predefinidos" | "alcance_no_disponible" | "repetido" | "requisito_ausente";
  /** Con `requisito_ausente`, el permiso que falta. */
  requiere?: Permiso;
};

/** Errores de un perfil personalizado antes de guardarlo; vacío = válido. */
export function validarPerfilPersonalizado(concesiones: readonly Concesion[]): ErrorDePerfil[] {
  const vistos = new Set<string>();
  const errores: ErrorDePerfil[] = [];
  for (const { permiso, alcance } of concesiones) {
    const fallo = (motivo: ErrorDePerfil["motivo"]) => errores.push({ permiso, motivo });
    if (vistos.has(permiso)) fallo("repetido");
    vistos.add(permiso);
    if (!esPermiso(permiso)) fallo("desconocido");
    else if (definicionDe(permiso).protegido) fallo("protegido");
    else if (definicionDe(permiso).soloPorExcepcionEn) fallo("solo_por_excepcion");
    else if (definicionDe(permiso).soloPredefinidos) fallo("solo_predefinidos");
    if (alcance !== ALCANCE_VIGENTE) fallo("alcance_no_disponible");
  }
  for (const permiso of vistos) {
    // Lo que ya se rechaza por otro motivo no necesita además pedir su requisito.
    if (!esPermiso(permiso) || errores.some((e) => e.permiso === permiso)) continue;
    for (const r of definicionDe(permiso).requiere ?? []) {
      if (!vistos.has(r)) errores.push({ permiso, motivo: "requisito_ausente", requiere: r as Permiso });
    }
  }
  return errores;
}

/** Concesiones de partida al clonar un predefinido; sin protegidos ni lo reservado a predefinidos. */
export function clonarPerfil(clave: ClavePerfil): Concesion[] {
  return [...PERMISOS_PERFIL[clave]]
    .filter((p) => !definicionDe(p).soloPredefinidos)
    .map((permiso) => ({ permiso, alcance: ALCANCE_VIGENTE }));
}

/** Permisos que un personalizado puede combinar y la UI de perfiles ofrece. */
export function permisosDelegables(): Permiso[] {
  return PERMISOS.filter((p) => {
    const d = definicionDe(p);
    return !d.protegido && !d.soloPorExcepcionEn && !d.soloPredefinidos;
  });
}
