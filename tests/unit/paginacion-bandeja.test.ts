import { describe, expect, it } from "vitest";
import {
  CONVERSACIONES_LIMITE_MAX,
  CONVERSACIONES_POR_PAGINA,
  MENSAJES_LIMITE_MAX,
  MENSAJES_POR_PAGINA,
  crearCursorConversacionFijado,
  crearCursorConversacionLista,
  crearCursorMensaje,
  cursorDeConversacionCoincide,
  leerCursorConversacion,
  leerCursorMensaje,
  leerParametrosConversaciones,
  leerParametrosMensajes,
} from "@/lib/paginacion-bandeja";

/** 113 — Cursores opacos y parámetros de la paginación de la Bandeja. */

const T = "2026-03-01T10:00:00.123456Z";

describe("cursor de mensajes", () => {
  it("conserva los microsegundos y es opaco (base64url)", () => {
    const token = crearCursorMensaje(T, "msg_abc");
    expect(token).not.toContain("2026");
    expect(token).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(leerCursorMensaje(token)).toEqual({ t: T, id: "msg_abc" });
    // También milisegundos (3 dígitos).
    expect(leerCursorMensaje(crearCursorMensaje("2026-03-01T10:00:00.123Z", "msg_x"))).toEqual({
      t: "2026-03-01T10:00:00.123Z",
      id: "msg_x",
    });
  });

  it("rechaza basura, fechas imposibles, tipos cambiados y campos de más", () => {
    expect(leerCursorMensaje("no-es-base64-json")).toBeNull();
    expect(leerCursorMensaje("")).toBeNull();
    const crudo = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
    for (const malo of [
      { v: 2, c: "mensaje", t: T, id: "msg_1" },
      { v: 1, c: "conversacion", t: T, id: "msg_1" },
      { v: 1, c: "mensaje", t: "2026-02-30T10:00:00.123456Z", id: "msg_1" },
      { v: 1, c: "mensaje", t: "2026-03-01T10:00:00Z", id: "msg_1" },
      { v: 1, c: "mensaje", t: "2026-03-01T24:00:00.000Z", id: "msg_1" },
      { v: 1, c: "mensaje", t: T, id: "" },
      { v: 1, c: "mensaje", t: T, id: "msg 1" },
      { v: 1, c: "mensaje", t: T, id: "msg_1", extra: true },
      { c: "mensaje", t: T, id: "msg_1" },
    ]) {
      expect(leerCursorMensaje(crudo(malo)), JSON.stringify(malo)).toBeNull();
    }
  });
});

describe("cursor de conversaciones", () => {
  it("distingue fijados y lista, y la vista solo acepta su orden", () => {
    const fijado = leerCursorConversacion(crearCursorConversacionFijado(T, "cv_1"));
    expect(fijado).toEqual({ fase: "fijados", p: T, id: "cv_1" });
    expect(cursorDeConversacionCoincide(fijado!, "ultimo")).toBe(true);
    expect(cursorDeConversacionCoincide(fijado!, "espera")).toBe(true);

    const ultimo = leerCursorConversacion(crearCursorConversacionLista("ultimo", T, "cv_2"));
    expect(ultimo).toEqual({ fase: "lista", o: "ultimo", t: T, id: "cv_2" });
    expect(cursorDeConversacionCoincide(ultimo!, "ultimo")).toBe(true);
    expect(cursorDeConversacionCoincide(ultimo!, "espera")).toBe(false);

    const espera = leerCursorConversacion(crearCursorConversacionLista("espera", T, "cv_3"));
    expect(cursorDeConversacionCoincide(espera!, "espera")).toBe(true);
  });

  it("no acepta un cursor de mensajes ni campos de más o fechas rotas", () => {
    expect(leerCursorConversacion(crearCursorMensaje(T, "msg_1"))).toBeNull();
    const crudo = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
    expect(
      leerCursorConversacion(
        crudo({ v: 1, c: "conversacion", fase: "lista", o: "otro", t: T, id: "cv_1" })
      )
    ).toBeNull();
    expect(
      leerCursorConversacion(
        crudo({ v: 1, c: "conversacion", fase: "lista", o: "ultimo", t: T, id: "cv_1", x: 1 })
      )
    ).toBeNull();
    expect(
      leerCursorConversacion(
        crudo({ v: 1, c: "conversacion", fase: "fijados", p: "ayer", id: "cv_1" })
      )
    ).toBeNull();
  });
});

describe("parámetros de mensajes", () => {
  const url = (q = "") => new URL(`http://x/api/conversations/cv_1/messages${q ? `?${q}` : ""}`);

  it("sin parámetros nuevos (o solo con since) es el modo legado", () => {
    expect(leerParametrosMensajes(url())).toEqual({ ok: true, parametros: { modo: "legado" } });
    expect(leerParametrosMensajes(url("since=2026-01-01T00:00:00Z"))).toEqual({
      ok: true,
      parametros: { modo: "legado" },
    });
    expect(leerParametrosMensajes(url("since=no-es-fecha"))).toEqual({
      ok: true,
      parametros: { modo: "legado" },
    });
  });

  it("limit usa el valor por defecto y respeta el máximo", () => {
    const r = leerParametrosMensajes(url("limit=10"));
    expect(r.ok && r.parametros.modo === "pagina" && r.parametros.limit).toBe(10);
    const r2 = leerParametrosMensajes(url("limit=100"));
    expect(r2.ok && r2.parametros.modo === "pagina" && r2.parametros.limit).toBe(100);
    for (const malo of ["0", "101", "-1", "1.5", "abc", ""]) {
      const x = leerParametrosMensajes(url(`limit=${malo}`));
      expect(!x.ok && x.error.code, malo).toBe("parametros_invalidos");
    }
    const porDefecto = leerParametrosMensajes(url("antes=x"));
    expect(!porDefecto.ok).toBe(true); // cursor basura, no límite
    expect(MENSAJES_POR_PAGINA).toBe(50);
    expect(MENSAJES_LIMITE_MAX).toBe(100);
  });

  it("antes, despues y alrededor; incompatibilidades y cursor inválido", () => {
    const token = crearCursorMensaje(T, "msg_1");
    const antes = leerParametrosMensajes(url(`limit=5&antes=${token}`));
    expect(antes.ok && antes.parametros.modo === "pagina").toBe(true);
    if (antes.ok && antes.parametros.modo === "pagina") {
      expect(antes.parametros.antes).toEqual({ t: T, id: "msg_1" });
      expect(antes.parametros.limit).toBe(5);
    }
    const despues = leerParametrosMensajes(url(`despues=${token}`));
    expect(despues.ok && despues.parametros.modo === "pagina").toBe(true);
    const def = leerParametrosMensajes(url(`antes=${token}`));
    expect(def.ok && def.parametros.modo === "pagina" && def.parametros.limit).toBe(50);

    expect(leerParametrosMensajes(url("antes=basura"))).toMatchObject({
      ok: false,
      error: { code: "cursor_invalido" },
    });
    expect(leerParametrosMensajes(url("despues=basura"))).toMatchObject({
      ok: false,
      error: { code: "cursor_invalido" },
    });
    expect(leerParametrosMensajes(url(`antes=${token}&despues=${token}`))).toMatchObject({
      ok: false,
      error: { code: "parametros_incompatibles" },
    });
    expect(leerParametrosMensajes(url("alrededor=msg_1"))).toEqual({
      ok: true,
      parametros: {
        modo: "pagina",
        limit: 50,
        alrededor: "msg_1",
      },
    });
    expect(leerParametrosMensajes(url("alrededor=msg_1&limit=20&since=2026-01-01T00:00:00Z"))).toMatchObject({
      ok: false,
      error: { code: "parametros_incompatibles" },
    });
    expect(leerParametrosMensajes(url(`alrededor=msg_1&antes=${token}`))).toMatchObject({
      ok: false,
      error: { code: "parametros_incompatibles" },
    });
    expect(leerParametrosMensajes(url("alrededor="))).toMatchObject({
      ok: false,
      error: { code: "parametros_invalidos" },
    });
    expect(leerParametrosMensajes(url(`alrededor=${"x".repeat(65)}`))).toMatchObject({
      ok: false,
      error: { code: "parametros_invalidos" },
    });
  });

  it("since se conserva en modo página si es válido e inválido se ignora", () => {
    const r = leerParametrosMensajes(url("limit=5&since=2026-01-01T00:00:00Z"));
    expect(r.ok && r.parametros.modo === "pagina" && r.parametros.since?.toISOString()).toBe(
      "2026-01-01T00:00:00.000Z"
    );
    const malo = leerParametrosMensajes(url("limit=5&since=xyz"));
    expect(malo.ok && malo.parametros.modo === "pagina" && malo.parametros.since).toBeUndefined();
  });
});

describe("parámetros de conversaciones", () => {
  const url = (q = "") => new URL(`http://x/api/conversations${q ? `?${q}` : ""}`);

  it("sin parámetros nuevos es legado (también filter=esperando)", () => {
    expect(leerParametrosConversaciones(url())).toEqual({ ok: true, parametros: { modo: "legado" } });
    expect(leerParametrosConversaciones(url("since=2026-01-01T00:00:00Z"))).toEqual({
      ok: true,
      parametros: { modo: "legado" },
    });
    expect(leerParametrosConversaciones(url("filter=esperando"))).toEqual({
      ok: true,
      parametros: { modo: "legado", filter: "esperando" },
    });
    expect(leerParametrosConversaciones(url("filter=otro"))).toMatchObject({
      ok: false,
      error: { code: "filtro_desconocido" },
    });
  });

  it("filtros nuevos activan el modo página con límite por defecto", () => {
    const r = leerParametrosConversaciones(
      url("filter=no_leidas&q=  jose  &stage=Nuevo&channel=whatsapp&porVencer=1&deAnuncios=true&since=2026-01-01T00:00:00Z")
    );
    expect(r).toEqual({
      ok: true,
      parametros: {
        modo: "pagina",
        limit: CONVERSACIONES_POR_PAGINA,
        q: "jose",
        stage: "Nuevo",
        channel: "whatsapp",
        porVencer: true,
        deAnuncios: true,
        filter: "no_leidas",
        since: new Date("2026-01-01T00:00:00Z"),
      },
    });
    expect(leerParametrosConversaciones(url("porVencer=0"))).toMatchObject({
      ok: true,
      parametros: { modo: "pagina", porVencer: false, limit: 30 },
    });
    expect(leerParametrosConversaciones(url("deAnuncios=false"))).toMatchObject({
      ok: true,
      parametros: { modo: "pagina", deAnuncios: false },
    });
    for (const malo of ["porVencer=si", "deAnuncios=2", "channel=telegrama", "limit=0", "limit=101"]) {
      expect(leerParametrosConversaciones(url(malo)), malo).toMatchObject({
        ok: false,
        error: { code: "parametros_invalidos" },
      });
    }
    expect(leerParametrosConversaciones(url("q=   "))).toMatchObject({
      ok: true,
      parametros: { modo: "pagina" },
    });
    expect(leerParametrosConversaciones(url(`q=${"a".repeat(201)}`))).toMatchObject({
      ok: false,
      error: { code: "parametros_invalidos" },
    });
    expect(CONVERSACIONES_LIMITE_MAX).toBe(100);
  });

  it("el cursor debe ser de conversaciones y corresponder al orden de la vista", () => {
    const mensaje = crearCursorMensaje(T, "msg_1");
    expect(leerParametrosConversaciones(url(`cursor=${mensaje}`))).toMatchObject({
      ok: false,
      error: { code: "cursor_invalido" },
    });
    expect(leerParametrosConversaciones(url("cursor=basura"))).toMatchObject({
      ok: false,
      error: { code: "cursor_invalido" },
    });
    const ultimo = crearCursorConversacionLista("ultimo", T, "cv_1");
    const espera = crearCursorConversacionLista("espera", T, "cv_2");
    const fijado = crearCursorConversacionFijado(T, "cv_3");
    expect(leerParametrosConversaciones(url(`cursor=${ultimo}`))).toMatchObject({ ok: true });
    expect(leerParametrosConversaciones(url(`cursor=${espera}`))).toMatchObject({
      ok: false,
      error: { code: "cursor_invalido" },
    });
    expect(leerParametrosConversaciones(url(`filter=esperando&cursor=${espera}`))).toMatchObject({
      ok: true,
      parametros: { modo: "pagina", filter: "esperando" },
    });
    expect(leerParametrosConversaciones(url(`filter=esperando&cursor=${ultimo}`))).toMatchObject({
      ok: false,
      error: { code: "cursor_invalido" },
    });
    expect(leerParametrosConversaciones(url(`cursor=${fijado}`))).toMatchObject({
      ok: true,
      parametros: { modo: "pagina" },
    });
    expect(leerParametrosConversaciones(url(`filter=esperando&cursor=${fijado}`))).toMatchObject({
      ok: true,
      parametros: { modo: "pagina", filter: "esperando" },
    });
  });
});
