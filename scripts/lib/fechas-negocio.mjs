/**
 * O4 (issue #14, rama test/14-fechas-envios) — Fechas civiles del negocio para
 * los arneses E2E.
 *
 * Réplica pura de la regla que ya usan la app (`src/lib/fechas.ts` y
 * `src/server/analytics/period.ts`): la zona IANA efectiva sale SOLO de la
 * organización (`calendar_settings.timezone` de su fila en BD); si falta o no
 * es válida, cae a `America/Mexico_City`. No se infiere del país, del entorno
 * ni del reloj/zona local del proceso que corre el arnés.
 *
 * El día civil se obtiene con `Intl.DateTimeFormat(...).formatToParts()` en
 * esa zona y se desplaza con aritmética de calendario (componentes UTC), nunca
 * con los getters locales de `Date` ni sumando 24 horas a un instante.
 */

export const ZONA_POR_DEFECTO = "America/Mexico_City";

const DIAS_POR_MES = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const FORMA_CIVIL = /^(\d{4})-(\d{2})-(\d{2})$/;
const FORMATOS = new Map();

function formatoDe(zona) {
  let formato = FORMATOS.get(zona);
  if (!formato) {
    formato = new Intl.DateTimeFormat("en-CA", {
      timeZone: zona,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    FORMATOS.set(zona, formato);
  }
  return formato;
}

/** ¿El runtime conoce esta zona IANA? */
export function esZonaValida(zona) {
  if (typeof zona !== "string" || zona.length === 0 || zona.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zona }).format(0);
    return true;
  } catch {
    return false;
  }
}

/** Zona efectiva de la organización (misma regla que `businessTimezone`). */
export function zonaEfectiva(zona) {
  return esZonaValida(zona) ? zona : ZONA_POR_DEFECTO;
}

function esBisiesto(anio) {
  return (anio % 4 === 0 && anio % 100 !== 0) || anio % 400 === 0;
}

/** Componentes de una fecha civil `AAAA-MM-DD` real, sin `Date` local ni zona. */
export function partesCiviles(fecha) {
  const m = FORMA_CIVIL.exec(typeof fecha === "string" ? fecha : "");
  if (!m) return null;
  const anio = Number(m[1]);
  const mes = Number(m[2]);
  const dia = Number(m[3]);
  if (mes < 1 || mes > 12) return null;
  const max = mes === 2 ? (esBisiesto(anio) ? 29 : 28) : DIAS_POR_MES[mes - 1];
  if (dia < 1 || dia > max) return null;
  return { anio, mes, dia };
}

function componer(anio, mes, dia) {
  return `${String(anio).padStart(4, "0")}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
}

/** Día civil `AAAA-MM-DD` de un instante en la zona del negocio (`formatToParts`). */
export function fechaCivilEnZona(instante, zona = ZONA_POR_DEFECTO) {
  const fecha = instante instanceof Date ? instante : new Date(instante);
  if (Number.isNaN(fecha.getTime())) return null;
  const mapa = {};
  for (const parte of formatoDe(zonaEfectiva(zona)).formatToParts(fecha)) {
    mapa[parte.type] = parte.value;
  }
  const anio = Number(mapa.year);
  const mes = Number(mapa.month);
  const dia = Number(mapa.day);
  if (![anio, mes, dia].every(Number.isFinite)) return null;
  if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return null;
  return componer(anio, mes, dia);
}

/** Suma días de calendario a una fecha civil (sin zona ni suma de 24 h). */
export function sumarDiasCiviles(fecha, dias) {
  const p = partesCiviles(fecha);
  if (!p || !Number.isInteger(dias)) return null;
  const d = new Date(Date.UTC(p.anio, p.mes - 1, p.dia + dias));
  return componer(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

/**
 * Fecha civil del negocio desplazada `dias` días de calendario desde el día
 * que corresponde a `ahora` en `zona`.
 */
export function fechaCivilDelNegocio(ahora, zona, dias = 0) {
  const hoy = fechaCivilEnZona(ahora, zona);
  if (!hoy) return null;
  return dias === 0 ? hoy : sumarDiasCiviles(hoy, dias);
}

/**
 * Lee la zona IANA efectiva de la organización del contacto, solo con un
 * `SELECT` (no escribe ni cambia la configuración real). Sin fila de agenda o
 * con una zona inválida, el resultado es `America/Mexico_City`, igual que en
 * la app.
 */
export async function zonaNegocioDeContacto(sql, contactId) {
  const filas = await sql`
    select cs.timezone as timezone
    from contact c
    left join calendar_settings cs on cs.organization_id = c.organization_id
    where c.id = ${contactId}
    limit 1`;
  return zonaEfectiva(filas?.[0]?.timezone);
}
