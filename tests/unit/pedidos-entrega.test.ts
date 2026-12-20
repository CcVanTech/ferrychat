import { describe, expect, it } from "vitest";
import {
  esFechaValida, etiquetaDeFecha, fechaDeHoy, fechaDeManana, fechaDeOpcion, fechaLocalISO, nombreDeDireccion,
  opcionDeFecha, resumenDeEntrega, textoDeDireccion,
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
    expect(fechaLocalISO(new Date(2028, 1, 28), 1)).toBe("2028-02-29"); // bisiesto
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
    expect(etiquetaDeFecha("2027-03-10", AHORA)).toBe("10 mar 2027");
    expect(etiquetaDeFecha(null, AHORA)).toBe("Sin fecha");
  });
  it("resumen plegado: tipo, fecha y alias", () => {
    expect(resumenDeEntrega({ tipo: "domicilio", fecha: "2027-01-01", alias: "Casa", ahora: AHORA })).toBe("A domicilio · Mañana · Casa");
    expect(resumenDeEntrega({ tipo: "retiro", fecha: "2026-12-31", alias: "Casa", ahora: AHORA })).toBe("Retiro · Hoy");
    expect(resumenDeEntrega({ tipo: "domicilio", fecha: null, alias: null, ahora: AHORA })).toBe("A domicilio");
  });
});
