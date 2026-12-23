/** Selección manual sobre las audiencias, sin duplicados (C01). Puro. */
import type { Audiencia, Campana } from "./tipos";

const sin = (lista: readonly string[], ids: ReadonlySet<string>) => lista.filter((id) => !ids.has(id));

const miembrosElegidos = (campana: Campana, audiencias: readonly Audiencia[]) =>
  new Set(audiencias.filter((a) => campana.audienciaIds.includes(a.id)).flatMap((a) => a.contactoIds));

export function seleccionarContactos(campana: Campana, ids: readonly string[], audiencias: readonly Audiencia[]): Campana {
  const pedidos = new Set(ids);
  const yaPorAudiencia = miembrosElegidos(campana, audiencias);
  const aMano = ids.filter((id) => !yaPorAudiencia.has(id));
  return {
    ...campana,
    quitadosIds: sin(campana.quitadosIds, pedidos),
    agregadosIds: [...new Set([...campana.agregadosIds, ...aMano])],
  };
}

export function quitarContactos(campana: Campana, ids: readonly string[], audiencias: readonly Audiencia[]): Campana {
  const pedidos = new Set(ids);
  const porAudiencia = miembrosElegidos(campana, audiencias);
  return {
    ...campana,
    agregadosIds: sin(campana.agregadosIds, pedidos),
    quitadosIds: [...new Set([...campana.quitadosIds, ...ids.filter((id) => porAudiencia.has(id))])],
  };
}

/** Al volver a marcar una audiencia, sus miembros vuelven aunque se hubieran quitado a mano. */
export function alternarAudiencia(campana: Campana, audiencia: Audiencia): Campana {
  if (campana.audienciaIds.includes(audiencia.id)) {
    return { ...campana, audienciaIds: campana.audienciaIds.filter((id) => id !== audiencia.id) };
  }
  return {
    ...campana,
    audienciaIds: [...campana.audienciaIds, audiencia.id],
    quitadosIds: sin(campana.quitadosIds, new Set(audiencia.contactoIds)),
  };
}

export type Origen =
  | { tipo: "audiencias"; nombres: string[] }
  | { tipo: "a_mano" }
  /** `nombres`: sus audiencias (la campaña no lo incluye). */
  | { tipo: "fuera"; nombres: string[] };

/** Por qué un contacto está (o no) en la campaña. */
export function origenDe(campana: Campana, contactoId: string, audiencias: readonly Audiencia[]): Origen {
  const propias = audiencias.filter((a) => a.contactoIds.includes(contactoId));
  const elegidas = propias.filter((a) => campana.audienciaIds.includes(a.id));
  if (!campana.quitadosIds.includes(contactoId)) {
    if (campana.agregadosIds.includes(contactoId)) return { tipo: "a_mano" };
    if (elegidas.length) return { tipo: "audiencias", nombres: elegidas.map((a) => a.nombre) };
  }
  return { tipo: "fuera", nombres: propias.map((a) => a.nombre) };
}

const unir = (nombres: readonly string[]) =>
  nombres.length < 2 ? (nombres[0] ?? "") : `${nombres.slice(0, -1).join(", ")} y ${nombres.at(-1)}`;

export function textoOrigen(origen: Origen): string {
  if (origen.tipo === "a_mano") return "La agregaste tú";
  if (origen.tipo === "audiencias") return `Por ${unir(origen.nombres)}`;
  return origen.nombres.length ? origen.nombres.join(", ") : "Sin audiencia";
}

/** Mete o saca a UN contacto de UNA audiencia; las demás se devuelven tal cual. */
export function alternarMiembro(audiencias: readonly Audiencia[], audienciaId: string, contactoId: string): Audiencia[] {
  return audiencias.map((a) => {
    if (a.id !== audienciaId) return a;
    const esta = a.contactoIds.includes(contactoId);
    return { ...a, contactoIds: esta ? a.contactoIds.filter((id) => id !== contactoId) : [...a.contactoIds, contactoId] };
  });
}
