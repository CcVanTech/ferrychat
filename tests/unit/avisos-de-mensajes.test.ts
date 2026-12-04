import { describe, expect, it } from "vitest";
import { tituloConNoLeidos } from "@/components/avisos-de-mensajes";

/** 045 — El contador de la pestaña, como «(3) WhatsApp». */
describe("tituloConNoLeidos", () => {
  it("antepone los chats sin leer", () => {
    expect(tituloConNoLeidos("FerryChat — CRM", 3)).toBe("(3) FerryChat — CRM");
  });
  it("sin pendientes deja el título limpio", () => {
    expect(tituloConNoLeidos("(3) FerryChat — CRM", 0)).toBe("FerryChat — CRM");
  });
  it("no apila contadores al actualizar", () => {
    expect(tituloConNoLeidos("(3) FerryChat — CRM", 5)).toBe("(5) FerryChat — CRM");
  });
  it("más de 99 se muestra como 99+", () => {
    expect(tituloConNoLeidos("FerryChat", 140)).toBe("(99+) FerryChat");
    expect(tituloConNoLeidos("(99+) FerryChat", 2)).toBe("(2) FerryChat");
  });
});
