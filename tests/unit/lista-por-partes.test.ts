import { describe, expect, it } from "vitest";
import {
  ajusteDeScroll,
  anexar,
  compararChats,
  estadoDe,
  FILTROS_VACIOS,
  marcarFijado,
  parametrosDeLista,
  quitarChat,
  refrescar,
  type ChatDeLista,
  type PaginaLista,
} from "@/lib/lista-por-partes";
import { leerParametrosConversaciones } from "@/lib/paginacion-bandeja";

const hora = (n: number, micro = "000") =>
  `2026-01-01T00:${String(n).padStart(2, "0")}:00.000${micro}Z`;

function chat(id: string, n: number, extra: Partial<ChatDeLista> = {}): ChatDeLista {
  return {
    id,
    orden: hora(n),
    // La hora visible miente a propósito: no debe ordenar nada.
    lastMessageAt: hora(59 - n).replace("000Z", "Z"),
    pinnedAt: null,
    contact: { id: `ct_${id}`, name: id, phone: null },
    ...extra,
  } as ChatDeLista;
}
const pagina = (chats: ChatDeLista[], cursor: string | null = null, extra: Partial<PaginaLista> = {}): PaginaLista => ({
  conversations: chats,
  hayMas: cursor !== null,
  cursorSiguiente: cursor,
  ...extra,
});
const ids = (e: { chats: ChatDeLista[] }) => e.chats.map((c) => c.id);

describe("orden exacto", () => {
  it("fijados primero, luego la clave del servidor (con microsegundos) y el id", () => {
    const lista = [
      chat("cv_a", 5),
      chat("cv_b", 5),
      chat("cv_c", 5, { orden: hora(5, "001") }),
      chat("cv_p", 1, { pinnedAt: hora(1) }),
      chat("cv_d", 9),
    ];
    expect([...lista].sort((a, b) => compararChats(a, b, "all")).map((c) => c.id)).toEqual([
      "cv_p",
      "cv_d",
      "cv_c",
      "cv_b",
      "cv_a",
    ]);
  });

  it("en «Esperando» va de la que más lleva a la que menos", () => {
    const lista = [chat("cv_b", 3), chat("cv_a", 3), chat("cv_c", 1)];
    expect(lista.sort((a, b) => compararChats(a, b, "esperando")).map((c) => c.id)).toEqual([
      "cv_c",
      "cv_a",
      "cv_b",
    ]);
  });
});

const cargado = () =>
  anexar(
    estadoDe(pagina([chat("cv_9", 9), chat("cv_8", 8), chat("cv_7", 7)], "k7")),
    pagina([chat("cv_6", 6), chat("cv_5", 5)], "k5"),
    "k7",
    "all"
  );

describe("páginas", () => {
  it("anexa sin repetir y en orden; una respuesta de otro cursor se descarta", () => {
    const e = cargado();
    expect(ids(e)).toEqual(["cv_9", "cv_8", "cv_7", "cv_6", "cv_5"]);
    expect(e.cursor).toBe("k5");
    expect(anexar(e, pagina([chat("cv_1", 1)]), "k7", "all")).toBe(e);
    const fin = anexar(e, pagina([chat("cv_5", 5), chat("cv_4", 4)]), "k5", "all");
    expect(ids(fin)).toEqual(["cv_9", "cv_8", "cv_7", "cv_6", "cv_5", "cv_4"]);
    expect(fin.hayMas).toBe(false);
  });
});

describe("en vivo", () => {
  it("el que recibe un mensaje sube y lo cargado abajo se conserva con su cursor", () => {
    const r = refrescar(
      cargado(),
      pagina([chat("cv_6", 20), chat("cv_9", 9), chat("cv_8", 8)], "k8"),
      ["cv_6"],
      "all"
    );
    expect(r.hueco).toBe(false);
    expect(ids(r.estado)).toEqual(["cv_6", "cv_9", "cv_8", "cv_7", "cv_5"]);
    expect(r.estado.cursor).toBe("k5");
  });

  it("un chat no cargado aparece arriba", () => {
    const r = refrescar(cargado(), pagina([chat("cv_new", 30), chat("cv_9", 9)], "k9"), ["cv_new"], "all");
    expect(ids(r.estado)).toEqual(["cv_new", "cv_9", "cv_8", "cv_7", "cv_6", "cv_5"]);
  });

  it("si deja de cumplir el filtro sale, también si estaba lejos de la cabeza", () => {
    const r = refrescar(
      cargado(),
      pagina([chat("cv_9", 9), chat("cv_8", 8)], "k8", {
        incluidas: [{ ...chat("cv_6", 6), cumple: false }],
      }),
      ["cv_6"],
      "all"
    );
    expect(ids(r.estado)).toEqual(["cv_9", "cv_8", "cv_7", "cv_5"]);
  });

  it("un tocado dentro de lo cargado se actualiza; uno más abajo espera su página", () => {
    const r = refrescar(
      cargado(),
      pagina([chat("cv_9", 9), chat("cv_8", 8)], "k8", {
        incluidas: [
          { ...chat("cv_6", 6, { unreadCount: 3 }), cumple: true },
          { ...chat("cv_1", 1), cumple: true },
        ],
      }),
      ["cv_6", "cv_1"],
      "all"
    );
    expect(ids(r.estado)).toEqual(["cv_9", "cv_8", "cv_7", "cv_6", "cv_5"]);
    expect(r.estado.chats[3]!.unreadCount).toBe(3);
  });

  it("si la página nueva no toca nada de lo cargado, avisa del hueco", () => {
    expect(refrescar(cargado(), pagina([chat("cv_x", 40)], "kx"), [], "all").hueco).toBe(true);
  });

  it("sin más páginas, la primera es toda la verdad", () => {
    const r = refrescar(cargado(), pagina([chat("cv_9", 9)]), [], "all");
    expect(ids(r.estado)).toEqual(["cv_9"]);
  });
});

describe("fijar, quitar, scroll y parámetros", () => {
  it("fijar sube y desfijar vuelve a su sitio", () => {
    const e = estadoDe(
      pagina([
        chat("cv_b", 9, { lastMessageAt: "2026-01-01T00:09:00.000Z" }),
        chat("cv_a", 8, { lastMessageAt: "2026-01-01T00:08:00.000Z" }),
      ])
    );
    const fijado = marcarFijado(e, "cv_a", "2026-02-01T00:00:00.000Z", "all");
    expect(ids(fijado)).toEqual(["cv_a", "cv_b"]);
    expect(ids(marcarFijado(fijado, "cv_a", null, "all"))).toEqual(["cv_b", "cv_a"]);
    expect(ids(quitarChat(e, "cv_b"))).toEqual(["cv_a"]);
  });

  it("el ajuste de scroll ignora la fila que saltó", () => {
    expect(ajusteDeScroll([-640, 72, 72])).toBe(72);
    expect(ajusteDeScroll([])).toBe(0);
  });

  it("los parámetros que arma el cliente los entiende el servidor", () => {
    const p = parametrosDeLista(
      { vista: "unread", q: " Ana ", stage: "Nuevo", canal: "whatsapp", porVencer: true, anuncios: true },
      { incluir: ["cv_1", "cv_2"] }
    );
    const leido = leerParametrosConversaciones(new URL(`http://x/api/conversations?${p}`));
    expect(leido.ok && leido.parametros).toMatchObject({
      modo: "pagina",
      limit: 30,
      filter: "no_leidas",
      q: "Ana",
      incluir: ["cv_1", "cv_2"],
    });
    expect(parametrosDeLista(FILTROS_VACIOS).toString()).toBe("limit=30");
    const malo = leerParametrosConversaciones(new URL("http://x/api/conversations?contacto=%27"));
    expect(malo.ok).toBe(false);
  });
});
