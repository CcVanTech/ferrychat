import { describe, expect, it } from "vitest";
import type { MessageDto } from "@/lib/types";
import {
  actualizarMensaje,
  cargarAntes,
  cargarDespues,
  desdeCatchUp,
  esAlPresente,
  ESTADO_HILO_VACIO,
  fusionarEnVivo,
  fusionarEstado,
  fusionarMensaje,
  hiloInicial,
  mensajesDelHilo,
  reemplazarPorAlrededor,
  scrollTrasAncla,
  scrollTrasPrepend,
  sincronizarConUltimaPagina,
  type PaginaHilo,
} from "@/lib/hilo-por-partes";

/**
 * 113 (fase B) — Lógica pura del hilo por partes: unir páginas, dedup por id,
 * estados monotónicos, tramos sin huecos y ancla de scroll.
 */

function msg(
  id: string,
  minuto: number,
  extra: Partial<MessageDto> = {}
): MessageDto {
  const createdAt = `2026-10-23T10:${String(minuto).padStart(2, "0")}:00.000Z`;
  return {
    id,
    serverCreatedAt: createdAt,
    conversationId: "cv_1",
    direction: "in",
    type: "text",
    text: `texto ${id}`,
    status: "delivered",
    error: null,
    aiGenerated: false,
    origin: "operator",
    media: null,
    quotable: true,
    replyTo: null,
    createdAt,
    ...extra,
  };
}

function pagina(
  messages: MessageDto[],
  flags: Partial<PaginaHilo> = {}
): PaginaHilo {
  return {
    messages,
    hayAnteriores: false,
    cursorAnterior: null,
    hayPosteriores: false,
    cursorSiguiente: null,
    ...flags,
  };
}

describe("estados monotónicos", () => {
  it("un envío no retrocede y failed no se deshace", () => {
    expect(fusionarEstado("pending", "sent")).toBe("sent");
    expect(fusionarEstado("sent", "delivered")).toBe("delivered");
    expect(fusionarEstado("delivered", "read")).toBe("read");
    expect(fusionarEstado("read", "delivered")).toBe("read");
    expect(fusionarEstado("read", "sent")).toBe("read");
    expect(fusionarEstado("pending", "failed")).toBe("failed");
    expect(fusionarEstado("failed", "delivered")).toBe("failed");
    expect(fusionarEstado("delivered", "pending")).toBe("delivered");
  });

  it("deduplicar un mensaje conserva lo más nuevo y lo ya editado", () => {
    const viejo = msg("m1", 1, {
      status: "read",
      text: "editado",
      editedAt: "2026-10-23T10:02:00.000Z",
    });
    const nuevo = msg("m1", 1, { status: "delivered", text: "viejo", editedAt: null });
    const r = fusionarMensaje(viejo, nuevo);
    expect(r.status).toBe("read");
    expect(r.text).toBe("viejo"); // el contenido sí se refresca
    expect(r.editedAt).toBe("2026-10-23T10:02:00.000Z");
  });

  it("si falla, guarda el motivo y no lo borra un estado posterior", () => {
    const fallido = msg("m1", 1, { status: "failed", error: "Meta rechazó" });
    const r = fusionarMensaje(fallido, msg("m1", 1, { status: "sent", error: null }));
    expect(r.status).toBe("failed");
    expect(r.error).toBe("Meta rechazó");
  });
});

describe("unir páginas por cursor", () => {
  it("inicial con 50 últimos; antes antepone sin duplicar ni descolocar", () => {
    const ultima = pagina([msg("m3", 3), msg("m4", 4)], {
      hayAnteriores: true,
      cursorAnterior: "cur_3",
    });
    let estado = hiloInicial(ultima);
    expect(mensajesDelHilo(estado).map((m) => m.id)).toEqual(["m3", "m4"]);
    expect(esAlPresente(estado)).toBe(true);

    const anterior = pagina([msg("m1", 1), msg("m2", 2), msg("m3", 3)], {
      hayAnteriores: true,
      cursorAnterior: "cur_1",
      hayPosteriores: true,
      cursorSiguiente: "cur_3",
    });
    estado = cargarAntes(estado, anterior, "cur_3");
    expect(mensajesDelHilo(estado).map((m) => m.id)).toEqual(["m1", "m2", "m3", "m4"]);
    const primero = estado.tramos[0]!;
    expect(primero.hayAnteriores).toBe(true);
    expect(primero.cursorAnterior).toBe("cur_1");

    const inicio = pagina([msg("m0", 0)], {
      hayAnteriores: false,
      cursorAnterior: null,
      hayPosteriores: true,
      cursorSiguiente: "cur_1",
    });
    estado = cargarAntes(estado, inicio, "cur_1");
    expect(mensajesDelHilo(estado).map((m) => m.id)).toEqual(["m0", "m1", "m2", "m3", "m4"]);
    expect(estado.tramos[0]!.hayAnteriores).toBe(false);
    expect(estado.tramos[0]!.cursorAnterior).toBeNull();
  });

  it("descarta una página de «antes» que ya no corresponde al cursor pedido", () => {
    const estado = hiloInicial(
      pagina([msg("m3", 3)], { hayAnteriores: true, cursorAnterior: "cur_3" })
    );
    const vieja = pagina([msg("m1", 1)], {
      hayPosteriores: true,
      cursorSiguiente: "cur_3",
    });
    const igual = cargarAntes(estado, vieja, "cur_3");
    expect(mensajesDelHilo(igual).map((m) => m.id)).toEqual(["m1", "m3"]);
    const stale = cargarAntes(igual, pagina([msg("m0", 0)]), "cur_3");
    expect(mensajesDelHilo(stale).map((m) => m.id)).toEqual(["m1", "m3"]);
    // Tampoco une si no había anteriores.
    const sinMas = hiloInicial(pagina([msg("m3", 3)]));
    expect(mensajesDelHilo(cargarAntes(sinMas, pagina([msg("m0", 0)]), "x"))).toEqual(
      mensajesDelHilo(sinMas)
    );
  });

  it("después agrega al final y se detiene en el presente; cursor ajeno no mezcla", () => {
    let estado = hiloInicial(
      pagina([msg("m1", 1), msg("m2", 2)], {
        hayAnteriores: true,
        cursorAnterior: "cur_1",
        hayPosteriores: true,
        cursorSiguiente: "cur_2",
      })
    );
    expect(esAlPresente(estado)).toBe(false);
    estado = { ...estado, nuevos: 3 };

    const ajena = cargarDespues(estado, pagina([msg("m9", 9)]), "otro_cursor");
    expect(mensajesDelHilo(ajena).map((m) => m.id)).toEqual(["m1", "m2"]);

    estado = cargarDespues(
      estado,
      pagina([msg("m2", 2), msg("m3", 3)], {
        hayPosteriores: false,
        cursorSiguiente: null,
      }),
      "cur_2"
    );
    expect(mensajesDelHilo(estado).map((m) => m.id)).toEqual(["m1", "m2", "m3"]);
    expect(esAlPresente(estado)).toBe(true);
    expect(estado.nuevos).toBe(0);
    expect(estado.tramos[0]!.hayAnteriores).toBe(true);
    expect(estado.tramos[0]!.cursorAnterior).toBe("cur_1");
  });

  it("alrededor reemplaza la ventana y no mezcla tramos con hueco", () => {
    const presente = hiloInicial(pagina([msg("m9", 9), msg("m10", 10)]));
    const alrededor = pagina([msg("m4", 4), msg("m5", 5), msg("m6", 6)], {
      hayAnteriores: true,
      cursorAnterior: "cur_4",
      hayPosteriores: true,
      cursorSiguiente: "cur_6",
    });
    const estado = reemplazarPorAlrededor(presente, alrededor);
    expect(mensajesDelHilo(estado).map((m) => m.id)).toEqual(["m4", "m5", "m6"]);
    expect(estado.tramos).toHaveLength(1);
    expect(estado.tramos[0]!.hayPosteriores).toBe(true);
  });
});

describe("mensajes en vivo", () => {
  it("en el presente agrega sin perder anteriores ni duplicar y respeta estados", () => {
    let estado = hiloInicial(
      pagina([msg("m1", 1), msg("m2", 2, { status: "read" })], {
        hayAnteriores: true,
        cursorAnterior: "cur_1",
      })
    );
    estado = fusionarEnVivo(estado, [
      msg("m2", 2, { status: "delivered" }),
      msg("m3", 3, { status: "sent" }),
    ]);
    expect(mensajesDelHilo(estado).map((m) => m.id)).toEqual(["m1", "m2", "m3"]);
    expect(mensajesDelHilo(estado)[1]!.status).toBe("read");
    expect(estado.nuevos).toBe(0);
    expect(estado.tramos[0]!.hayAnteriores).toBe(true);
  });

  it("en una ventana antigua avisa y no mueve ni mezcla", () => {
    let estado = hiloInicial(
      pagina([msg("m4", 4), msg("m5", 5)], {
        hayAnteriores: true,
        cursorAnterior: "cur_4",
        hayPosteriores: true,
        cursorSiguiente: "cur_5",
      })
    );
    const antes = mensajesDelHilo(estado).map((m) => m.id);
    estado = fusionarEnVivo(estado, [msg("m10", 10), msg("m11", 11)]);
    expect(mensajesDelHilo(estado).map((m) => m.id)).toEqual(antes);
    expect(estado.nuevos).toBe(2);
    // Un cambio a un mensaje ya cargado sí se aplica.
    estado = fusionarEnVivo(estado, [msg("m5", 5, { status: "read" })]);
    expect(mensajesDelHilo(estado)[1]!.status).toBe("read");
    expect(estado.nuevos).toBe(2);
  });

  it("un mensaje con hora de WhatsApp antigua va al final, donde lo pone el servidor", () => {
    const estado = hiloInicial(
      pagina([msg("m4", 4), msg("m5", 5)], {
        hayAnteriores: true,
        cursorAnterior: "cur_4",
      })
    );
    const tarde = msg("m6", 1, {
      createdAt: "2026-10-23T09:00:00.000Z",
      serverCreatedAt: "2026-10-23T10:06:00.000Z",
    });
    const r = fusionarEnVivo(estado, [tarde]);
    expect(mensajesDelHilo(r).map((m) => m.id)).toEqual(["m4", "m5", "m6"]);
    expect(mensajesDelHilo(r)[2]!.createdAt).toBe("2026-10-23T09:00:00.000Z");
  });

  it("las páginas respetan el orden del servidor aunque la hora de WhatsApp no lo sea", () => {
    const desordenado = pagina([msg("m2", 9), msg("m3", 2), msg("m4", 7)], {
      hayAnteriores: true,
      cursorAnterior: "cur_2",
    });
    const r = hiloInicial(desordenado);
    expect(mensajesDelHilo(r).map((m) => m.id)).toEqual(["m2", "m3", "m4"]);
    const antes = pagina([msg("m1", 8)], {
      hayPosteriores: true,
      cursorSiguiente: "cur_2",
    });
    expect(mensajesDelHilo(cargarAntes(r, antes, "cur_2")).map((m) => m.id)).toEqual([
      "m1",
      "m2",
      "m3",
      "m4",
    ]);
    const despues = pagina([msg("m5", 1)], {
      hayPosteriores: false,
      cursorSiguiente: null,
    });
    const conDespues = {
      ...r,
      tramos: r.tramos.map((t) => ({
        ...t,
        hayPosteriores: true,
        cursorSiguiente: "cur_4",
      })),
    };
    expect(
      mensajesDelHilo(cargarDespues(conDespues, despues, "cur_4")).map((m) => m.id)
    ).toEqual(["m2", "m3", "m4", "m5"]);
  });

  it("el since del catch-up sale de la hora del servidor, no de la de WhatsApp", () => {
    const m = msg("m1", 10, {
      createdAt: "2026-10-20T08:00:00.000Z",
      serverCreatedAt: "2026-10-23T10:10:00.000Z",
    });
    expect(desdeCatchUp(m)).toBe("2026-10-23T10:09:59.999Z");
    expect(desdeCatchUp({ createdAt: "2026-10-23T10:10:00.000Z" })).toBe(
      "2026-10-23T10:09:59.999Z"
    );
  });
});

describe("sincronizar con la última página", () => {
  it("conserva páginas anteriores ya cargadas y deduplica", () => {
    let estado = hiloInicial(
      pagina([msg("m7", 7), msg("m8", 8)], {
        hayAnteriores: true,
        cursorAnterior: "cur_7",
      })
    );
    estado = fusionarEnVivo(estado, [msg("m8", 8, { status: "read" })]);
    const r = sincronizarConUltimaPagina(
      estado,
      pagina([msg("m7", 7), msg("m8", 8, { status: "delivered" }), msg("m9", 9)], {
        hayAnteriores: true,
        cursorAnterior: "cur_7",
      })
    );
    expect(mensajesDelHilo(r).map((m) => m.id)).toEqual(["m7", "m8", "m9"]);
    expect(mensajesDelHilo(r)[1]!.status).toBe("read");
    expect(r.tramos[0]!.hayAnteriores).toBe(true);
    expect(r.tramos[0]!.cursorAnterior).toBe("cur_7");
  });

  it("sin solape tras desconexión larga reinicia a la última página, sin hueco", () => {
    const estado = hiloInicial(
      pagina([msg("m1", 1), msg("m2", 2)], { hayAnteriores: false })
    );
    const r = sincronizarConUltimaPagina(
      estado,
      pagina([msg("m50", 50), msg("m51", 51)], {
        hayAnteriores: true,
        cursorAnterior: "cur_50",
      })
    );
    expect(mensajesDelHilo(r).map((m) => m.id)).toEqual(["m50", "m51"]);
    expect(r.tramos[0]!.hayAnteriores).toBe(true);
  });

  it("desde una ventana antigua salta al presente y limpia el aviso", () => {
    const estado: typeof ESTADO_HILO_VACIO = {
      tramos: hiloInicial(
        pagina([msg("m1", 1)], {
          hayPosteriores: true,
          cursorSiguiente: "cur_1",
        })
      ).tramos,
      nuevos: 4,
    };
    const r = sincronizarConUltimaPagina(
      estado,
      pagina([msg("m9", 9), msg("m10", 10)])
    );
    expect(mensajesDelHilo(r).map((m) => m.id)).toEqual(["m9", "m10"]);
    expect(r.nuevos).toBe(0);
    expect(esAlPresente(r)).toBe(true);
  });
});

describe("actualizar un mensaje y ancla de scroll", () => {
  it("reacciones o edición tocan solo ese id en cualquier tramo", () => {
    const estado = hiloInicial(pagina([msg("m1", 1), msg("m2", 2)]));
    const r = actualizarMensaje(estado, "m2", (m) => ({ ...m, status: "read" }));
    expect(r.tramos[0]!.mensajes.map((m) => m.status)).toEqual(["delivered", "read"]);
    expect(actualizarMensaje(estado, "no_existe", (m) => m)).toBe(estado);
  });

  it("conserva el ancla al insertar arriba o al crecer imágenes", () => {
    expect(
      scrollTrasAncla({ scrollTop: 300, topEsperado: 40, topActual: 140 })
    ).toBe(400);
    expect(
      scrollTrasAncla({ scrollTop: 300, topEsperado: 40, topActual: 40 })
    ).toBe(300);
    expect(
      scrollTrasAncla({ scrollTop: 10, topEsperado: 100, topActual: 40 })
    ).toBe(0);
    expect(
      scrollTrasPrepend({ scrollTop: 120, scrollHeightAntes: 800, scrollHeightDespues: 1200 })
    ).toBe(520);
  });
});
