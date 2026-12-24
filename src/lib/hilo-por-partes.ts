/**
 * 113 — El hilo de mensajes por partes (fase B).
 *
 * Módulo puro, sin React ni base de datos: une páginas del servidor
 * (`limit`, `antes`, `despues`, `alrededor`, `since`), deduplica por id,
 * conserva estados monotónicos y mantiene tramos separados cuando no hay
 * garantía de continuidad. El ancla de scroll también se calcula aquí.
 */
import type { MessageDto } from "./types";

/** Lo que responde `GET /api/conversations/[id]/messages` en modo página. */
export type PaginaHilo = {
  messages: MessageDto[];
  hayAnteriores?: boolean;
  cursorAnterior?: string | null;
  hayPosteriores?: boolean;
  cursorSiguiente?: string | null;
};

export type TramoHilo = {
  /** Id local para keys y para distinguir ventanas. */
  id: string;
  mensajes: MessageDto[];
  hayAnteriores: boolean;
  cursorAnterior: string | null;
  hayPosteriores: boolean;
  cursorSiguiente: string | null;
};

export type EstadoHilo = {
  tramos: TramoHilo[];
  /** Mensajes nuevos que llegaron mientras se miraba una ventana antigua. */
  nuevos: number;
};

export const ESTADO_HILO_VACIO: EstadoHilo = { tramos: [], nuevos: 0 };

const ORDEN_ESTADO: Record<MessageDto["status"], number> = {
  pending: 0,
  sent: 1,
  delivered: 2,
  read: 3,
  failed: 4,
};

/** Pura: un estado de envío nunca retrocede (salvo que falle). */
export function fusionarEstado(
  actual: MessageDto["status"],
  nuevo: MessageDto["status"]
): MessageDto["status"] {
  if (actual === nuevo) return actual;
  if (nuevo === "failed") return "failed";
  if (actual === "failed") return "failed";
  if (actual === "pending") return nuevo;
  if (nuevo === "pending") return actual;
  return ORDEN_ESTADO[nuevo] >= ORDEN_ESTADO[actual] ? nuevo : actual;
}

/** Pura: el mensaje más reciente gana, sin perder estados ya alcanzados. */
export function fusionarMensaje(actual: MessageDto, nuevo: MessageDto): MessageDto {
  const status = fusionarEstado(actual.status, nuevo.status);
  const base: MessageDto = {
    ...actual,
    ...nuevo,
    // Un campo que el servidor no trajo no borra lo que ya sabíamos.
    text: nuevo.text ?? actual.text,
    media: nuevo.media ?? actual.media,
    replyTo: nuevo.replyTo ?? actual.replyTo,
    reactions: nuevo.reactions ?? actual.reactions,
    editedAt: nuevo.editedAt ?? actual.editedAt,
    originalText: nuevo.originalText ?? actual.originalText,
    status,
  };
  if (status === "failed") {
    base.error = nuevo.error ?? actual.error ?? null;
  } else {
    base.error = null;
  }
  return base;
}

function compararMensajes(a: MessageDto, b: MessageDto): number {
  const ta = Date.parse(a.createdAt);
  const tb = Date.parse(b.createdAt);
  if (ta !== tb) return ta - tb;
  if (a.id === b.id) return 0;
  return a.id < b.id ? -1 : 1;
}

function dedupLista(lista: MessageDto[]): MessageDto[] {
  const salida: MessageDto[] = [];
  const pos = new Map<string, number>();
  for (const m of lista) {
    const i = pos.get(m.id);
    if (i === undefined) {
      pos.set(m.id, salida.length);
      salida.push(m);
    } else {
      salida[i] = fusionarMensaje(salida[i]!, m);
    }
  }
  return salida;
}

function camposPagina(pagina: PaginaHilo) {
  const hayAnteriores = Boolean(pagina.hayAnteriores);
  const hayPosteriores = Boolean(pagina.hayPosteriores);
  return {
    hayAnteriores,
    cursorAnterior: hayAnteriores ? (pagina.cursorAnterior ?? null) : null,
    hayPosteriores,
    cursorSiguiente: hayPosteriores ? (pagina.cursorSiguiente ?? null) : null,
  };
}

export function tramoDePagina(pagina: PaginaHilo): TramoHilo {
  const mensajes = dedupLista(pagina.messages);
  const campos = camposPagina(pagina);
  return {
    id: mensajes[0]?.id ?? campos.cursorAnterior ?? "tramo",
    mensajes,
    ...campos,
  };
}

export function hiloInicial(pagina: PaginaHilo): EstadoHilo {
  return { tramos: [tramoDePagina(pagina)], nuevos: 0 };
}

/** Solo la última página: `alrededor`, «Ir a lo último» y reinicios. */
export function reemplazarPorAlrededor(
  estado: EstadoHilo,
  pagina: PaginaHilo
): EstadoHilo {
  void estado; // la ventana alrededor sustituye todo lo cargado
  return hiloInicial(pagina);
}

export function esAlPresente(estado: EstadoHilo): boolean {
  const ultimo = estado.tramos.at(-1);
  return Boolean(ultimo) && !ultimo!.hayPosteriores;
}

export function mensajesDelHilo(estado: EstadoHilo): MessageDto[] {
  if (estado.tramos.length <= 1) return estado.tramos[0]?.mensajes ?? [];
  return estado.tramos.flatMap((t) => t.mensajes);
}

/**
 * Pura: antepone la página anterior al primer tramo. Solo la aplica si el
 * cursor pedido sigue siendo el del primer tramo y aún hay anteriores; si no,
 * la respuesta es vieja y se descarta sin mezclar tramos.
 */
export function cargarAntes(
  estado: EstadoHilo,
  pagina: PaginaHilo,
  cursorUsado: string
): EstadoHilo {
  const primero = estado.tramos[0];
  if (!primero || !primero.hayAnteriores || primero.cursorAnterior !== cursorUsado) {
    return estado;
  }
  const campos = camposPagina(pagina);
  const página = dedupLista(pagina.messages);
  const existentes = new Map(primero.mensajes.map((m) => [m.id, m]));
  const fusionados = página.map((m) => {
    const viejo = existentes.get(m.id);
    return viejo ? fusionarMensaje(m, viejo) : m;
  });
  const idsPagina = new Set(fusionados.map((m) => m.id));
  const resto = primero.mensajes.filter((m) => !idsPagina.has(m.id));
  const mensajes = [...fusionados, ...resto];
  const nuevo: TramoHilo = {
    ...primero,
    id: mensajes[0]?.id ?? primero.id,
    mensajes,
    hayAnteriores: campos.hayAnteriores,
    cursorAnterior: campos.cursorAnterior,
    // El lado nuevo lo sigue marcando el tramo que ya existía.
  };
  return { ...estado, tramos: [nuevo, ...estado.tramos.slice(1)] };
}

/**
 * Pura: agrega la página siguiente al último tramo. Exige el cursor pedido
 * para no pegar páginas con un hueco en medio.
 */
export function cargarDespues(
  estado: EstadoHilo,
  pagina: PaginaHilo,
  cursorUsado: string
): EstadoHilo {
  const ultimo = estado.tramos.at(-1);
  if (!ultimo || !ultimo.hayPosteriores || ultimo.cursorSiguiente !== cursorUsado) {
    return estado;
  }
  const campos = camposPagina(pagina);
  const adicionales = dedupLista(pagina.messages);
  const porId = new Map(ultimo.mensajes.map((m, i) => [m.id, i]));
  const mensajes = [...ultimo.mensajes];
  for (const m of adicionales) {
    const i = porId.get(m.id);
    if (i !== undefined) mensajes[i] = fusionarMensaje(mensajes[i]!, m);
    else {
      porId.set(m.id, mensajes.length);
      mensajes.push(m);
    }
  }
  const nuevo: TramoHilo = {
    ...ultimo,
    id: mensajes[0]?.id ?? ultimo.id,
    mensajes,
    hayPosteriores: campos.hayPosteriores,
    cursorSiguiente: campos.cursorSiguiente,
  };
  const alcanzaPresente = !campos.hayPosteriores;
  return {
    tramos: [...estado.tramos.slice(0, -1), nuevo],
    nuevos: alcanzaPresente ? 0 : estado.nuevos,
  };
}

/**
 * Pura: fusiona mensajes que llegan en vivo. Si la ventana llega al presente,
 * los nuevos se agregan sin perder los anteriores ni duplicar; si se está en
 * una ventana antigua, no se mezclan con un hueco: solo se avisa.
 */
export function fusionarEnVivo(
  estado: EstadoHilo,
  entrantes: readonly MessageDto[]
): EstadoHilo {
  if (estado.tramos.length === 0 || entrantes.length === 0) return estado;
  const tramos = estado.tramos.map((t) => ({ ...t, mensajes: [...t.mensajes] }));
  let nuevos = estado.nuevos;

  for (const entrante of entrantes) {
    let actualizado = false;
    for (const tramo of tramos) {
      const i = tramo.mensajes.findIndex((m) => m.id === entrante.id);
      if (i >= 0) {
        tramo.mensajes[i] = fusionarMensaje(tramo.mensajes[i]!, entrante);
        actualizado = true;
        break;
      }
    }
    if (actualizado) continue;

    const ultimo = tramos.at(-1)!;
    if (!ultimo.hayPosteriores) {
      // La ventana llega al presente: el mensaje pertenece a este tramo.
      if (ultimo.mensajes.length === 0) {
        ultimo.mensajes.push(entrante);
      } else {
        const primero = ultimo.mensajes[0]!;
        const ultimoMsg = ultimo.mensajes.at(-1)!;
        if (compararMensajes(entrante, ultimoMsg) > 0) {
          ultimo.mensajes.push(entrante);
        } else if (compararMensajes(entrante, primero) >= 0) {
          const i = ultimo.mensajes.findIndex((m) => compararMensajes(m, entrante) > 0);
          if (i === -1) ultimo.mensajes.push(entrante);
          else ultimo.mensajes.splice(i, 0, entrante);
        } else if (!ultimo.hayAnteriores) {
          ultimo.mensajes.unshift(entrante);
        } else {
          // Anterior a la ventana cargada y aún hay historia arriba: no se
          // puede insertar sin abrir un hueco. Se ignora hasta recargar.
        }
      }
      ultimo.id = ultimo.mensajes[0]?.id ?? ultimo.id;
    } else if (ultimo.mensajes.length === 0) {
      nuevos++;
    } else {
      const primero = ultimo.mensajes[0]!;
      const ultimoMsg = ultimo.mensajes.at(-1)!;
      if (compararMensajes(entrante, ultimoMsg) > 0) {
        // Ventana antigua: hay un hueco hacia el presente. Avisa, no mezcla.
        nuevos++;
      } else if (compararMensajes(entrante, primero) >= 0) {
        const i = ultimo.mensajes.findIndex((m) => compararMensajes(m, entrante) > 0);
        if (i === -1) ultimo.mensajes.push(entrante);
        else ultimo.mensajes.splice(i, 0, entrante);
      }
    }
  }
  return { tramos, nuevos };
}

/**
 * Pura: aplica una página de los últimos mensajes (tras enviar, reenviar o
 * reconectar) conservando lo ya cargado y deduplicando. Si la página no da
 * garantía de continuidad (no solapa y aún hay historia antes), reinicia a esa
 * última página en vez de abrir un hueco. Desde una ventana antigua salta al
 * presente.
 */
export function sincronizarConUltimaPagina(
  estado: EstadoHilo,
  pagina: PaginaHilo
): EstadoHilo {
  const tramo = tramoDePagina(pagina);
  if (estado.tramos.length === 0 || !esAlPresente(estado)) {
    return { tramos: [tramo], nuevos: 0 };
  }
  const ultimo = estado.tramos.at(-1)!;
  const idsPagina = new Set(tramo.mensajes.map((m) => m.id));
  const haySolape = ultimo.mensajes.some((m) => idsPagina.has(m.id));

  if (ultimo.mensajes.length > 0 && !haySolape && tramo.hayAnteriores) {
    // No se puede garantizar que no falte nada en medio: última página.
    return { tramos: [tramo], nuevos: 0 };
  }

  const primerIndice = ultimo.mensajes.findIndex((m) => idsPagina.has(m.id));
  const anteriores = primerIndice > 0 ? ultimo.mensajes.slice(0, primerIndice) : [];
  const porId = new Map(ultimo.mensajes.map((m) => [m.id, m]));
  const paginaMapeada = tramo.mensajes.map((m) => {
    const viejo = porId.get(m.id);
    return viejo ? fusionarMensaje(viejo, m) : m;
  });
  const mensajes = [...anteriores, ...paginaMapeada];
  const conservaAnteriores = anteriores.length > 0;
  const nuevo: TramoHilo = {
    ...ultimo,
    id: mensajes[0]?.id ?? ultimo.id,
    mensajes,
    hayPosteriores: false,
    cursorSiguiente: null,
    ...(conservaAnteriores
      ? {}
      : { hayAnteriores: tramo.hayAnteriores, cursorAnterior: tramo.cursorAnterior }),
  };
  return {
    tramos: [...estado.tramos.slice(0, -1), nuevo],
    nuevos: 0,
  };
}

/** Pura: aplica un cambio a todos los mensajes con ese id (reacciones, edición…). */
export function actualizarMensaje(
  estado: EstadoHilo,
  messageId: string,
  cambio: (m: MessageDto) => MessageDto
): EstadoHilo {
  let tocado = false;
  const tramos = estado.tramos.map((t) => {
    if (!t.mensajes.some((m) => m.id === messageId)) return t;
    tocado = true;
    return {
      ...t,
      mensajes: t.mensajes.map((m) => (m.id === messageId ? cambio(m) : m)),
    };
  });
  return tocado ? { ...estado, tramos } : estado;
}

/** Pura: reemplaza un mensaje concreto conservando dedup (actualización SSE). */
export function fusionarMensajeEnHilo(
  estado: EstadoHilo,
  messageId: string,
  parche: Partial<MessageDto>
): EstadoHilo {
  return actualizarMensaje(estado, messageId, (m) => ({ ...m, ...parche }));
}

/**
 * Pura: cuánto mover el scroll para que un elemento anclado siga en el mismo
 * sitio de la ventana tras insertar contenido arriba (o cargar imágenes).
 */
export function scrollTrasAncla(a: {
  scrollTop: number;
  topEsperado: number;
  topActual: number;
}): number {
  return Math.max(0, a.scrollTop + (a.topActual - a.topEsperado));
}

/** Pura: variante por alturas, cuando no hay un elemento de referencia. */
export function scrollTrasPrepend(a: {
  scrollTop: number;
  scrollHeightAntes: number;
  scrollHeightDespues: number;
}): number {
  return Math.max(
    0,
    a.scrollTop + (a.scrollHeightDespues - a.scrollHeightAntes)
  );
}
