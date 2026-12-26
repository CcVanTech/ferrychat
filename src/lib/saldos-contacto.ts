/**
 * Saldos pendientes de UN contacto (alerta de cobro de Bandeja y Contactos).
 *
 * Lo central: «no se pudo leer» NO es «no hay saldo». El estado distingue
 * cargando, conocido, error sin dato y error con el último dato (desactualizado),
 * y se guarda con el contacto al que pertenece para que una lectura tardía o
 * un contacto anterior jamás se mezclen con el actual. Todo es puro: el hook
 * (`use-saldos-contacto.ts`) solo numera lecturas y llama a estas funciones.
 */

export type SaldoPendienteDto = { id: string; folio: string; currency: string; saldoMinor: number };

export type SaldosEstado = {
  contactId: string;
  /** Hubo al menos una lectura exitosa para ESTE contacto. */
  conocido: boolean;
  /** La última lectura falló: con `conocido` el dato es el último bueno (desactualizado). */
  error: boolean;
  /** Falló pedir la página siguiente (la lista ya mostrada sigue válida). */
  errorMas: boolean;
  saldos: SaldoPendienteDto[];
  hayMas: boolean;
  siguiente: string | null;
};

export type LecturaSaldos =
  | { ok: true; orders: SaldoPendienteDto[]; hasMore: boolean; nextCursor: string | null }
  | { ok: false };

export const saldosIniciales = (contactId: string): SaldosEstado => ({
  contactId, conocido: false, error: false, errorMas: false, saldos: [], hayMas: false, siguiente: null,
});

/** Estado de una conversación de prueba: no se cobra, así que nada que consultar. */
export const saldosSinDeuda = (contactId: string): SaldosEstado => ({ ...saldosIniciales(contactId), conocido: true });

const esSaldo = (x: unknown): x is SaldoPendienteDto => {
  const s = x as Partial<SaldoPendienteDto> | null;
  return !!s && typeof s.id === "string" && typeof s.folio === "string"
    && typeof s.currency === "string" && typeof s.saldoMinor === "number" && Number.isFinite(s.saldoMinor);
};

/** Interpreta la respuesta del servidor; cualquier forma inesperada cuenta como fallo, nunca como vacío. */
export function interpretarSaldos(cuerpo: unknown): LecturaSaldos {
  const c = cuerpo as { orders?: unknown; hasMore?: unknown; nextCursor?: unknown } | null;
  if (!c || !Array.isArray(c.orders) || !c.orders.every(esSaldo)) return { ok: false };
  const hasMore = c.hasMore === true;
  const nextCursor = typeof c.nextCursor === "string" ? c.nextCursor : null;
  // Con más páginas pero sin cursor no habría forma de llegar a ellas: se trata como error.
  if (hasMore && !nextCursor) return { ok: false };
  return { ok: true, orders: c.orders, hasMore, nextCursor };
}

/** Red, HTTP no exitoso y JSON inválido terminan igual: `{ ok: false }`. */
export async function leerSaldosDe(
  contactId: string, cursor: string | null = null, pedir: typeof fetch = fetch,
): Promise<LecturaSaldos> {
  const q = new URLSearchParams({ contactId });
  if (cursor) q.set("cursor", cursor);
  try {
    const r = await pedir(`/api/orders/pending-balances?${q}`);
    if (!r.ok) return { ok: false };
    return interpretarSaldos(await r.json());
  } catch {
    return { ok: false };
  }
}

/** El estado visible para `contactId`: si el guardado es de otro contacto, no se asoma nada suyo. */
export function saldosDe(estado: SaldosEstado | null, contactId: string): SaldosEstado {
  return estado?.contactId === contactId ? estado : saldosIniciales(contactId);
}

/** Aplica la lectura de la primera página (recarga completa). */
export function aplicarLecturaSaldos(prev: SaldosEstado | null, contactId: string, lectura: LecturaSaldos): SaldosEstado {
  const base = saldosDe(prev, contactId);
  if (!lectura.ok) return { ...base, error: true, errorMas: false };
  return {
    contactId, conocido: true, error: false, errorMas: false,
    saldos: lectura.orders, hayMas: lectura.hasMore, siguiente: lectura.nextCursor,
  };
}

/** Agrega la página siguiente sin repetir folios; si falla conserva lo mostrado y marca `errorMas`. */
export function aplicarPaginaSaldos(prev: SaldosEstado | null, contactId: string, lectura: LecturaSaldos): SaldosEstado {
  const base = saldosDe(prev, contactId);
  if (!lectura.ok) return { ...base, errorMas: true };
  const vistos = new Set(base.saldos.map((s) => s.id));
  return {
    ...base, errorMas: false,
    saldos: [...base.saldos, ...lectura.orders.filter((s) => !vistos.has(s.id))],
    hayMas: lectura.hasMore, siguiente: lectura.nextCursor,
  };
}

/** Solo una lectura exitosa y vigente que confirma que no hay deuda autoriza abrir el único pedido directo. */
export const sinDeudaConfirmada = (e: SaldosEstado): boolean => e.conocido && !e.error && e.saldos.length === 0 && !e.hayMas;

/**
 * Turnos de lectura de UN hook: solo la petición más reciente (o una página pedida
 * dentro del mismo turno) puede aplicarse. Cambiar de contacto invalida todo lo
 * en vuelo, así A→B→A no deja pasar una respuesta vieja de A.
 */
export function crearTurnosDeSaldos() {
  let actual = 0;
  return {
    /** Abre un turno nuevo (primera página o cambio de contexto) y devuelve su número. */
    abrir: () => ++actual,
    vigente: (turno: number) => turno === actual,
    actual: () => actual,
  };
}
