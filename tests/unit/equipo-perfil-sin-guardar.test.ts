import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { PersonaPanel } from "@/components/settings/persona-panel";

// Sin DOM no se puede elegir en el selector: se sustituye el valor inicial del perfil elegido.
const prueba = vi.hoisted(() => ({ elegido: null as string | null, sucios: [] as boolean[] }));

vi.mock("react", async (original) => {
  const react = await original<typeof import("react")>();
  return {
    ...react,
    useState: (inicial: unknown) => {
      const valor = typeof inicial === "function" ? (inicial as () => unknown)() : inicial;
      return react.useState(valor === "sistema:vendedor" && prueba.elegido ? prueba.elegido : valor);
    },
  };
});

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }));

vi.mock("@/components/settings/proteccion-cambios", () => ({
  useProteccionCambios: (sucio: boolean) => {
    prueba.sucios.push(sucio);
    return { pendiente: false, seguir() {}, olvidar() {}, descartar() {}, cerrar() {} };
  },
}));

function pintar(elegido: string | null) {
  prueba.elegido = elegido;
  prueba.sucios = [];
  renderToStaticMarkup(createElement(PersonaPanel, {
    miembro: {
      id: "m1", userId: "u1", nombre: "Prueba", correo: "a@ejemplo.test", rolBase: "member",
      esPropietario: false, perfil: { tipo: "sistema", clave: "vendedor" }, version: 1, excepciones: [],
    },
    perfiles: [], otros: [], onQuitada: () => {},
    modulos: {
      agenda: false, atribucion: false, instagram: false, messenger: false, tiktok: false,
      api: false, pedidos: true, campanas: false, agente: "deshabilitado",
    },
    guardia: { current: null }, onCambio: async () => {}, abierto: true,
    onCerrar: () => {}, onSalida: () => {}, retorno: { current: null },
  }));
  return prueba.sucios;
}

/** 123 — Elegir otro perfil y no guardar cuenta como cambio sin guardar. */
describe("perfil sin guardar en el panel de una persona", () => {
  it("activa la protección solo cuando el elegido difiere del guardado", () => {
    expect(pintar(null)).not.toContain(true);
    expect(pintar("sistema:bodega")).toContain(true);
  });
});
