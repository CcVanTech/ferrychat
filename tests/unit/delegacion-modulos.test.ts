import { afterEach, describe, expect, it, vi } from "vitest";
import { expandirAlcances, IDS_DE_OPERACION } from "@/lib/permisos/operaciones";

/** 143 — Con un módulo apagado sus operaciones no se ofrecen ni se guardan. */

const st = vi.hoisted(() => ({ agente: true }));
vi.mock("@/server/agent/estado", () => ({
  moduloAgenteActivado: async () => st.agente,
  politicaModuloAgente: async () => ({ activo: st.agente }),
}));

import { alcancesConcedibles, operacionesOfrecibles } from "@/server/permisos/ofrecibles";

const antes = { PEDIDOS: process.env.PEDIDOS, AGENDA: process.env.AGENDA, API_V1: process.env.API_V1 };
afterEach(() => Object.assign(process.env, antes));

function encender(modulos: { pedidos: boolean; agenda: boolean; agente: boolean }) {
  process.env.API_V1 = "on";
  process.env.PEDIDOS = modulos.pedidos ? "on" : "";
  process.env.AGENDA = modulos.agenda ? "on" : "";
  st.agente = modulos.agente;
}
const todo = { pedidos: true, agenda: true, agente: true };

describe.each([
  ["pedidos", /^(catalog|stock|stock_movements|orders|products|promotions)\./],
  ["agenda", /^(bookings|calendar)\./],
  ["agente", /^(agent|ai|knowledge)\./],
] as const)("módulo %s apagado", (modulo, suyas) => {
  it("ni se ofrece ni se guarda, tampoco escondido en un paquete", async () => {
    encender({ ...todo, [modulo]: false });
    const vivas = await operacionesOfrecibles("org_1", IDS_DE_OPERACION);
    expect(vivas.filter((op) => suyas.test(op))).toEqual([]);
    expect(IDS_DE_OPERACION.some((op) => suyas.test(op))).toBe(true);
    const guardado = await alcancesConcedibles("org_1", ["read", "operate", "configure", "catalog_read", "orders_read", ...IDS_DE_OPERACION]);
    expect(expandirAlcances(guardado).filter((op) => suyas.test(op))).toEqual([]);
  });
});

it("con todo encendido los paquetes se guardan con su nombre", async () => {
  encender(todo);
  expect(await alcancesConcedibles("org_1", ["read", "operate"])).toEqual(["read", "operate"]);
});
