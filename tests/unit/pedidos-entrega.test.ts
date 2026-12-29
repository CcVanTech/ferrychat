import { describe, expect, it } from "vitest";
import {
  claveDeDireccion, direccionCambio, fragmentoDeDireccion, opcionDireccionMarcada, type EleccionDireccion,
  esFechaValida, etiquetaDeFecha, fechaDeHoy, fechaDeManana, fechaDeOpcion, fechaLocalISO, lineaDeTextoDeDireccion, nombreDeDireccion,
  opcionDeFecha, resumenDeEntrega, resumenEntregaPedido, textoDeDireccion,
} from "@/lib/pedidos-entrega";

// Reloj fijo: 31 de diciembre de 2026, 23:30 hora local → «mañana» cruza de año.
const AHORA = new Date(2026, 11, 31, 23, 30);

describe("087 texto de la dirección copiada al pedido", () => {
  it("orden fijo: calle, sector, ciudad, referencia (una línea por dato)", () => {
    expect(textoDeDireccion({ street: "Av. 9 de Octubre 123", sector: "Centro", city: "Guayaquil", reference: "Junto a la farmacia" }))
      .toBe("Av. 9 de Octubre 123\nCentro\nGuayaquil\nJunto a la farmacia");
  });
  it("omite los vacíos y recorta espacios; el alias no se copia", () => {
    expect(textoDeDireccion({ street: " Calle 5 ", sector: null, city: "  ", reference: "Portón azul" })).toBe("Calle 5\nPortón azul");
    expect(textoDeDireccion({ street: "Calle 5", sector: null, city: null, reference: null })).toBe("Calle 5");
  });
  it("el nombre corto es el alias o, sin él, la calle", () => {
    expect(nombreDeDireccion({ label: "Casa", street: "Calle 5" })).toBe("Casa");
    expect(nombreDeDireccion({ label: " ", street: "Calle 5" })).toBe("Calle 5");
    expect(nombreDeDireccion({ label: null, street: "Calle 5" })).toBe("Calle 5");
  });
});

describe("087 fechas Hoy / Mañana / Otra con reloj fijo", () => {
  it("Hoy y Mañana salen del reloj local, incluso cruzando de año", () => {
    expect(fechaDeHoy(AHORA)).toBe("2026-12-31");
    expect(fechaDeManana(AHORA)).toBe("2027-01-01");
    expect(fechaLocalISO(new Date("2028-02-28T12:00:00Z"), 1, "UTC")).toBe("2028-02-29"); // bisiesto
  });
  it("opción de una fecha guardada", () => {
    expect(opcionDeFecha("2026-12-31", AHORA)).toBe("hoy");
    expect(opcionDeFecha("2027-01-01", AHORA)).toBe("manana");
    expect(opcionDeFecha("2027-03-10", AHORA)).toBe("otra");
    expect(opcionDeFecha(null, AHORA)).toBeNull();
  });
  it("fecha de una opción; «otra» exige una fecha real elegida", () => {
    expect(fechaDeOpcion("hoy", AHORA, null)).toBe("2026-12-31");
    expect(fechaDeOpcion("manana", AHORA, null)).toBe("2027-01-01");
    expect(fechaDeOpcion("otra", AHORA, "2027-03-10")).toBe("2027-03-10");
    expect(fechaDeOpcion("otra", AHORA, null)).toBeNull();
    expect(fechaDeOpcion("otra", AHORA, "2027-02-30")).toBeNull();
  });
  it("valida AAAA-MM-DD reales", () => {
    expect(esFechaValida("2028-02-29")).toBe(true);
    for (const mala of ["2027-02-29", "2026-00-10", "26-12-01", "2026-12-1", "", "hoy"]) expect(esFechaValida(mala)).toBe(false);
  });
  it("etiquetas legibles", () => {
    expect(etiquetaDeFecha("2026-12-31", AHORA)).toBe("Hoy");
    expect(etiquetaDeFecha("2027-01-01", AHORA)).toBe("Mañana");
    expect(etiquetaDeFecha("2026-12-24", AHORA)).toBe("24 dic");
    expect(etiquetaDeFecha("2027-03-10", AHORA)).toBe("10 mar, 2027");
    expect(etiquetaDeFecha(null, AHORA)).toBe("Sin fecha");
  });
  it("resumen plegado: tipo, fecha y alias", () => {
    expect(resumenDeEntrega({ tipo: "domicilio", fecha: "2027-01-01", alias: "Casa", ahora: AHORA })).toBe("A domicilio · Mañana · Casa");
    expect(resumenDeEntrega({ tipo: "retiro", fecha: "2026-12-31", alias: "Casa", ahora: AHORA })).toBe("Retiro · Hoy");
    expect(resumenDeEntrega({ tipo: "domicilio", fecha: null, alias: null, ahora: AHORA })).toBe("A domicilio");
  });
});

describe("resumen compacto de entrega para la pestaña Pedido", () => {
  it("domicilio con dirección en una línea, fecha amigable y etiqueta", () => {
    expect(resumenEntregaPedido({
      tipo: "domicilio", fecha: "2026-12-24", direccion: "Av. 9 de Octubre 123\nCentro\nGuayaquil\n", ahora: AHORA,
    })).toEqual({
      tipo: "domicilio", etiquetaTipo: "A domicilio", etiquetaFecha: "24 dic",
      direccion: "Av. 9 de Octubre 123, Centro, Guayaquil", faltaDireccion: false,
    });
    expect(lineaDeTextoDeDireccion("  Calle 5 \n\n Portón azul ")).toBe("Calle 5, Portón azul");
  });
  it("Hoy, Mañana y sin fecha", () => {
    expect(resumenEntregaPedido({ tipo: "domicilio", fecha: "2026-12-31", direccion: "Calle 1", ahora: AHORA }).etiquetaFecha).toBe("Hoy");
    expect(resumenEntregaPedido({ tipo: "domicilio", fecha: "2027-01-01", direccion: "Calle 1", ahora: AHORA }).etiquetaFecha).toBe("Mañana");
    expect(resumenEntregaPedido({ tipo: "domicilio", fecha: null, direccion: "Calle 1", ahora: AHORA }).etiquetaFecha).toBe("Sin fecha");
  });
  it("domicilio sin dirección marca faltaDireccion (tono ámbar)", () => {
    const r = resumenEntregaPedido({ tipo: "domicilio", fecha: "2026-12-24", direccion: "   \n ", ahora: AHORA });
    expect(r.direccion).toBe("");
    expect(r.faltaDireccion).toBe(true);
  });
  it("retiro no muestra dirección aunque haya texto local y nunca falta dirección", () => {
    const r = resumenEntregaPedido({ tipo: "retiro", fecha: "2026-12-31", direccion: "Calle vieja\nCentro", ahora: AHORA });
    expect(r).toEqual({
      tipo: "retiro", etiquetaTipo: "Retiro en tienda", etiquetaFecha: "Hoy", direccion: "", faltaDireccion: false,
    });
  });
  it("la fecha del resumen respeta la zona del negocio", () => {
    // 2027-01-01T03:00Z: en CDMX aún es 31 dic 2026; en UTC ya es 1 ene 2027.
    const instante = new Date("2027-01-01T03:00:00Z");
    expect(resumenEntregaPedido({ tipo: "domicilio", fecha: "2027-01-01", direccion: "Calle 1", ahora: instante, zona: "America/Mexico_City" }).etiquetaFecha).toBe("Mañana");
    expect(resumenEntregaPedido({ tipo: "domicilio", fecha: "2027-01-01", direccion: "Calle 1", ahora: instante, zona: "UTC" }).etiquetaFecha).toBe("Hoy");
  });
});

describe("087 el detalle muestra la copia del pedido, no la dirección viva (P1-02)", () => {
  // El pedido guardó «Av. 9 de Octubre 123» y después se editó la guardada a «Calle renovada 99».
  const base: EleccionDireccion = {
    copiaPedido: "Av. 9 de Octubre 123\nCentro", textoEfectivo: "Av. 9 de Octubre 123\nCentro", direccionId: null, nueva: null,
  };

  it("al reabrir no hay elección explícita: se marca la copia y no hay cambio ni PATCH", () => {
    expect(opcionDireccionMarcada(base)).toEqual({ tipo: "copia" });
    expect(direccionCambio(base)).toBe(false);
    expect(fragmentoDeDireccion(base)).toEqual({});
  });
  it("elegir una guardada (aunque sea el mismo id de antes) va por id: el servidor copia el texto actual", () => {
    const eleccion = { ...base, direccionId: "cad_1", textoEfectivo: "Calle renovada 99" };
    expect(opcionDireccionMarcada(eleccion)).toEqual({ tipo: "guardada", id: "cad_1" });
    expect(direccionCambio(eleccion)).toBe(true);
    expect(fragmentoDeDireccion(eleccion)).toEqual({ deliveryAddressId: "cad_1" });
  });
  it("volver a la copia anula la elección", () => {
    const vuelta = { ...base, direccionId: null };
    expect(direccionCambio(vuelta)).toBe(false);
  });
  it("una dirección nueva sin guardar va como texto; guardada, por su id", () => {
    const nueva = { label: "", street: "Solo hoy 5", city: "", sector: "", reference: "", guardar: false };
    const e = { ...base, nueva, textoEfectivo: "Solo hoy 5" };
    expect(opcionDireccionMarcada(e)).toEqual({ tipo: "formulario" });
    expect(fragmentoDeDireccion(e)).toEqual({ deliveryAddress: "Solo hoy 5" });
    expect(fragmentoDeDireccion({ ...e, nueva: { ...nueva, guardar: true } }, "cad_7")).toEqual({ deliveryAddressId: "cad_7" });
  });
  it("un pedido que pasa de retiro a domicilio sin copia ni elección no marca nada", () => {
    expect(opcionDireccionMarcada({ direccionId: null, nueva: null, textoEfectivo: "" })).toEqual({ tipo: "ninguna" });
  });
});

describe("087 reconocer la misma dirección (alta idempotente)", () => {
  it("ignora mayúsculas, espacios sobrantes y el alias", () => {
    const a = claveDeDireccion({ street: "Av. 9 de Octubre 123", city: "Guayaquil", sector: "Centro", reference: "Portón azul" });
    expect(claveDeDireccion({ street: "  av.  9 DE octubre 123 ", city: "guayaquil ", sector: " CENTRO", reference: "portón   azul" })).toBe(a);
    expect(claveDeDireccion({ street: "Av. 9 de Octubre 123", city: null, sector: "Centro", reference: "Portón azul" })).not.toBe(a);
    expect(claveDeDireccion({ street: "Av. 9 de Octubre 124", city: "Guayaquil", sector: "Centro", reference: "Portón azul" })).not.toBe(a);
  });
  it("vacío y null son lo mismo", () => {
    expect(claveDeDireccion({ street: "x", city: "", sector: null })).toBe(claveDeDireccion({ street: "x" }));
  });
});
