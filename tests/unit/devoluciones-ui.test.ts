import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  METODOS_DEVOLUCION_POR_DEFECTO,
  SeccionDevoluciones,
  claveDeIntento,
  etiquetaDeMetodo,
  huellaDeAltaDevolucion,
  huellaDeAnulacionDevolucion,
  validarAltaDevolucionDesdeFormulario,
  validarAnulacionDevolucionDesdeFormulario,
  type DevolucionRegistrada,
  type PropsSeccionDevoluciones,
} from "@/components/orders/devoluciones";
import { ETIQUETA_ESTADO_DE_DEVOLUCION } from "@/lib/devoluciones";
import { formatMoneyCents } from "@/lib/money";

const fuente = readFileSync("src/components/orders/devoluciones.tsx", "utf8");
const dinero = (minor: number, currency = "MXN") => formatMoneyCents(minor, currency) ?? "";

const devolucion = (extra: Partial<DevolucionRegistrada> = {}): DevolucionRegistrada => ({
  id: "rfd_1",
  amountMinor: 2000,
  method: "efectivo",
  reason: "Producto dañado",
  reference: "NC-1",
  paidAt: "2026-12-23T15:00:00.000Z",
  actorName: "Caja",
  ...extra,
});

const props = (extra: Partial<PropsSeccionDevoluciones> = {}): PropsSeccionDevoluciones => ({
  folio: "PED-AB12CD",
  estadoPedido: "cancelado",
  currency: "MXN",
  abonos: [{ amountMinor: 5000 }],
  devoluciones: [],
  rol: "owner",
  onRegistrar: async () => ({ ok: true }),
  onAnular: async () => ({ ok: true }),
  ...extra,
});

const html = (p: PropsSeccionDevoluciones) => renderToStaticMarkup(createElement(SeccionDevoluciones, p));

describe("Devoluciones de Cobro — resumen y permisos provisionales D4", () => {
  it("cancelado con 50 abonados y 0 devueltos: pendiente, por devolver 50 y acción de registrar", () => {
    const salida = html(props());
    expect(salida).toContain("Devoluciones");
    const etiquetado = /<section aria-labelledby="([^"]+)"/.exec(salida);
    expect(etiquetado).not.toBeNull();
    expect(salida).toContain(`id="${etiquetado![1]}"`);
    expect(salida).toContain(ETIQUETA_ESTADO_DE_DEVOLUCION.devolucion_pendiente);
    expect(salida).toContain("Devuelto");
    expect(salida).toContain("Por devolver");
    expect(salida).toContain(dinero(0));
    expect(salida).toContain(dinero(5000));
    expect(salida).toContain(">Registrar devolución<");
    expect(salida).toContain("Aún no hay devoluciones registradas.");
    expect(salida).toContain("No anula abonos ni modifica el cobro, el stock o los totales.");
  });

  it("parcial con 20 devueltos: parcial, devuelto 20, por devolver 30 y detalle para owner", () => {
    const salida = html(props({ devoluciones: [devolucion()] }));
    expect(salida).toContain(ETIQUETA_ESTADO_DE_DEVOLUCION.devolucion_parcial);
    expect(salida).toContain(dinero(2000));
    expect(salida).toContain(dinero(3000));
    expect(salida).toContain(">Registrar devolución<");
    expect(salida).toContain("Devoluciones registradas");
    expect(salida).toContain("Motivo: Producto dañado");
    expect(salida).toContain("Referencia: NC-1");
    expect(salida).toContain("Caja");
    expect(salida).toContain(">Anular devolución<");
    expect(salida).toContain("Anular devolución de");
  });

  it("admin ve acciones; member y rol nulo solo ven el resumen y no datos sensibles", () => {
    expect(html(props({ rol: "admin" }))).toContain(">Registrar devolución<");
    for (const rol of ["member", null] as const) {
      const salida = html(props({ rol, devoluciones: [devolucion()] }));
      expect(salida).toContain("Devolución parcial");
      expect(salida).toContain(dinero(2000));
      expect(salida).toContain(dinero(3000));
      expect(salida).toContain("Solo dueño o administrador puede registrar devoluciones y consultar el detalle.");
      expect(salida).not.toContain(">Registrar devolución<");
      expect(salida).not.toContain(">Anular devolución<");
      expect(salida).not.toContain("Devoluciones registradas");
      expect(salida).not.toContain("Producto dañado");
      expect(salida).not.toContain("NC-1");
      expect(salida).not.toContain("Caja");
      expect(salida).not.toContain("Motivo:");
    }
  });

  it("pedidos no cancelados o sin abonos ni devoluciones no pintan la sección", () => {
    for (const estadoPedido of ["borrador", "confirmado", "preparando", "entregado"]) {
      expect(html(props({ estadoPedido, devoluciones: [devolucion()] }))).toBe("");
    }
    expect(html(props({ abonos: [], devoluciones: [] }))).toBe("");
  });

  it("devuelto no ofrece registrar pero permite corregir por anulación; fila anulada se conserva", () => {
    const completo = html(props({ devoluciones: [devolucion({ amountMinor: 5000 })] }));
    expect(completo).toContain(ETIQUETA_ESTADO_DE_DEVOLUCION.devuelto);
    expect(completo).not.toContain(">Registrar devolución<");
    expect(completo).toContain(">Anular devolución<");

    const anulada = html(props({
      devoluciones: [devolucion({
        voidedAt: "2026-12-23T16:00:00.000Z",
        voidReason: "Error de captura",
        voidedByName: "Dueña",
      })],
    }));
    expect(anulada).toContain(ETIQUETA_ESTADO_DE_DEVOLUCION.devolucion_pendiente);
    expect(anulada).toContain("Anulada");
    expect(anulada).toContain("Error de captura");
    expect(anulada).toContain("Dueña");
    expect(anulada).toContain(">Registrar devolución<");
    expect(anulada).not.toContain("Anular devolución de");
  });

  it("sin `refunds` (member) usa el resumen del servidor y no filtra detalle ni acciones", () => {
    const salida = html(props({
      rol: "member",
      devoluciones: [],
      resumen: { estado: "devolucion_parcial", abonadoMinor: 5000, devueltoMinor: 2000, porDevolverMinor: 3000 },
    }));
    expect(salida).toContain(ETIQUETA_ESTADO_DE_DEVOLUCION.devolucion_parcial);
    expect(salida).toContain(dinero(2000));
    expect(salida).toContain(dinero(3000));
    expect(salida).not.toContain("Devoluciones registradas");
    expect(salida).not.toContain(">Registrar devolución<");
  });

  it("método: usa la etiqueta conocida y conserva la clave si no está en el catálogo", () => {
    expect(etiquetaDeMetodo("efectivo", METODOS_DEVOLUCION_POR_DEFECTO)).toBe("Efectivo");
    expect(etiquetaDeMetodo("cheque", METODOS_DEVOLUCION_POR_DEFECTO)).toBe("cheque");
    expect(METODOS_DEVOLUCION_POR_DEFECTO.map((m) => m.key)).toEqual(["efectivo", "transferencia", "tarjeta", "otro"]);
  });
});

describe("Devoluciones de Cobro — validación reutilizando reglas puras", () => {
  const base = {
    importeTexto: "20",
    metodo: "efectivo",
    motivo: "Producto dañado",
    referencia: "NC-1",
    estadoPedido: "cancelado",
    abonos: [{ amountMinor: 5000 }],
    devoluciones: [] as DevolucionRegistrada[],
  };

  it("acepta 20 sobre 50, 50 exacto, recorta textos y omite referencia vacía", () => {
    expect(validarAltaDevolucionDesdeFormulario(base)).toEqual({
      ok: true,
      solicitud: { amountMinor: 2000, method: "efectivo", reason: "Producto dañado", reference: "NC-1" },
    });
    expect(validarAltaDevolucionDesdeFormulario({ ...base, importeTexto: "50" }).ok).toBe(true);
    const sinRef = validarAltaDevolucionDesdeFormulario({
      ...base, motivo: "  Producto dañado  ", referencia: "   ",
    });
    expect(sinRef.ok).toBe(true);
    if (!sinRef.ok) throw new Error("Debió aceptar");
    expect(sinRef.solicitud.reason).toBe("Producto dañado");
    expect("reference" in sinRef.solicitud).toBe(false);
  });

  it("rechaza importe inválido, exceso 31/30 y motivo vacío con campo para foco", () => {
    for (const importeTexto of ["", "0", "-1", "1.234", "abc"]) {
      const r = validarAltaDevolucionDesdeFormulario({ ...base, importeTexto });
      expect(r).toMatchObject({ ok: false, campo: "importe" });
      if (!r.ok) expect(r.error).toContain("dos decimales");
    }
    const exceso = validarAltaDevolucionDesdeFormulario({
      ...base,
      importeTexto: "31",
      devoluciones: [devolucion()],
    });
    expect(exceso).toMatchObject({ ok: false, campo: "importe" });
    if (!exceso.ok) expect(exceso.error).toContain("supera lo que queda por devolver");
    const sinMotivo = validarAltaDevolucionDesdeFormulario({ ...base, motivo: "   " });
    expect(sinMotivo).toMatchObject({ ok: false, campo: "motivo" });
    if (!sinMotivo.ok) expect(sinMotivo.error).toContain("motivo de la devolución");
    expect(validarAltaDevolucionDesdeFormulario({ ...base, metodo: "Efectivo" }))
      .toMatchObject({ ok: false, campo: "metodo" });
  });

  it("rechaza estado no cancelado y pedido ya devuelto como error general", () => {
    for (const estadoPedido of ["borrador", "confirmado", "preparando", "entregado"]) {
      const r = validarAltaDevolucionDesdeFormulario({ ...base, estadoPedido });
      expect(r).toMatchObject({ ok: false, campo: "general" });
      if (!r.ok) expect(r.error).toContain("solo los pedidos cancelados");
    }
    const r = validarAltaDevolucionDesdeFormulario({
      ...base, devoluciones: [devolucion({ amountMinor: 5000 })],
    });
    expect(r).toMatchObject({ ok: false, campo: "general" });
    if (!r.ok) expect(r.error).toContain("no queda importe por devolver");
  });

  it("valida la anulación: motivo obligatorio, fila activa y fila ya anulada", () => {
    expect(validarAnulacionDevolucionDesdeFormulario({ motivo: " ", devolucion: devolucion() }))
      .toMatchObject({ ok: false, campo: "motivo" });
    expect(validarAnulacionDevolucionDesdeFormulario({ motivo: "  Error de captura  ", devolucion: devolucion() }))
      .toEqual({ ok: true, reason: "Error de captura" });
    const anulada = devolucion({ voidedAt: "2026-12-23T16:00:00.000Z", voidReason: "Error de captura" });
    const r = validarAnulacionDevolucionDesdeFormulario({ motivo: "Error de captura", devolucion: anulada });
    expect(r).toMatchObject({ ok: false, campo: "general" });
    if (!r.ok) expect(r.error).toContain("ya fue anulada");
  });
});

describe("Devoluciones de Cobro — idempotencia estable y renovada", () => {
  it("misma acción y mismo payload reutilizan la clave; cambiar payload la renueva", () => {
    let generadas = 0;
    const generar = () => `clave-${++generadas}`;
    const payload = { amountMinor: 2000, method: "efectivo", reason: "Producto dañado", reference: "NC-1" };
    const huella = huellaDeAltaDevolucion(payload);
    expect(huellaDeAltaDevolucion({ ...payload, reason: " Producto dañado ", reference: " NC-1 " })).toBe(huella);
    const primero = claveDeIntento(null, huella, generar);
    expect(primero).toEqual({ huella, clave: "clave-1" });
    const reintento = claveDeIntento(primero, huella, generar);
    expect(reintento).toBe(primero);
    expect(generadas).toBe(1);
    for (const cambio of [
      { ...payload, amountMinor: 2001 },
      { ...payload, method: "transferencia" },
      { ...payload, reason: "Otro motivo" },
      { ...payload, reference: "NC-2" },
      { ...payload, reference: "" },
    ]) {
      const nuevaHuella = huellaDeAltaDevolucion(cambio);
      expect(nuevaHuella).not.toBe(huella);
      const nuevo = claveDeIntento(primero, nuevaHuella, generar);
      expect(nuevo.clave).not.toBe(primero.clave);
      expect(nuevo.huella).toBe(nuevaHuella);
    }
  });

  it("anulación: misma devolución y motivo conserva clave; cambia con devolución o motivo", () => {
    let generadas = 0;
    const generar = () => `anulacion-${++generadas}`;
    const huella = huellaDeAnulacionDevolucion("rfd_1", "Error de captura");
    expect(huellaDeAnulacionDevolucion("rfd_1", " Error de captura ")).toBe(huella);
    const a = claveDeIntento(null, huella, generar);
    expect(claveDeIntento(a, huella, generar)).toBe(a);
    expect(huellaDeAnulacionDevolucion("rfd_2", "Error de captura")).not.toBe(huella);
    expect(huellaDeAnulacionDevolucion("rfd_1", "Otro motivo")).not.toBe(huella);
    expect(huellaDeAnulacionDevolucion("rfd_1", "Error de captura")).not.toBe(
      huellaDeAltaDevolucion({ amountMinor: 2000, method: "efectivo", reason: "Error de captura" }),
    );
  });
});

describe("Devoluciones de Cobro — guardarraíles de accesibilidad, foco y alcance", () => {
  it("reutiliza patrones existentes: diálogo con foco atrapado/restaurado, primitivos y tokens", () => {
    expect(fuente).toContain("DialogoModal");
    expect(fuente).toContain('focoInicial="[data-foco-devolucion]"');
    expect(fuente).toContain("cerrarConFondo={false}");
    expect(fuente).toContain("requestAnimationFrame");
    expect(fuente).toContain("titulo.current?.focus()");
    expect(fuente).toContain('role="alert"');
    expect(fuente).toContain('role="status" aria-live="polite"');
    expect(fuente).toContain("aria-invalid");
    expect(fuente).toContain("aria-describedby");
    expect(fuente).toContain("min-h-11");
    expect(fuente).toContain("sm:flex-row");
    expect(fuente).toContain("flex-col-reverse");
    expect(fuente).toContain("min-h-11 w-full sm:w-auto");
    expect(fuente).not.toMatch(/\bfetch\s*\(/);
    expect(fuente).not.toContain("/api/");
    expect(fuente).not.toContain("@/server/");
  });

  it("no promete transferencias ni confunde con anular abono; acciones y textos lo distinguen", () => {
    expect(fuente).toContain("no transfiere dinero, no anula abonos y no repone stock");
    expect(fuente).toContain("el CRM no mueve fondos");
    expect(fuente).toContain("No se borra la fila");
    expect(fuente).toContain("no se anula el abono");
    expect(fuente).toContain(">Registrar devolución<");
    expect(fuente).toContain(">Anular devolución<");
    expect(fuente).not.toContain("Anular abono");
    expect(fuente).not.toMatch(/transferiremos|te transferimos|reembolso automático|devolución automática/i);
  });

  it("la clave de idempotencia se gestiona con los helpers y solo se limpia al éxito", () => {
    expect(fuente).toContain("huellaDeAltaDevolucion(");
    expect(fuente).toContain("huellaDeAnulacionDevolucion(");
    expect(fuente).toContain("claveDeIntento(");
    expect(fuente).toContain("if (resultado.ok) intentoAlta.current = null;");
    expect(fuente).toContain("if (resultado.ok) intentoAnulacion.current = null;");
  });

  it("los detalles sensibles y acciones dependen de los permisos puros y no se pintan para member", () => {
    expect(fuente).toContain("puedeRegistrarDevolucion(p.rol)");
    expect(fuente).toContain("puedeAnularDevolucion(p.rol)");
    expect(fuente).toContain("veDetalles &&");
    expect(fuente).toContain("resumenDeDevolucion({");
    expect(fuente).toContain("validarAltaDevolucion({");
  });
});
