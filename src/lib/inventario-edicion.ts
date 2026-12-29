import { formularioDe, validarEdicion, type FormularioArticulo } from "@/lib/inventario-editar";
import { parseMoneyToCents } from "@/lib/money";
import { ajusteSeguro, fondoSeguro, type AjusteImagen, type FondoArticulo } from "@/lib/inventario-apariencia";
import { esClaveIcono, type ClaveIcono } from "@/lib/inventario-iconos";
import { descripcionArticuloSchema } from "@/lib/inventario-ficha";

/**
 * 081 (F3b/F3c) — Estado de la pestaña «Editar»: nombre, SKU, datos y apariencia
 * viven juntos y se guardan con UNA sola llamada PATCH (éxito o fracaso único).
 * La foto no entra aquí: se aplica al elegirla, por su propia ruta.
 */

export const MAX_NOMBRE = 160;
export const MAX_SKU = 80;

export type AparienciaEdicion = { icon: ClaveIcono | null; imageFit: AjusteImagen; imageBg: FondoArticulo };

export type EstadoEdicion = {
  name: string;
  sku: string;
  description: string;
  form: FormularioArticulo;
  /** 115 — costo unitario en texto («12.50») o `""` = sin costo registrado. */
  cost: string;
  /** Id de la categoría o `""` (sin categoría). */
  categoryId: string;
  familyId: string;
  apariencia: AparienciaEdicion;
};

export function estadoInicial(item: {
  name: string; sku: string;
  description?: string | null;
  priceMinor: number; taxRateBps: number | null; minimumStock: number;
  costMinor?: number | null;
  categoryId?: string | null; familyId?: string | null; icon?: string | null; imageFit?: string | null; imageBg?: string | null;
}): EstadoEdicion {
  return {
    name: item.name,
    sku: item.sku,
    description: item.description ?? "",
    form: formularioDe(item),
    cost: item.costMinor === null || item.costMinor === undefined ? "" : (item.costMinor / 100).toFixed(2),
    categoryId: item.categoryId ?? "",
    familyId: item.familyId ?? "",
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
  return a.price !== b.price || a.iva !== b.iva || a.taxPercent !== b.taxPercent || a.minimumStock !== b.minimumStock;
}

/** Los espacios de los extremos no cuentan: el servidor los recorta igual. */
const identidadCambiada = (a: EstadoEdicion, b: EstadoEdicion) => a.name.trim() !== b.name.trim() || a.sku.trim() !== b.sku.trim();

/** ¿Hay algo por guardar? (Aunque lo escrito aún no sea válido, está «sucio».) */
export function hayCambios(inicial: EstadoEdicion, actual: EstadoEdicion, conCategorias: boolean): boolean {
  return identidadCambiada(inicial, actual)
    || inicial.description.trim() !== actual.description.trim()
    || inicial.cost.trim() !== actual.cost.trim()
    || datosCambiados(inicial.form, actual.form)
    || (conCategorias && inicial.categoryId !== actual.categoryId)
    || inicial.familyId !== actual.familyId
    || aparienciaCambiada(inicial.apariencia, actual.apariencia);
}

/** Campo al que pertenece un error de validación (para mostrarlo junto a él). */
export type CampoEdicion = "name" | "sku" | "description" | "price" | "taxPercent" | "minimumStock" | "cost";

export type CuerpoDeCambios =
  | { ok: true; cuerpo: Record<string, unknown> | null }
  | { ok: false; mensaje: string; campo: CampoEdicion };

/**
 * Cuerpo del PATCH con SOLO lo que cambió (`null` si no hay nada). Nombre y SKU
 * van recortados y con las mismas reglas que el alta. Si los datos cambiaron se
 * validan y viajan precio, IVA y mínimo juntos; un dato inválido impide todo el
 * guardado (no se guarda a medias).
 */
export function cuerpoDeCambios(inicial: EstadoEdicion, actual: EstadoEdicion, conCategorias: boolean): CuerpoDeCambios {
  const cuerpo: Record<string, unknown> = {};
  const name = actual.name.trim();
  const sku = actual.sku.trim();
  if (name !== inicial.name.trim()) {
    if (!name) return { ok: false, campo: "name", mensaje: "El nombre no puede estar vacío." };
    if (name.length > MAX_NOMBRE) return { ok: false, campo: "name", mensaje: `El nombre admite hasta ${MAX_NOMBRE} caracteres.` };
    cuerpo.name = name;
  }
  if (sku !== inicial.sku.trim()) {
    if (!sku) return { ok: false, campo: "sku", mensaje: "El SKU no puede estar vacío." };
    if (sku.length > MAX_SKU) return { ok: false, campo: "sku", mensaje: `El SKU admite hasta ${MAX_SKU} caracteres.` };
    cuerpo.sku = sku;
  }
  if (datosCambiados(inicial.form, actual.form)) {
    const v = validarEdicion(actual.form);
    if (!v.ok) return { ok: false, mensaje: v.mensaje, campo: v.campo };
    Object.assign(cuerpo, v.datos);
  }
  if (actual.description.trim() !== inicial.description.trim()) {
    const descripcion = descripcionArticuloSchema.safeParse(actual.description);
    if (!descripcion.success) return { ok: false, campo: "description", mensaje: descripcion.error.issues[0]!.message };
    cuerpo.description = descripcion.data;
  }
  if (actual.cost.trim() !== inicial.cost.trim()) {
    const crudo = actual.cost.trim();
    if (!crudo) cuerpo.costMinor = null;
    else {
      const costo = parseMoneyToCents(crudo);
      if (costo === null) return { ok: false, campo: "cost", mensaje: "Revisa el costo." };
      cuerpo.costMinor = costo;
    }
  }
  if (conCategorias && inicial.categoryId !== actual.categoryId) cuerpo.categoryId = actual.categoryId || null;
  if (inicial.familyId !== actual.familyId) cuerpo.familyId = actual.familyId || null;
  if (inicial.apariencia.icon !== actual.apariencia.icon) cuerpo.icon = actual.apariencia.icon;
  if (inicial.apariencia.imageFit !== actual.apariencia.imageFit) cuerpo.imageFit = actual.apariencia.imageFit;
  if (inicial.apariencia.imageBg !== actual.apariencia.imageBg) cuerpo.imageBg = actual.apariencia.imageBg;
  return { ok: true, cuerpo: Object.keys(cuerpo).length ? cuerpo : null };
}

/** Qué mostrar (y junto a qué campo) cuando el servidor rechaza el guardado, por su código tipado. */
export function errorDeServidor(codigo: string | null): { campo: CampoEdicion | null; mensaje: string } | null {
  switch (codigo) {
    case "familia_invalida": return { campo: null, mensaje: "La familia ya no está disponible. Elige otra o deja el artículo sin familia." };
    case "sku_duplicado": return { campo: "sku", mensaje: "Ya existe otro artículo con ese SKU. Elige uno distinto." };
    case "icono_invalido": return { campo: null, mensaje: "Ese ícono no está en la lista. Elige otro." };
    case "ajuste_invalido": return { campo: null, mensaje: "El ajuste de la imagen no es válido." };
    case "fondo_invalido": return { campo: null, mensaje: "Ese fondo no es válido. Usa un atajo o un color #rrggbb." };
    default: return null;
  }
}
