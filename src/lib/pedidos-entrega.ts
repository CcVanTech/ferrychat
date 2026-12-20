/**
 * 087 — Lógica pura de la entrega de un pedido (sin React ni red): la fecha
 * (Hoy / Mañana / Otra) y el texto que se copia de una dirección guardada.
 *
 * «Hoy» y «Mañana» salen del reloj del NAVEGADOR de quien arma el pedido y el
 * servidor guarda solo la fecha (`YYYY-MM-DD`, sin hora ni zona): no depende
 * del invariante UTC ni de la zona de la Agenda.
 */

export type DireccionGuardada = {
  id: string;
  label: string | null;
  street: string;
  city: string | null;
  sector: string | null;
  reference: string | null;
  isPrimary: boolean;
};

export type CamposDireccion = Pick<DireccionGuardada, "street" | "city" | "sector" | "reference">;

/**
 * Texto que se COPIA al pedido. Orden fijo: calle, sector, ciudad, referencia;
 * una línea por dato y sin los vacíos. La etiqueta (alias) no se copia.
 */
export function textoDeDireccion(d: CamposDireccion): string {
  return [d.street, d.sector, d.city, d.reference]
    .map((parte) => parte?.trim() ?? "")
    .filter((parte) => parte.length > 0)
    .join("\n");
}

/** Nombre corto para el resumen: el alias o, sin él, la calle. */
export const nombreDeDireccion = (d: Pick<DireccionGuardada, "label" | "street">): string =>
  d.label?.trim() || d.street.trim();

// ---------- fechas ----------

export type OpcionFecha = "hoy" | "manana" | "otra";

const FORMA_FECHA = /^(\d{4})-(\d{2})-(\d{2})$/;

/** `YYYY-MM-DD` real del calendario (rechaza 2026-02-30 y formas sueltas). */
export function esFechaValida(valor: string): boolean {
  const m = FORMA_FECHA.exec(valor);
  if (!m) return false;
  const [anio, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const f = new Date(Date.UTC(anio, mes - 1, dia));
  return f.getUTCFullYear() === anio && f.getUTCMonth() === mes - 1 && f.getUTCDate() === dia;
}

/** Fecha local (reloj de quien llama) como `YYYY-MM-DD`. */
export function fechaLocalISO(ahora: Date, desplazarDias = 0): string {
  const f = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() + desplazarDias);
  const dos = (n: number) => String(n).padStart(2, "0");
  return `${f.getFullYear()}-${dos(f.getMonth() + 1)}-${dos(f.getDate())}`;
}

export const fechaDeHoy = (ahora: Date): string => fechaLocalISO(ahora, 0);
export const fechaDeManana = (ahora: Date): string => fechaLocalISO(ahora, 1);

/** Qué opción del selector corresponde a la fecha guardada (null = sin fecha). */
export function opcionDeFecha(fecha: string | null | undefined, ahora: Date): OpcionFecha | null {
  if (!fecha) return null;
  if (fecha === fechaDeHoy(ahora)) return "hoy";
  if (fecha === fechaDeManana(ahora)) return "manana";
  return "otra";
}

/** Fecha concreta de una opción; «otra» usa la que la persona eligió (null si aún no). */
export function fechaDeOpcion(opcion: OpcionFecha, ahora: Date, otra: string | null): string | null {
  if (opcion === "hoy") return fechaDeHoy(ahora);
  if (opcion === "manana") return fechaDeManana(ahora);
  return otra && esFechaValida(otra) ? otra : null;
}

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** «Hoy», «Mañana» o «12 dic» (con año si no es el actual). Sin fecha: «Sin fecha». */
export function etiquetaDeFecha(fecha: string | null | undefined, ahora: Date): string {
  if (!fecha || !esFechaValida(fecha)) return "Sin fecha";
  const opcion = opcionDeFecha(fecha, ahora);
  if (opcion === "hoy") return "Hoy";
  if (opcion === "manana") return "Mañana";
  const [anio, mes, dia] = fecha.split("-").map(Number) as [number, number, number];
  const base = `${dia} ${MESES[mes - 1]}`;
  return anio === ahora.getFullYear() ? base : `${base} ${anio}`;
}

/** Resumen plegado de Entrega: tipo, fecha y alias («A domicilio · Mañana · Casa»). */
export function resumenDeEntrega(e: {
  tipo: "retiro" | "domicilio"; fecha: string | null | undefined; alias: string | null; ahora: Date;
}): string {
  const partes = [e.tipo === "domicilio" ? "A domicilio" : "Retiro"];
  if (e.fecha) partes.push(etiquetaDeFecha(e.fecha, e.ahora));
  if (e.tipo === "domicilio" && e.alias) partes.push(e.alias);
  return partes.join(" · ");
}

// ---------- dirección nueva escrita en el pedido ----------

/** Formulario de «+ Nueva dirección». `guardar` = «Guardar para próximos pedidos». */
export type NuevaDireccion = {
  label: string; street: string; city: string; sector: string; reference: string; guardar: boolean;
};

export const NUEVA_DIRECCION_VACIA: NuevaDireccion = {
  label: "", street: "", city: "", sector: "", reference: "", guardar: false,
};

/** Solo la calle y número es obligatoria; sin ella no se usa ni se guarda una dirección parcial. */
export const nuevaDireccionValida = (n: Pick<NuevaDireccion, "street">): boolean => n.street.trim().length > 0;

/** Una línea para listas y resúmenes («Centro, Guayaquil, junto a la farmacia»). */
export function lineaDeDireccion(d: CamposDireccion): string {
  return textoDeDireccion(d).replace(/\n/g, ", ");
}

/**
 * Qué texto de dirección tiene el pedido: el de la dirección nueva (si se está
 * escribiendo una) o el elegido/actual. Es lo que decide si el domicilio es válido.
 */
export function textoEfectivoDeDireccion(e: { direccion: string; nueva: NuevaDireccion | null }): string {
  return e.nueva ? textoDeDireccion(e.nueva) : e.direccion.trim();
}
