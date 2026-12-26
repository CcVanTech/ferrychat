/** Duplicar, eliminar y deshacer sobre lo guardado (spec 100, C15, C16, C27). Puro. */
import type { EstadoDemo } from "./almacen";
import type { Audiencia, Campana } from "./tipos";

/** «Nombre (copia)», «(copia 2)»… el primer sufijo libre, sin pasarse del largo admitido. */
export function nombreCopia(nombre: string, existentes: readonly string[], maximo: number): string {
  const usados = new Set(existentes.map((n) => n.toLocaleLowerCase("es")));
  for (let n = 1; ; n++) {
    const sufijo = n === 1 ? " (copia)" : ` (copia ${n})`;
    const candidato = `${(nombre || "Sin nombre").slice(0, maximo - sufijo.length).trimEnd()}${sufijo}`;
    if (!usados.has(candidato.toLocaleLowerCase("es"))) return candidato;
  }
}

/** La copia es independiente y sin simulaciones (tiene id propio): nace como borrador. */
export function duplicarCampana(estado: EstadoDemo, id: string, nuevoId: string): EstadoDemo {
  const original = estado.campanas.find((c) => c.id === id);
  if (!original) return estado;
  const copia: Campana = {
    ...original,
    id: nuevoId,
    nombre: nombreCopia(original.nombre, estado.campanas.map((c) => c.nombre), 80),
    audienciaIds: [...original.audienciaIds],
    agregadosIds: [...original.agregadosIds],
    quitadosIds: [...original.quitadosIds],
  };
  return { ...estado, campanas: [...estado.campanas, copia] };
}

export function duplicarAudiencia(estado: EstadoDemo, id: string, nuevoId: string): EstadoDemo {
  const original = estado.audiencias.find((a) => a.id === id);
  if (!original) return estado;
  const copia: Audiencia = {
    ...original,
    id: nuevoId,
    nombre: nombreCopia(original.nombre, estado.audiencias.map((a) => a.nombre), 60),
    contactoIds: [...original.contactoIds],
  };
  return { ...estado, audiencias: [...estado.audiencias, copia] };
}

/** El historial no se toca: sus simulaciones siguen contando para el máximo mensual. */
export function eliminarCampana(estado: EstadoDemo, id: string): EstadoDemo {
  return { ...estado, campanas: estado.campanas.filter((c) => c.id !== id) };
}

/**
 * Quita la audiencia y su marca en las campañas: salen quienes solo estaban por
 * ella y se quedan los agregados a mano. No borra contactos.
 */
export function eliminarAudiencia(estado: EstadoDemo, id: string): EstadoDemo {
  return {
    ...estado,
    audiencias: estado.audiencias.filter((a) => a.id !== id),
    campanas: estado.campanas.map((c) =>
      c.audienciaIds.includes(id) ? { ...c, audienciaIds: c.audienciaIds.filter((a) => a !== id) } : c,
    ),
  };
}

export function campanasQueUsan(campanas: readonly Campana[], audienciaId: string, exceptoId?: string): Campana[] {
  return campanas.filter((c) => c.id !== exceptoId && c.audienciaIds.includes(audienciaId));
}

/** Devuelve a `actual` lo que la acción quitó (en su sitio) o cambió; lo demás queda como está. */
function revertirLista<T extends { id: string }>(antes: readonly T[], despues: readonly T[], actual: readonly T[]): T[] {
  let lista = [...actual];
  antes.forEach((previo, posicion) => {
    const nuevo = despues.find((x) => x.id === previo.id);
    if (nuevo === previo) return;
    if (!nuevo) {
      if (!lista.some((x) => x.id === previo.id)) lista.splice(posicion, 0, previo);
      return;
    }
    lista = lista.map((x) => (x.id === previo.id ? previo : x));
  });
  return lista;
}

/** Un nivel de Deshacer: la función devuelve el estado exacto anterior a la acción. */
export function deshacerDe(antes: EstadoDemo, despues: EstadoDemo): (actual: EstadoDemo) => EstadoDemo {
  return (actual) => ({
    ...actual,
    campanas: revertirLista(antes.campanas, despues.campanas, actual.campanas),
    audiencias: revertirLista(antes.audiencias, despues.audiencias, actual.audiencias),
  });
}
