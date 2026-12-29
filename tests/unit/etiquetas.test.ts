import { describe, expect, it } from "vitest";
import {
  ETIQUETAS_POR_HOJA, MARGEN_A4_MM, PAGINA_A4_MM, REJILLAS, ajustesDeFormato, datosDeEtiqueta, fechaParaEtiqueta,
  medidasDeEtiqueta, opcionesPorDefecto, planearHojas, planearTermica, problemasDeEtiqueta, remitenteDeEtiqueta,
  repartirEnHojas, esEtiquetasPorHoja,
} from "@/lib/etiquetas";
import { ajustesPorDefecto, empresaSchema, impresionSchema } from "@/lib/negocio-ajustes";

describe("Rejilla de la hoja A4", () => {
  it("cada densidad es columnas × filas = etiquetas por hoja", () => {
    for (const n of ETIQUETAS_POR_HOJA) expect(REJILLAS[n].columnas * REJILLAS[n].filas).toBe(n);
    expect(ETIQUETAS_POR_HOJA).toEqual([4, 6, 8, 10, 12, 16]);
  });
  it("las celdas caben en la hoja y no son más chicas de 4 × 6 cm", () => {
    for (const n of ETIQUETAS_POR_HOJA) {
      const { ancho, alto } = medidasDeEtiqueta(n);
      const { columnas, filas } = REJILLAS[n];
      expect(ancho * columnas + 2 * MARGEN_A4_MM).toBeCloseTo(PAGINA_A4_MM.ancho, 5);
      expect(alto * filas + 2 * MARGEN_A4_MM).toBeCloseTo(PAGINA_A4_MM.alto, 5);
      expect(ancho).toBeGreaterThanOrEqual(40);
      expect(alto).toBeGreaterThanOrEqual(55);
    }
  });
  it("solo admite las seis densidades", () => {
    expect(esEtiquetasPorHoja(8)).toBe(true);
    expect(esEtiquetasPorHoja(7)).toBe(false);
    expect(esEtiquetasPorHoja("8")).toBe(false);
  });
});

describe("Cuántas hojas salen", () => {
  it("0 etiquetas: ninguna hoja y ningún hueco", () => {
    expect(planearHojas(0, 8)).toEqual({ hojas: 0, porHoja: 8, huecoRestante: 0 });
  });
  it("1 etiqueta: una hoja y el resto en blanco", () => {
    for (const n of ETIQUETAS_POR_HOJA) expect(planearHojas(1, n)).toEqual({ hojas: 1, porHoja: n, huecoRestante: n - 1 });
  });
  it("exactamente N: una hoja llena; N+1: segunda hoja casi vacía", () => {
    for (const n of ETIQUETAS_POR_HOJA) {
      expect(planearHojas(n, n)).toEqual({ hojas: 1, porHoja: n, huecoRestante: 0 });
      expect(planearHojas(n + 1, n)).toEqual({ hojas: 2, porHoja: n, huecoRestante: n - 1 });
    }
  });
  it("ejemplos con la densidad", () => {
    expect(planearHojas(10, 4)).toEqual({ hojas: 3, porHoja: 4, huecoRestante: 2 });
    expect(planearHojas(25, 12)).toEqual({ hojas: 3, porHoja: 12, huecoRestante: 11 });
    expect(planearHojas(17, 16)).toEqual({ hojas: 2, porHoja: 16, huecoRestante: 15 });
  });
  it("entradas absurdas no rompen: negativos y decimales cuentan como 0 o se redondean hacia abajo", () => {
    expect(planearHojas(-3, 8).hojas).toBe(0);
    expect(planearHojas(Number.NaN, 8).hojas).toBe(0);
    expect(planearHojas(8.9, 8)).toEqual({ hojas: 1, porHoja: 8, huecoRestante: 0 });
    expect(() => planearHojas(5, 0)).toThrow(RangeError);
  });
  it("térmica: una por página, sin huecos", () => {
    expect(planearTermica(0)).toEqual({ hojas: 0, porHoja: 1, huecoRestante: 0 });
    expect(planearTermica(5)).toEqual({ hojas: 5, porHoja: 1, huecoRestante: 0 });
  });
  it("repartirEnHojas coincide con el plan", () => {
    const items = Array.from({ length: 11 }, (_, i) => i);
    const hojas = repartirEnHojas(items, 4);
    expect(hojas.map((h) => h.length)).toEqual([4, 4, 3]);
    expect(hojas.length).toBe(planearHojas(11, 4).hojas);
    expect(repartirEnHojas([], 8)).toEqual([]);
  });
});

describe("Formato por defecto (Ajustes › Impresión)", () => {
  it("el valor por defecto es térmica 10×15 y 8 por hoja", () => {
    expect(opcionesPorDefecto(impresionSchema.parse({}))).toEqual({ formato: "termica", porHoja: 8 });
    expect(impresionSchema.parse({}).labelSize).toBe("10x15");
  });
  it("ida y vuelta entre el formato y lo guardado", () => {
    expect(ajustesDeFormato("a4")).toEqual({ labelFormat: "hoja", labelSize: "a4" });
    expect(opcionesPorDefecto({ ...ajustesDeFormato("a4"), labelsPerSheet: 12 })).toEqual({ formato: "a4", porHoja: 12 });
    expect(opcionesPorDefecto({ ...ajustesDeFormato("termica"), labelsPerSheet: 6 }).formato).toBe("termica");
  });
  it("una fila inválida, vacía o ausente da los valores por defecto (safeParse), nunca un error", () => {
    for (const mala of [null, undefined, 5, "texto", [], { labelsPerSheet: 7 }, { labelFormat: "otro" }, { labelSize: 3 }]) {
      const leido = impresionSchema.safeParse(mala ?? {});
      const valor = leido.success ? leido.data : impresionSchema.parse({});
      expect(valor).toEqual(expect.objectContaining({ labelFormat: expect.any(String), labelsPerSheet: expect.any(Number) }));
      expect(esEtiquetasPorHoja(valor.labelsPerSheet)).toBe(true);
    }
    expect(empresaSchema.safeParse({ tradeName: 7 }).success).toBe(false);
    expect(empresaSchema.parse({})).toEqual({ tradeName: "", address: "", senderPhone: "" });
    expect(ajustesPorDefecto().printing.labelsPerSheet).toBe(8);
  });
  it("Empresa no tiene RUC ni cédula (esperan las preguntas 3 y 11 del #14)", () => {
    expect(Object.keys(empresaSchema.shape).sort()).toEqual(["address", "senderPhone", "tradeName"]);
  });
});

describe("Datos obligatorios de la etiqueta", () => {
  const ok = { status: "confirmado", deliveryType: "domicilio", contactName: "Ana Pérez", deliveryAddress: "Av. 9 de Octubre 123" };
  it("un pedido completo no tiene problemas", () => expect(problemasDeEtiqueta(ok)).toEqual([]));
  it("sin dirección se explica cómo corregirlo", () => {
    for (const deliveryAddress of [null, undefined, "", "   \n "]) {
      const [problema, ...resto] = problemasDeEtiqueta({ ...ok, deliveryAddress });
      expect(resto).toEqual([]);
      expect(problema?.codigo).toBe("sin_direccion");
      expect(problema?.mensaje).toMatch(/Entrega/);
    }
  });
  it("sin destinatario también", () => {
    expect(problemasDeEtiqueta({ ...ok, contactName: "  " }).map((p) => p.codigo)).toEqual(["sin_destinatario"]);
    expect(problemasDeEtiqueta({ ...ok, contactName: null, deliveryAddress: "" }).map((p) => p.codigo)).toEqual(["sin_direccion", "sin_destinatario"]);
  });
  it("retiro, borrador, cancelado y entregado no generan etiqueta", () => {
    expect(problemasDeEtiqueta({ ...ok, deliveryType: "retiro" }).map((p) => p.codigo)).toEqual(["no_elegible"]);
    for (const status of ["borrador", "cancelado", "entregado"]) {
      expect(problemasDeEtiqueta({ ...ok, status }).map((p) => p.codigo)).toEqual(["no_elegible"]);
    }
  });
});

describe("Contenido de la etiqueta (128: sin pedirlo, sin cobro ni importes)", () => {
  const remitente = remitenteDeEtiqueta({ tradeName: "", address: "Calle 1", senderPhone: "0991112222" }, "Ferretería El Martillo");
  const datos = datosDeEtiqueta({
    orderId: "ord_abc", folio: "PED-ABC", contactName: " Ana Pérez ", contactPhone: null,
    deliveryAddress: " Av. 9 de Octubre 123\nGuayaquil ", deliveryDate: "2026-12-24", remitente,
    zona: "UTC", ahora: new Date("2026-12-21T12:00:00Z"),
  });
  it("lleva solo destinatario, teléfono, dirección copiada, folio, fecha y remitente", () => {
    expect(datos).toEqual({
      orderId: "ord_abc", folio: "PED-ABC", destinatario: "Ana Pérez", telefono: null,
      direccion: "Av. 9 de Octubre 123\nGuayaquil", fechaEntrega: "24 dic",
      remitente: { nombre: "Ferretería El Martillo", direccion: "Calle 1", telefono: "0991112222" },
    });
  });
  it("el teléfono es opcional (un contacto puede no tenerlo) y el remitente usa el nombre comercial si existe", () => {
    expect(datosDeEtiqueta({ orderId: "o", folio: "PED-O", contactName: "A", contactPhone: "  ", deliveryAddress: "x", deliveryDate: null, remitente }).telefono).toBeNull();
    expect(datosDeEtiqueta({ orderId: "o", folio: "PED-O", contactName: "A", contactPhone: "0990000000", deliveryAddress: "x", deliveryDate: null, remitente }))
      .toMatchObject({ telefono: "0990000000", fechaEntrega: null });
    expect(remitenteDeEtiqueta({ tradeName: " Mi Negocio ", address: "", senderPhone: "" }, "Marca").nombre).toBe("Mi Negocio");
  });
  it("ningún campo, nombre ni texto habla de cobro, saldo, total ni dinero", () => {
    const texto = JSON.stringify(datos);
    expect(Object.keys(datos).join(",")).not.toMatch(/total|saldo|pago|cobr|importe|price|amount|minor|currency/i);
    expect(texto).not.toMatch(/cobrar|al entregar|saldo|total|\$|USD/i);
  });
  it("fechas inválidas no se imprimen; el año se omite si es el actual", () => {
    expect(fechaParaEtiqueta("2026-02-30")).toBeNull();
    expect(fechaParaEtiqueta(null)).toBeNull();
    expect(fechaParaEtiqueta("2026-01-05", { zona: "UTC", hoy: "2026-12-21" })).toBe("5 ene");
    expect(fechaParaEtiqueta("2026-01-05", { zona: "UTC", hoy: "2027-01-01" })).toBe("5 ene, 2026");
  });
});
