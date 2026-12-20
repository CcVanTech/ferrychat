import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { camposEditables, camposNoPermitidos, esSoloLectura } from "@/lib/pedidos-edicion";
import { patchPedidoSchema } from "@/server/orders/pedido-patch";
import { apiError } from "@/lib/api";

describe("pedidos-edicion: estado → campos editables", () => {
  it("borrador edita todo", () => {
    expect([...camposEditables("borrador")].sort()).toEqual(["deliveryAddress", "deliveryAddressId", "deliveryDate", "deliveryType", "lines", "note"]);
  });
  it("confirmado y preparando: dirección, fecha de entrega y nota (tipo no)", () => {
    for (const e of ["confirmado", "preparando"] as const) {
      expect([...camposEditables(e)].sort()).toEqual(["deliveryAddress", "deliveryAddressId", "deliveryDate", "note"]);
      expect(camposNoPermitidos(e, ["deliveryType", "lines", "note"])).toEqual(["deliveryType", "lines"]);
    }
  });
  it("entregado y cancelado son de solo lectura", () => {
    for (const e of ["entregado", "cancelado"] as const) {
      expect(esSoloLectura(e)).toBe(true);
      expect(camposNoPermitidos(e, ["note"])).toEqual(["note"]);
    }
    expect(esSoloLectura("borrador")).toBe(false);
  });
});

describe("PATCH /api/orders/[id]: zod", () => {
  it("acepta cada campo y nulos para limpiar", () => {
    expect(patchPedidoSchema.safeParse({ deliveryType: "domicilio", deliveryAddress: " Calle 1 " }).success).toBe(true);
    expect(patchPedidoSchema.safeParse({ note: null, deliveryAddress: null }).success).toBe(true);
    expect(patchPedidoSchema.safeParse({ lines: [{ inventoryItemId: "sku_1", quantity: 2 }] }).success).toBe(true);
  });
  it("087: fecha AAAA-MM-DD real o null, y dirección guardada", () => {
    expect(patchPedidoSchema.safeParse({ deliveryDate: "2026-12-24" }).success).toBe(true);
    expect(patchPedidoSchema.safeParse({ deliveryDate: null }).success).toBe(true);
    expect(patchPedidoSchema.safeParse({ deliveryAddressId: "cad_1" }).success).toBe(true);
    for (const mala of ["2026-02-30", "24/12/2026", "mañana", "2026-13-01", ""]) {
      expect(patchPedidoSchema.safeParse({ deliveryDate: mala }).success).toBe(false);
    }
  });
  it("rechaza vacío, llaves extra, tipo inválido, nota larga y líneas inválidas", () => {
    expect(patchPedidoSchema.safeParse({}).success).toBe(false);
    expect(patchPedidoSchema.safeParse({ status: "entregado" }).success).toBe(false);
    expect(patchPedidoSchema.safeParse({ deliveryType: "llevar" }).success).toBe(false);
    expect(patchPedidoSchema.safeParse({ note: "x".repeat(501) }).success).toBe(false);
    expect(patchPedidoSchema.safeParse({ note: "x".repeat(500) }).success).toBe(true);
    expect(patchPedidoSchema.safeParse({ lines: [] }).success).toBe(false);
    expect(patchPedidoSchema.safeParse({ lines: [{ inventoryItemId: "a", quantity: 0 }] }).success).toBe(false);
    expect(patchPedidoSchema.safeParse({ lines: [{ inventoryItemId: "a", quantity: 1, x: 1 }] }).success).toBe(false);
  });
});

describe("apiError aditivo", () => {
  it("sin details el cuerpo es el de siempre; con details añade la llave", async () => {
    expect(await apiError(409, "c", "m").json()).toEqual({ error: { code: "c", message: "m" } });
    const r = apiError(409, "c", "m", { items: [{ sku: "A" }] });
    expect(r.status).toBe(409);
    expect(await r.json()).toEqual({ error: { code: "c", message: "m", details: { items: [{ sku: "A" }] } } });
  });
});

describe("guardarraíl: editOrder y su evento van con scoped y organization_id", () => {
  const src = readFileSync(path.resolve(import.meta.dirname, "..", "..", "src/server/orders/service.ts"), "utf8");
  const cuerpo = src.slice(src.indexOf("export async function editOrder"), src.indexOf("export async function transitionOrder"));
  it("bloquea la fila y filtra toda consulta por organización", () => {
    expect(cuerpo).toContain('.for("update")');
    const consultas = cuerpo.match(/\.(select|update|delete)\(/g)?.length ?? 0;
    const alcance = cuerpo.match(/scoped\(/g)?.length ?? 0;
    expect(consultas).toBeGreaterThan(0);
    expect(alcance).toBeGreaterThanOrEqual(consultas);
  });
  it("el evento guarda organizationId y nunca el texto de dirección o nota", () => {
    const insert = cuerpo.slice(cuerpo.indexOf("orderChangeEvent).values"));
    expect(insert).toContain("organizationId: input.organizationId");
    expect(insert).not.toMatch(/deliveryAddress|note\b/);
    const schemaSrc = readFileSync(path.resolve(import.meta.dirname, "..", "..", "src/lib/db/schema.ts"), "utf8");
    const tabla = schemaSrc.slice(schemaSrc.indexOf("export const orderChangeEvent"));
    expect(tabla.slice(0, tabla.indexOf("\n);"))).not.toMatch(/address|note|text\("(old|new|value)/i);
  });
});
