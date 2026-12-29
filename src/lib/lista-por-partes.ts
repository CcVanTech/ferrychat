import type { ConversationDto } from "@/lib/types";

/**
 * 113 — La lista de chats por partes, sin React ni red.
 *
 * El orden es el del SERVIDOR: cada chat trae en `orden` la clave exacta con la
 * que la base lo ordenó (la del cursor). Aquí solo se intercala por esa clave,
 * nunca por otra hora.
 */

export type ChatDeLista = ConversationDto & { orden: string };
export type ChatIncluido = ChatDeLista & { cumple: boolean };

export type PaginaLista = {
  conversations: ChatDeLista[];
  hayMas: boolean;
  cursorSiguiente: string | null;
  incluidas?: ChatIncluido[];
  etapas?: string[];
};

export type EstadoLista = {
  chats: ChatDeLista[];
  hayMas: boolean;
  cursor: string | null;
};

export type Vista = "all" | "unread" | "esperando";

export type FiltrosLista = {
  vista: Vista;
  q: string;
  stage: string;
  canal: string;
  porVencer: boolean;
  anuncios: boolean;
};

export const CHATS_POR_PAGINA = 30;

export const FILTROS_VACIOS: FiltrosLista = {
  vista: "all",
  q: "",
  stage: "all",
  canal: "all",
  porVencer: false,
  anuncios: false,
};

export function parametrosDeLista(
  f: FiltrosLista,
  extra: { cursor?: string | null; incluir?: readonly string[]; limit?: number } = {}
): URLSearchParams {
  const p = new URLSearchParams({ limit: String(extra.limit ?? CHATS_POR_PAGINA) });
  if (f.vista === "unread") p.set("filter", "no_leidas");
  if (f.vista === "esperando") p.set("filter", "esperando");
  if (f.q.trim()) p.set("q", f.q.trim());
  if (f.stage !== "all") p.set("stage", f.stage);
  if (f.canal !== "all") p.set("channel", f.canal);
  if (f.porVencer) p.set("porVencer", "1");
  if (f.anuncios) p.set("deAnuncios", "1");
  if (extra.cursor) p.set("cursor", extra.cursor);
  if (extra.incluir?.length) p.set("incluir", extra.incluir.slice(0, 100).join(","));
  return p;
}

const porTexto = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** El mismo orden que la base: fijados primero; luego clave e id. */
export function compararChats(a: ChatDeLista, b: ChatDeLista, vista: Vista): number {
  const fa = Boolean(a.pinnedAt);
  const fb = Boolean(b.pinnedAt);
  if (fa !== fb) return fa ? -1 : 1;
  const dir = !fa && vista === "esperando" ? 1 : -1;
  return dir * (porTexto(a.orden, b.orden) || porTexto(a.id, b.id));
}

/** Sin repetidos (gana el último) y en orden. */
function ordenar(chats: Iterable<ChatDeLista>, vista: Vista): ChatDeLista[] {
  const porId = new Map<string, ChatDeLista>();
  for (const c of chats) porId.set(c.id, c);
  return [...porId.values()].sort((a, b) => compararChats(a, b, vista));
}

export function estadoDe(pagina: PaginaLista): EstadoLista {
  return { chats: pagina.conversations, hayMas: pagina.hayMas, cursor: pagina.cursorSiguiente };
}

/**
 * La página siguiente. Si el cursor pedido ya no es el vigente, se descarta.
 * Un chat que ya estaba se queda como está (lo cargado es más reciente).
 */
export function anexar(
  estado: EstadoLista,
  pagina: PaginaLista,
  cursorPedido: string,
  vista: Vista
): EstadoLista {
  if (estado.cursor !== cursorPedido) return estado;
  return {
    chats: ordenar([...pagina.conversations, ...estado.chats], vista),
    hayMas: pagina.hayMas,
    cursor: pagina.cursorSiguiente,
  };
}

/**
 * Funde la primera página recién pedida (más los `tocados`) con lo cargado.
 * `hueco`: la página nueva no toca nada de lo cargado, así que entre medias
 * puede faltar gente y hay que releer la ventana entera.
 */
export function refrescar(
  estado: EstadoLista,
  pagina: PaginaLista,
  tocados: readonly string[],
  vista: Vista
): { estado: EstadoLista; hueco: boolean } {
  const borde = pagina.conversations.at(-1);
  if (!pagina.hayMas || !borde) return { estado: estadoDe(pagina), hueco: false };

  const frescos = new Set(pagina.conversations.map((c) => c.id));
  const hueco =
    estado.chats.length > 0 && !estado.chats.some((c) => frescos.has(c.id));
  const ultimo = estado.chats.at(-1);
  const revisados = new Set(tocados);
  const debajo = (c: ChatDeLista) => compararChats(c, borde, vista) > 0;
  const cola = estado.chats.filter(
    (c) => !frescos.has(c.id) && !revisados.has(c.id) && debajo(c)
  );
  // Un tocado que cae dentro de lo ya cargado entra en su sitio; más abajo
  // llegará al pedir más.
  const vueltos = (pagina.incluidas ?? []).filter(
    (c) =>
      c.cumple &&
      !frescos.has(c.id) &&
      debajo(c) &&
      ultimo !== undefined &&
      (!estado.hayMas || compararChats(c, ultimo, vista) <= 0)
  );
  const siguePropia = cola.length > 0 || vueltos.length > 0;
  return {
    hueco,
    estado: {
      chats: ordenar([...cola, ...vueltos, ...pagina.conversations], vista),
      hayMas: siguePropia ? estado.hayMas : true,
      cursor: siguePropia ? estado.cursor : pagina.cursorSiguiente,
    },
  };
}

export function quitarChat(estado: EstadoLista, id: string): EstadoLista {
  return { ...estado, chats: estado.chats.filter((c) => c.id !== id) };
}

/** Fijar o desfijar al momento, con la clave que le tocará en el servidor. */
export function marcarFijado(
  estado: EstadoLista,
  id: string,
  pinnedAt: string | null,
  vista: Vista
): EstadoLista {
  const chats = estado.chats.map((c) => {
    if (c.id !== id) return c;
    const hora = pinnedAt ?? (vista === "esperando" ? c.espera?.desde : c.lastMessageAt);
    const orden = hora ? hora.replace(/(\.\d{3})Z$/, "$1000Z") : c.orden;
    return { ...c, pinnedAt, orden };
  });
  return { ...estado, chats: ordenar(chats, vista) };
}

/**
 * Cuánto corregir el scroll para que lo que se lee no se mueva: el menor
 * desplazamiento entre las filas que estaban a la vista (la que saltó arriba
 * no cuenta).
 */
export function ajusteDeScroll(deltas: readonly number[]): number {
  return deltas.reduce<number | null>(
    (mejor, d) => (mejor === null || Math.abs(d) < Math.abs(mejor) ? d : mejor),
    null
  ) ?? 0;
}
