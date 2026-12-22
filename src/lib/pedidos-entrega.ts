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

/** Etiqueta corta del tipo de entrega para el resumen de solo lectura del detalle. */
export const ETIQUETA_ENTREGA: Record<"retiro" | "domicilio", string> = {
  retiro: "Retiro en tienda",
  domicilio: "A domicilio",
};

/** Dirección en una sola línea (datos separados por coma), sin espacios sobrantes. */
export function lineaDeTextoDeDireccion(texto: string): string {
  return texto
    .split(/\r?\n/)
    .map((parte) => parte.trim())
    .filter((parte) => parte.length > 0)
    .join(", ");
}

/**
 * Resumen compacto de la entrega para la pestaña Pedido: tipo, fecha amigable
 * y dirección en una línea (solo a domicilio). Un domicilio sin dirección se
 * marca con `faltaDireccion` para pintarlo en tono de aviso.
 */
export function resumenEntregaPedido(e: {
  tipo: "retiro" | "domicilio"; fecha: string | null | undefined; direccion: string; ahora: Date;
}): {
  tipo: "retiro" | "domicilio"; etiquetaTipo: string; etiquetaFecha: string; direccion: string; faltaDireccion: boolean;
} {
  const direccion = e.tipo === "domicilio" ? lineaDeTextoDeDireccion(e.direccion ?? "") : "";
  return {
    tipo: e.tipo,
    etiquetaTipo: ETIQUETA_ENTREGA[e.tipo],
    etiquetaFecha: etiquetaDeFecha(e.fecha, e.ahora),
    direccion,
    faltaDireccion: e.tipo === "domicilio" && direccion.length === 0,
  };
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

/**
 * Clave para reconocer «la misma dirección»: calle, ciudad, sector y referencia
 * sin distinguir mayúsculas ni espacios sobrantes (el alias no cuenta). Sirve
 * para que reintentar el alta no cree una copia.
 */
export function claveDeDireccion(d: { street: string; city?: string | null; sector?: string | null; reference?: string | null }): string {
  const norma = (v: string | null | undefined) => (v ?? "").trim().replace(/\s+/g, " ").toLowerCase();
  return [d.street, d.city, d.sector, d.reference].map(norma).join("\u001f");
}

// ---------- elección de dirección en un pedido existente ----------

/**
 * Lo que la persona eligió en la sección Entrega. `direccionId` es SOLO una
 * elección explícita de una dirección guardada (null = conserva la copia que ya
 * tiene el pedido): nunca se infiere comparando ids con la lista viva del cliente.
 */
export type EleccionDireccion = {
  /** Texto de dirección que tiene guardado el pedido (su copia); null en un pedido nuevo. */
  copiaPedido: string | null;
  /** Texto que quedaría: la copia, el de la guardada elegida o el de la dirección nueva. */
  textoEfectivo: string;
  direccionId: string | null;
  nueva: NuevaDireccion | null;
};

/** ¿Cambia algo de la dirección respecto de lo que el pedido ya tiene? */
export const direccionCambio = (e: EleccionDireccion): boolean =>
  e.nueva !== null || e.direccionId !== null || (e.copiaPedido ?? "") !== e.textoEfectivo;

/**
 * La parte de la dirección del PATCH. Una guardada elegida va por id (el servidor
 * copia su texto de ese momento, incluso si es el mismo id de antes); si no, el
 * texto. `idNueva` = la dirección nueva que ya se guardó «para próximos pedidos».
 */
export function fragmentoDeDireccion(
  e: EleccionDireccion, idNueva?: string | null
): { deliveryAddressId: string } | { deliveryAddress: string | null } | Record<string, never> {
  if (!direccionCambio(e)) return {};
  const id = idNueva ?? (e.nueva ? null : e.direccionId);
  return id ? { deliveryAddressId: id } : { deliveryAddress: e.textoEfectivo || null };
}

/** Qué opción de la lista aparece marcada: la copia del pedido, una guardada o ninguna (hay formulario). */
export function opcionDireccionMarcada(e: Pick<EleccionDireccion, "direccionId" | "nueva" | "textoEfectivo">):
  { tipo: "copia" } | { tipo: "guardada"; id: string } | { tipo: "formulario" } | { tipo: "ninguna" } {
  if (e.nueva) return { tipo: "formulario" };
  if (e.direccionId) return { tipo: "guardada", id: e.direccionId };
  return e.textoEfectivo.trim() ? { tipo: "copia" } : { tipo: "ninguna" };
}
