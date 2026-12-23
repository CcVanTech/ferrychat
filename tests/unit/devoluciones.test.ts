import { describe, expect, it } from "vitest";
import { TOLERANCIA_RELOJ_MS } from "@/lib/cobro";
import {
  ESTADOS_DE_DEVOLUCION,
  ETIQUETA_ESTADO_DE_DEVOLUCION,
  anularDevolucionSchema,
  compararAltaDevolucion,
  evaluarAnulacionDevolucion,
  importeDeDevolucion,
  puedeAnularAbonoConDevoluciones,
  puedeAnularDevolucion,
  puedeRegistrarDevolucion,
  registrarDevolucionSchema,
  resumenDeDevolucion,
  revisarFechaDeDevolucion,
  validarAltaDevolucion,
  type MovimientoDeImporte,
} from "@/lib/devoluciones";

const ABONO_50: readonly MovimientoDeImporte[] = [{ amountMinor: 5000 }];
const SIN_DEVOLUCIONES: readonly MovimientoDeImporte[] = [];
const AHORA = new Date("2026-12-23T12:00:00.000Z");
const CREADO = new Date("2026-12-23T10:00:00.000Z");
const TOL = TOLERANCIA_RELOJ_MS;

describe("109 — estado derivado de la devolución", () => {
  it("cancelado con 50 abonados: pendiente, parcial con 20 y devuelto con 50", () => {
    expect(ESTADOS_DE_DEVOLUCION).toEqual([
      "sin_devolucion", "devolucion_pendiente", "devolucion_parcial", "devuelto",
    ]);
    expect(ETIQUETA_ESTADO_DE_DEVOLUCION).toEqual({
      sin_devolucion: "Sin devolución pendiente",
      devolucion_pendiente: "Devolución pendiente",
      devolucion_parcial: "Devolución parcial",
      devuelto: "Devuelto",
    });
    expect(resumenDeDevolucion({ estadoPedido: "cancelado", abonos: ABONO_50, devoluciones: SIN_DEVOLUCIONES }))
      .toEqual({ estado: "devolucion_pendiente", abonadoMinor: 5000, devueltoMinor: 0, porDevolverMinor: 5000 });
    expect(resumenDeDevolucion({ estadoPedido: "cancelado", abonos: ABONO_50, devoluciones: [{ amountMinor: 2000 }] }))
      .toEqual({ estado: "devolucion_parcial", abonadoMinor: 5000, devueltoMinor: 2000, porDevolverMinor: 3000 });
    expect(resumenDeDevolucion({ estadoPedido: "cancelado", abonos: ABONO_50, devoluciones: [{ amountMinor: 5000 }] }))
      .toEqual({ estado: "devuelto", abonadoMinor: 5000, devueltoMinor: 5000, porDevolverMinor: 0 });
  });

  it("solo hay obligación en cancelado con abonos activos; el resto queda sin devolución", () => {
    for (const estadoPedido of ["borrador", "confirmado", "preparando", "entregado"]) {
      expect(resumenDeDevolucion({ estadoPedido, abonos: ABONO_50, devoluciones: SIN_DEVOLUCIONES }))
        .toEqual({ estado: "sin_devolucion", abonadoMinor: 5000, devueltoMinor: 0, porDevolverMinor: 0 });
    }
    expect(resumenDeDevolucion({ estadoPedido: "cancelado", abonos: SIN_DEVOLUCIONES, devoluciones: SIN_DEVOLUCIONES }))
      .toEqual({ estado: "sin_devolucion", abonadoMinor: 0, devueltoMinor: 0, porDevolverMinor: 0 });
    expect(resumenDeDevolucion({
      estadoPedido: "cancelado", abonos: [{ amountMinor: 5000, voidedAt: new Date() }], devoluciones: SIN_DEVOLUCIONES,
    })).toEqual({ estado: "sin_devolucion", abonadoMinor: 0, devueltoMinor: 0, porDevolverMinor: 0 });
  });

  it("ignora filas anuladas e importes inválidos y nunca deja por devolver negativo", () => {
    expect(resumenDeDevolucion({
      estadoPedido: "cancelado",
      abonos: [
        { amountMinor: 5000 },
        { amountMinor: 4000, voidedAt: new Date() },
        { amountMinor: 0 },
        { amountMinor: -100 },
        { amountMinor: 10.5 },
        { amountMinor: Number.NaN },
      ],
      devoluciones: [
        { amountMinor: 2000 },
        { amountMinor: 1000, voidedAt: "2026-12-23T11:00:00.000Z" },
        { amountMinor: Infinity },
      ],
    })).toEqual({ estado: "devolucion_parcial", abonadoMinor: 5000, devueltoMinor: 2000, porDevolverMinor: 3000 });
    expect(resumenDeDevolucion({
      estadoPedido: "cancelado", abonos: ABONO_50, devoluciones: [{ amountMinor: 6000 }],
    })).toEqual({ estado: "devuelto", abonadoMinor: 5000, devueltoMinor: 6000, porDevolverMinor: 0 });
  });
});

describe("109 — alta: tope, exceso y regresión 50 − 20 = 30", () => {
  it("registra 20 sobre 50 abonados y deja 30 por devolver", () => {
    const resultado = validarAltaDevolucion({
      estadoPedido: "cancelado", abonos: ABONO_50, devoluciones: SIN_DEVOLUCIONES, amountMinor: 2000,
    });
    expect(resultado).toEqual({
      ok: true,
      resumen: { estado: "devolucion_parcial", abonadoMinor: 5000, devueltoMinor: 2000, porDevolverMinor: 3000 },
      porDevolverRestanteMinor: 3000,
    });
  });

  it("rechaza 31 cuando quedan 30, sin cambiar el resumen", () => {
    const previas = [{ amountMinor: 2000 }];
    expect(validarAltaDevolucion({
      estadoPedido: "cancelado", abonos: ABONO_50, devoluciones: previas, amountMinor: 3100,
    })).toEqual({ ok: false, reason: "supera_por_devolver" });
    expect(resumenDeDevolucion({ estadoPedido: "cancelado", abonos: ABONO_50, devoluciones: previas }))
      .toEqual({ estado: "devolucion_parcial", abonadoMinor: 5000, devueltoMinor: 2000, porDevolverMinor: 3000 });
  });

  it("devolver los 30 restantes completa devuelto y luego rechaza otra devolución", () => {
    const resultado = validarAltaDevolucion({
      estadoPedido: "cancelado", abonos: ABONO_50, devoluciones: [{ amountMinor: 2000 }], amountMinor: 3000,
    });
    expect(resultado.ok).toBe(true);
    if (!resultado.ok) throw new Error("Debió aceptar el resto exacto");
    expect(resultado.resumen).toEqual({
      estado: "devuelto", abonadoMinor: 5000, devueltoMinor: 5000, porDevolverMinor: 0,
    });
    expect(resultado.porDevolverRestanteMinor).toBe(0);
    expect(validarAltaDevolucion({
      estadoPedido: "cancelado",
      abonos: ABONO_50,
      devoluciones: [{ amountMinor: 2000 }, { amountMinor: 3000 }],
      amountMinor: 1,
    })).toEqual({ ok: false, reason: "devuelto" });
  });

  it("rechaza pedidos no cancelados o sin abonos activos y respeta totales exactos", () => {
    for (const estadoPedido of ["borrador", "confirmado", "preparando", "entregado"]) {
      expect(validarAltaDevolucion({
        estadoPedido, abonos: ABONO_50, devoluciones: SIN_DEVOLUCIONES, amountMinor: 2000,
      })).toEqual({ ok: false, reason: "estado_sin_devolucion" });
    }
    expect(validarAltaDevolucion({
      estadoPedido: "cancelado", abonos: SIN_DEVOLUCIONES, devoluciones: SIN_DEVOLUCIONES, amountMinor: 1,
    })).toEqual({ ok: false, reason: "estado_sin_devolucion" });
    for (const amountMinor of [0, -1, 10.5, Number.NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      expect(validarAltaDevolucion({
        estadoPedido: "cancelado", abonos: ABONO_50, devoluciones: SIN_DEVOLUCIONES, amountMinor,
      })).toEqual({ ok: false, reason: "importe_invalido" });
    }
    // 50 unidades menores exactas (< 100) no son 50 pesos: se comparan en minor.
    expect(validarAltaDevolucion({
      estadoPedido: "cancelado", abonos: [{ amountMinor: 50 }], devoluciones: SIN_DEVOLUCIONES, amountMinor: 50,
    }).ok).toBe(true);
  });
});

describe("109 — idempotencia del alta", () => {
  const original = { amountMinor: 2000, method: "efectivo", reason: "Producto dañado", reference: "NC-1" };

  it("sin clave previa es nueva; mismos datos es repetición", () => {
    expect(compararAltaDevolucion(null, original)).toBe("nueva");
    expect(compararAltaDevolucion(original, {
      amountMinor: 2000, method: "efectivo", reason: " Producto dañado ", reference: " NC-1 ",
    })).toBe("repetida");
    expect(compararAltaDevolucion({ ...original, reference: undefined }, { ...original, reference: "" }))
      .toBe("repetida");
  });

  it("misma clave con importe, método, motivo o referencia distintos se rechaza", () => {
    expect(compararAltaDevolucion(original, { ...original, amountMinor: 2001 })).toBe("clave_reutilizada");
    expect(compararAltaDevolucion(original, { ...original, method: "transferencia" })).toBe("clave_reutilizada");
    expect(compararAltaDevolucion(original, { ...original, reason: "Otro motivo" })).toBe("clave_reutilizada");
    expect(compararAltaDevolucion(original, { ...original, reference: "NC-2" })).toBe("clave_reutilizada");
  });
});

describe("109 — anulación auditada y recálculo", () => {
  it("anula una vez, repite con la misma clave y motivo y rechaza el resto", () => {
    const activa = { voidedAt: null, voidReason: null, voidIdempotencyKey: null };
    expect(evaluarAnulacionDevolucion({
      devolucion: activa, motivo: "Error de captura", idempotencyKey: "k-1",
    })).toEqual({ accion: "anular", created: true });
    const anulada = { voidedAt: new Date(), voidReason: "Error de captura", voidIdempotencyKey: "k-1" };
    expect(evaluarAnulacionDevolucion({
      devolucion: anulada, motivo: " Error de captura ", idempotencyKey: " k-1 ",
    })).toEqual({ accion: "repetida", created: false });
    expect(evaluarAnulacionDevolucion({
      devolucion: anulada, motivo: "Otro motivo", idempotencyKey: "k-1",
    })).toEqual({ accion: "rechazo", reason: "clave_reutilizada" });
    expect(evaluarAnulacionDevolucion({
      devolucion: anulada, motivo: "Error de captura", idempotencyKey: "k-2",
    })).toEqual({ accion: "rechazo", reason: "devolucion_anulada" });
    expect(evaluarAnulacionDevolucion({
      devolucion: anulada, motivo: "Error de captura",
    })).toEqual({ accion: "rechazo", reason: "devolucion_anulada" });
    expect(evaluarAnulacionDevolucion({
      devolucion: anulada, motivo: "Error de captura", idempotencyKey: "k-1",
    }).accion).toBe("repetida");
    expect(evaluarAnulacionDevolucion({
      devolucion: { voidedAt: new Date(), voidReason: "Error de captura", voidIdempotencyKey: null },
      motivo: "Error de captura", idempotencyKey: "k-1",
    })).toEqual({ accion: "rechazo", reason: "devolucion_anulada" });
  });

  it("anular una devolución la saca del total y recalcula el pendiente sin tocar abonos", () => {
    const devolucion = { amountMinor: 2000, voidedAt: new Date() };
    expect(resumenDeDevolucion({
      estadoPedido: "cancelado", abonos: ABONO_50, devoluciones: [devolucion],
    })).toEqual({ estado: "devolucion_pendiente", abonadoMinor: 5000, devueltoMinor: 0, porDevolverMinor: 5000 });
    const reintento = validarAltaDevolucion({
      estadoPedido: "cancelado", abonos: ABONO_50, devoluciones: [devolucion], amountMinor: 3000,
    });
    expect(reintento.ok).toBe(true);
    if (!reintento.ok) throw new Error("Debió recalcular y aceptar");
    expect(reintento.resumen).toEqual({
      estado: "devolucion_parcial", abonadoMinor: 5000, devueltoMinor: 3000, porDevolverMinor: 2000,
    });
  });
});

describe("109 — protección de anularAbono", () => {
  it("rechaza anular el abono si deja activos por debajo de lo devuelto", () => {
    expect(puedeAnularAbonoConDevoluciones({
      abonos: ABONO_50, abonoAmountMinor: 5000, devoluciones: [{ amountMinor: 2000 }],
    })).toEqual({ ok: false, reason: "devolucion_activa" });
    expect(puedeAnularAbonoConDevoluciones({
      abonos: ABONO_50, abonoAmountMinor: 5000, devoluciones: [{ amountMinor: 2000, voidedAt: new Date() }],
    })).toEqual({ ok: true });
  });

  it("permite el borde exacto activos = devueltos y respeta devoluciones parciales", () => {
    const dosAbonos = [{ amountMinor: 3000 }, { amountMinor: 2000 }];
    expect(puedeAnularAbonoConDevoluciones({
      abonos: dosAbonos, abonoAmountMinor: 3000, devoluciones: [{ amountMinor: 2000 }],
    })).toEqual({ ok: true });
    expect(puedeAnularAbonoConDevoluciones({
      abonos: dosAbonos, abonoAmountMinor: 2000, devoluciones: [{ amountMinor: 2000 }],
    })).toEqual({ ok: true });
    expect(puedeAnularAbonoConDevoluciones({
      abonos: dosAbonos, abonoAmountMinor: 3000, devoluciones: [{ amountMinor: 2001 }],
    })).toEqual({ ok: false, reason: "devolucion_activa" });
    expect(puedeAnularAbonoConDevoluciones({
      abonos: ABONO_50, abonoAmountMinor: 5000, devoluciones: SIN_DEVOLUCIONES,
    })).toEqual({ ok: true });
  });
});

describe("109 — fecha, importes exactos, validación Zod y permisos provisionales", () => {
  it("valida la fecha con la tolerancia de reloj y contra la creación del pedido", () => {
    expect(revisarFechaDeDevolucion({ paidAt: AHORA, pedidoCreadoEn: CREADO, ahora: AHORA })).toEqual({ ok: true });
    expect(revisarFechaDeDevolucion({
      paidAt: new Date(AHORA.getTime() + TOL), pedidoCreadoEn: CREADO, ahora: AHORA,
    })).toEqual({ ok: true });
    expect(revisarFechaDeDevolucion({
      paidAt: new Date(AHORA.getTime() + TOL + 1), pedidoCreadoEn: CREADO, ahora: AHORA,
    })).toEqual({ ok: false, reason: "fecha_futura" });
    expect(revisarFechaDeDevolucion({
      paidAt: new Date(CREADO.getTime() - TOL), pedidoCreadoEn: CREADO, ahora: AHORA,
    })).toEqual({ ok: true });
    expect(revisarFechaDeDevolucion({
      paidAt: new Date(CREADO.getTime() - TOL - 1), pedidoCreadoEn: CREADO, ahora: AHORA,
    })).toEqual({ ok: false, reason: "fecha_anterior_al_pedido" });
    expect(revisarFechaDeDevolucion({
      paidAt: new Date("fecha mala"), pedidoCreadoEn: CREADO, ahora: AHORA,
    })).toEqual({ ok: false, reason: "fecha_invalida" });
  });

  it("parsea importes menores exactos sin interpretar miles", () => {
    expect(importeDeDevolucion("50")).toBe(5000);
    expect(importeDeDevolucion(" 20,5 ")).toBe(2050);
    expect(importeDeDevolucion("0.01")).toBe(1);
    for (const texto of ["", "0", "-0.01", "2.001", "1e3", "1,000.25", "999999999999999999"]) {
      expect(importeDeDevolucion(texto)).toBeNull();
    }
  });

  it("valida altas y anulaciones con Zod estricto", () => {
    const valida = registrarDevolucionSchema.parse({
      amountMinor: 2000,
      method: "efectivo",
      reason: " Producto dañado ",
      reference: " NC-1 ",
      idempotencyKey: "k-1",
    });
    expect(valida).toMatchObject({
      amountMinor: 2000, method: "efectivo", reason: "Producto dañado", reference: "NC-1", idempotencyKey: "k-1",
    });
    expect(registrarDevolucionSchema.safeParse({
      amountMinor: 2000, method: "efectivo", reason: "Motivo", paidAt: new Date().toISOString(),
    }).success).toBe(true);
    for (const malo of [
      { amountMinor: 0, method: "efectivo", reason: "Motivo" },
      { amountMinor: -1, method: "efectivo", reason: "Motivo" },
      { amountMinor: 10.5, method: "efectivo", reason: "Motivo" },
      { amountMinor: Number.MAX_SAFE_INTEGER + 1, method: "efectivo", reason: "Motivo" },
      { amountMinor: "2000", method: "efectivo", reason: "Motivo" },
      { amountMinor: 2000, method: "Efectivo", reason: "Motivo" },
      { amountMinor: 2000, method: "efectivo", reason: " " },
      { amountMinor: 2000, method: "efectivo", reason: "x".repeat(301) },
      { amountMinor: 2000, method: "efectivo", reason: "Motivo", reference: "x".repeat(201) },
      { amountMinor: 2000, method: "efectivo", reason: "Motivo", idempotencyKey: " " },
      { amountMinor: 2000, method: "efectivo", reason: "Motivo", paidAt: "2099-01-01T00:00:00Z" },
      { amountMinor: 2000, method: "efectivo", reason: "Motivo", extra: true },
    ]) {
      expect(registrarDevolucionSchema.safeParse(malo).success).toBe(false);
    }
    expect(anularDevolucionSchema.parse({ reason: " Error de captura ", idempotencyKey: "k-2" }))
      .toEqual({ reason: "Error de captura", idempotencyKey: "k-2" });
    for (const malo of [
      {}, { reason: " " }, { reason: "x".repeat(301) }, { reason: "Motivo", extra: true },
    ]) {
      expect(anularDevolucionSchema.safeParse(malo).success).toBe(false);
    }
  });

  it("permisos iniciales: owner/admin por canConfigure; member y otros no", () => {
    const casos: Array<[string | null | undefined, boolean]> = [
      ["owner", true], ["admin", true], ["member", false], ["supervisor", false], [null, false], [undefined, false],
    ];
    for (const [rol, esperado] of casos) {
      expect(puedeRegistrarDevolucion(rol)).toBe(esperado);
      expect(puedeAnularDevolucion(rol)).toBe(esperado);
    }
  });
});
