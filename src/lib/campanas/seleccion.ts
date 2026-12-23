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

export type Inclusion =
  | { tipo: "segmento"; nombres: string[] }
  | { tipo: "a_mano" }
  | { tipo: "quitado" }
  | { tipo: "fuera" };

/** Por qué un contacto está (o no) en la campaña. Pertenecer a un segmento no es lo mismo que añadirlo a mano. */
export function inclusionDe(campana: Campana, contactoId: string, audiencias: readonly Audiencia[]): Inclusion {
  if (campana.quitadosIds.includes(contactoId)) return { tipo: "quitado" };
  const nombres = audiencias.filter((a) => campana.audienciaIds.includes(a.id) && a.contactoIds.includes(contactoId)).map((a) => a.nombre);
  if (nombres.length) return { tipo: "segmento", nombres };
  return { tipo: campana.agregadosIds.includes(contactoId) ? "a_mano" : "fuera" };
}

/** Deja al contacto exactamente en esos segmentos; las audiencias que no cambian se devuelven tal cual. */
export function asignarSegmentos(audiencias: readonly Audiencia[], contactoId: string, segmentoIds: readonly string[]): Audiencia[] {
  return audiencias.map((a) => {
    const debe = segmentoIds.includes(a.id);
    if (debe === a.contactoIds.includes(contactoId)) return a;
    return { ...a, contactoIds: debe ? [...a.contactoIds, contactoId] : a.contactoIds.filter((id) => id !== contactoId) };
  });
}
