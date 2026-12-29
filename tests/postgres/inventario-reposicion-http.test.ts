import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/inventory/[id]/restock/route";
import { requireSession } from "@/lib/auth/session";
import { schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { usarPostgresDePedidos } from "./fixture-pedidos";

// Igual que en el panel de pedidos: solo se sustituye la sesión de Next.
vi.mock("@/lib/auth/session", () => ({
  requireSession: vi.fn(),
  UnauthorizedError: class UnauthorizedError extends Error {},
}));

const { db, organizacion, usuario } = usarPostgresDePedidos();
let organizationId: string;
let userId: string;
const plan = { modo: "planificar", fecha: "2028-02-29" };
const llegada = { modo: "llegada", fecha: "2028-03-02", cantidad: 5, idempotencyKey: "qa-restock-1" };

beforeEach(async () => {
  organizationId = await organizacion();
  userId = await usuario();
  vi.mocked(requireSession).mockResolvedValue({ organizationId, userId, role: "member" });
});

async function articulo(org = organizationId) {
  const id = newId("inventoryItem");
  await db().insert(schema.inventoryItem).values({
    id, organizationId: org, sku: id, name: "Artículo QA", unit: "pieza", priceMinor: 500, stock: 2,
  });
  return id;
}

function reponer(id: string, datos: object) {
  return POST(new Request(`http://localhost/api/inventory/${id}/restock`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(datos),
  }), { params: Promise.resolve({ id }) });
}

async function error(respuesta: Response, estado: number, codigo: string) {
  expect(respuesta.status).toBe(estado);
  const { error } = await respuesta.json();
  expect(error.code).toBe(codigo);
  return error.message;
}

async function estadoArticulo(id: string) {
  const tabla = schema.inventoryItem;
  const [fila] = await db().select({ stock: tabla.stock, fecha: tabla.restockDate })
    .from(tabla).where(eq(tabla.id, id));
  return fila;
}

function movimientos(id: string) {
  const tabla = schema.inventoryMovement;
  return db().select().from(tabla).where(eq(tabla.inventoryItemId, id));
}

describe("POST de reposición · ruta y Postgres", () => {
  it("responde 404 si PEDIDOS está apagada, sin tocar inventario", async () => {
    const id = await articulo();
    vi.stubEnv("PEDIDOS", "off");
    try {
      expect((await reponer(id, llegada)).status).toBe(404);
    } finally {
      vi.stubEnv("PEDIDOS", "on");
    }
    expect(await estadoArticulo(id)).toEqual({ stock: 2, fecha: null });
    expect(await movimientos(id)).toEqual([]);
  });

  it("responde 422 por una fecha o cantidad inválida sin tocar inventario", async () => {
    const id = await articulo();
    expect(await error(await reponer(id, { ...plan, fecha: "2028-02-30" }), 422, "invalid_body"))
      .toMatch(/fecha de reposición válida/);
    expect(await error(await reponer(id, { ...llegada, cantidad: 0 }), 422, "invalid_body"))
      .toMatch(/cantidad debe ser mayor que cero/);
    expect(await estadoArticulo(id)).toEqual({ stock: 2, fecha: null });
    expect(await movimientos(id)).toEqual([]);
  });

  it("no revela ni modifica un artículo ajeno y lo trata como uno inexistente", async () => {
    const ajeno = await articulo(await organizacion());
    for (const id of [ajeno, newId("inventoryItem")]) {
      await error(await reponer(id, plan), 404, "not_found");
      await error(await reponer(id, llegada), 409, "reposicion_no_aplicada");
    }
    expect(await estadoArticulo(ajeno)).toEqual({ stock: 2, fecha: null });
    expect(await movimientos(ajeno)).toEqual([]);
  });

  it("permite planificar y registrar una llegada como miembro no administrador", async () => {
    const id = await articulo();
    const planificado = await reponer(id, plan);
    expect(planificado.status).toBe(200);
    expect(await estadoArticulo(id)).toEqual({ stock: 2, fecha: plan.fecha });
    expect(await movimientos(id)).toEqual([]);

    const recibido = await reponer(id, llegada);
    expect(recibido.status).toBe(200);
    expect(await recibido.json()).toEqual({ ok: true });
    expect(await estadoArticulo(id)).toEqual({ stock: 7, fecha: llegada.fecha });
    expect(await movimientos(id)).toMatchObject([{
      organizationId, actorUserId: userId, kind: "ajuste", quantityDelta: 5, stockAfter: 7,
    }]);
  });
});
