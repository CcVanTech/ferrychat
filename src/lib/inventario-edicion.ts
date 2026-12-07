import { formularioDe, validarEdicion, type FormularioArticulo } from "@/lib/inventario-editar";
import { ajusteSeguro, fondoSeguro, type AjusteImagen, type FondoArticulo } from "@/lib/inventario-apariencia";
import { esClaveIcono, type ClaveIcono } from "@/lib/inventario-iconos";

/**
 * 081 (F3b) — Estado de la pestaña «Editar»: datos y apariencia viven juntos y
 * se guardan con UNA sola llamada PATCH (éxito o fracaso único). La foto no
 * entra aquí: se aplica al elegirla, por su propia ruta.
 */

export type AparienciaEdicion = { icon: ClaveIcono | null; imageFit: AjusteImagen; imageBg: FondoArticulo };

export type EstadoEdicion = {
  form: FormularioArticulo;
  /** Id de la categoría o `""` (sin categoría). */
  categoryId: string;
  apariencia: AparienciaEdicion;
};

export function estadoInicial(item: {
  priceMinor: number; taxRateBps: number | null; minimumStock: number;
  categoryId?: string | null; icon?: string | null; imageFit?: string | null; imageBg?: string | null;
}): EstadoEdicion {
  return {
    form: formularioDe(item),
    categoryId: item.categoryId ?? "",
    apariencia: {
      icon: esClaveIcono(item.icon) ? item.icon : null,
      imageFit: ajusteSeguro(item.imageFit),
      imageBg: fondoSeguro(item.imageBg),
    },
  };
}

export function aparienciaCambiada(a: AparienciaEdicion, b: AparienciaEdicion): boolean {
  return a.icon !== b.icon || a.imageFit !== b.imageFit || a.imageBg !== b.imageBg;
}

function datosCambiados(a: FormularioArticulo, b: FormularioArticulo): boolean {
  return a.price !== b.price || a.taxPercent !== b.taxPercent || a.minimumStock !== b.minimumStock;
}

/** ¿Hay algo por guardar? (Aunque lo escrito aún no sea válido, está «sucio».) */
export function hayCambios(inicial: EstadoEdicion, actual: EstadoEdicion, conCategorias: boolean): boolean {
  return datosCambiados(inicial.form, actual.form)
    || (conCategorias && inicial.categoryId !== actual.categoryId)
    || aparienciaCambiada(inicial.apariencia, actual.apariencia);
}

export type CuerpoDeCambios =
  | { ok: true; cuerpo: Record<string, unknown> | null }
  | { ok: false; mensaje: string };

/**
 * Cuerpo del PATCH con SOLO lo que cambió (`null` si no hay nada). Si los datos
 * cambiaron se validan y viajan precio, IVA y mínimo juntos; un dato inválido
 * impide todo el guardado (no se guarda a medias).
 */
export function cuerpoDeCambios(inicial: EstadoEdicion, actual: EstadoEdicion, conCategorias: boolean): CuerpoDeCambios {
  const cuerpo: Record<string, unknown> = {};
  if (datosCambiados(inicial.form, actual.form)) {
    const v = validarEdicion(actual.form);
    if (!v.ok) return { ok: false, mensaje: v.mensaje };
    Object.assign(cuerpo, v.datos);
  }
  if (conCategorias && inicial.categoryId !== actual.categoryId) cuerpo.categoryId = actual.categoryId || null;
  if (inicial.apariencia.icon !== actual.apariencia.icon) cuerpo.icon = actual.apariencia.icon;
  if (inicial.apariencia.imageFit !== actual.apariencia.imageFit) cuerpo.imageFit = actual.apariencia.imageFit;
  if (inicial.apariencia.imageBg !== actual.apariencia.imageBg) cuerpo.imageBg = actual.apariencia.imageBg;
  return { ok: true, cuerpo: Object.keys(cuerpo).length ? cuerpo : null };
}
