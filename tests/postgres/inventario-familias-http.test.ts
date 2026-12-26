import { eq } from "drizzle-orm";
import postgres from "postgres";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/inventory/families/route";
import { DELETE, PATCH } from "@/app/api/inventory/families/[id]/route";
import { POST as alta } from "@/app/api/inventory/route";
import { PATCH as editar } from "@/app/api/inventory/[id]/route";
import { requireSession } from "@/lib/auth/session";
import { schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { indexarFamilias } from "@/lib/familias";
import { aplicarImportacion, exportarCatalogoCsv } from "@/server/orders/inventario-csv";
import { usarPostgresDePedidos } from "./fixture-pedidos";

vi.mock("@/lib/auth/session", () => ({
  requireSession: vi.fn(),
  UnauthorizedError: class UnauthorizedError extends Error {},
}));

const { db, organizacion, usuario } = usarPostgresDePedidos();
let organizationId: string;
let userId: string;
const base = "http://localhost/api/inventory";
const peticion = (method: string, datos: object) => new Request(base, {
  method, headers: { "content-type": "application/json" }, body: JSON.stringify(datos),
});
const contexto = (id: string) => ({ params: Promise.resolve({ id }) });
const rol = (role: string) => vi.mocked(requireSession).mockResolvedValue({ organizationId, userId, role });
const mover = (id: string, parentId: string | null) => PATCH(peticion("PATCH", { parentId }), contexto(id));
const borrar = (id: string, datos: object) => DELETE(peticion("DELETE", datos), contexto(id));
const asignar = (id: string, familyId: string | null) => editar(peticion("PATCH", { familyId }), contexto(id));

beforeEach(async () => {
  organizationId = await organizacion();
  userId = await usuario();
  rol("owner");
});

async function nueva(name: string, parentId: string | null = null): Promise<string> {
  const r = await POST(peticion("POST", { name, parentId }));
  expect(r.status).toBe(201);
  return (await r.json()).family.id;
}

async function articulo(familyId: string | null): Promise<string> {
  const r = await alta(peticion("POST", { familyId, sku: newId("inventoryItem"), name: "Artículo QA", stock: 7, priceMinor: 500, unit: "pieza" }));
  expect(r.status).toBe(201);
  const { item } = await r.json();
  expect(item.familyId).toBe(familyId);
  return item.id;
}

async function fila(id: string) {
  return (await db().select().from(schema.inventoryItem).where(eq(schema.inventoryItem.id, id)))[0]!;
}

async function filaFamilia(id: string) {
  return (await db().select().from(schema.inventoryFamily).where(eq(schema.inventoryFamily.id, id)))[0]!;
}

async function esperado(r: Response, status: number, code: string) {
  expect(r.status).toBe(status);
  expect(await r.json()).toMatchObject({ error: { code } });
}

describe("Familias y asignaciones · rutas y PG16", () => {
  it("construye 5 niveles, permite mover a raíz y a un nodo profundo, rechaza ciclos y normaliza por hermanos", async () => {
    const a = await nueva("Herramientas");
    const b = await nueva("Árbol   uno", a);
    const c = await nueva("C", b);
    const d = await nueva("D", c);
    const e = await nueva("E", d);
    await esperado(await POST(peticion("POST", { name: "No\0válida", parentId: a })), 422, "invalid_body");
    await esperado(await POST(peticion("POST", { name: " ARBOL uno ", parentId: a })), 409, "familia_existe");
    const otra = await nueva("Arbol uno");
    await esperado(await mover(otra, a), 409, "familia_existe");
    await esperado(await mover(a, e), 422, "ciclo");
    await esperado(await mover(a, a), 422, "ciclo");
    expect((await mover(otra, e)).status).toBe(200);
    let indice = indexarFamilias((await (await GET()).json()).families);
    expect(indice.ruta(otra).map((f) => f.id)).toEqual([a, b, c, d, e, otra]);
    expect((await mover(b, null)).status).toBe(200);
    indice = indexarFamilias((await (await GET()).json()).families);
    expect(indice.ruta(otra).map((f) => f.id)).toEqual([b, c, d, e, otra]);
  });

  it("roles, bandera antes de auth, omisión conserva, null quita y membresía permite asignar un nodo intermedio", async () => {
    const a = await nueva("Catálogo");
    await nueva("Subfamilia", a);
    rol("member");
    const id = await articulo(a);
    await esperado(await POST(peticion("POST", { name: "No puedo" })), 403, "forbidden");
    await esperado(await mover(a, null), 403, "forbidden");
    await esperado(await borrar(a, { moveTo: null, familyCount: 2, itemCount: 1 }), 403, "forbidden");
    await esperado(await editar(peticion("PATCH", { familyId: null, active: false }), contexto(id)), 403, "forbidden");
    expect((await editar(peticion("PATCH", { name: "Actualizado" }), contexto(id))).status).toBe(200);
    expect((await fila(id)).familyId).toBe(a);
    expect((await asignar(id, null)).status).toBe(200);
    expect((await fila(id)).familyId).toBeNull();
    expect((await asignar(id, a)).status).toBe(200);
    expect((await GET()).status).toBe(200);
    vi.mocked(requireSession).mockClear();
    vi.stubEnv("PEDIDOS", "off");
    try {
      for (const r of [await GET(), await POST(peticion("POST", {})), await mover(a, null), await borrar(a, {})]) {
        expect(r.status).toBe(404);
      }
      expect(requireSession).not.toHaveBeenCalled();
    } finally {
      vi.stubEnv("PEDIDOS", "on");
    }
    rol("admin");
    expect(await nueva("Permitida a administración")).toBeTruthy();
  });

  it("bloquea destinos ajenos en servicio y en ambas FK, y no revela el árbol de otro negocio", async () => {
    const a = await nueva("Local");
    const id = await articulo(a);
    const otroOrg = await organizacion();
    const ajena = newId("inventoryFamily");
    await db().insert(schema.inventoryFamily).values({ id: ajena, organizationId: otroOrg, name: "Ajena", nameKey: "ajena" });
    await esperado(await mover(a, ajena), 422, "padre_invalido");
    await esperado(await mover(ajena, null), 404, "not_found");
    await esperado(await asignar(id, ajena), 422, "familia_invalida");
    await esperado(await borrar(a, { moveTo: ajena, familyCount: 1, itemCount: 1 }), 422, "destino_invalido");
    const comprobarFk = (cause: string) => ({ cause: { code: "23503", constraint_name: cause } });
    await expect(db().update(schema.inventoryFamily).set({ parentId: ajena }).where(eq(schema.inventoryFamily.id, a)))
      .rejects.toMatchObject(comprobarFk("inventory_family_parent_fk"));
    await expect(db().update(schema.inventoryItem).set({ familyId: ajena }).where(eq(schema.inventoryItem.id, id)))
      .rejects.toMatchObject(comprobarFk("inventory_item_family_fk"));
    expect((await (await GET()).json()).families.map((f: { id: string }) => f.id)).toEqual([a]);
  });

  it("exige conteos actuales y destino explícito; traslada activos e inactivos sin afectar existencia, historial ni CSV", async () => {
    const a = await nueva("Rama");
    const b = await nueva("Hoja", a);
    const destino = await nueva("Destino");
    const directo = await articulo(a);
    const inactivo = await articulo(b);
    expect((await editar(peticion("PATCH", { active: false }), contexto(inactivo))).status).toBe(200);
    await esperado(await borrar(a, { familyCount: 2, itemCount: 2 }), 422, "invalid_body");
    await esperado(await borrar(a, { moveTo: b, familyCount: 2, itemCount: 2 }), 422, "destino_invalido");
    const r = await borrar(a, { moveTo: destino, familyCount: 2, itemCount: 1 });
    expect(r.status).toBe(409);
    expect(await r.json()).toMatchObject({ error: { code: "conteo_cambio", details: { familyCount: 2, itemCount: 2 } } });
    const borrada = await borrar(a, { moveTo: destino, familyCount: 2, itemCount: 2 });
    expect(borrada.status).toBe(200);
    expect(await borrada.json()).toEqual({ deleted: true, moved: 2 });
    expect(await fila(directo)).toMatchObject({ stock: 7, familyId: destino, active: true });
    expect(await fila(inactivo)).toMatchObject({ stock: 7, familyId: destino, active: false });
    const csv = await exportarCatalogoCsv(organizationId);
    expect(csv.split("\n")[0]).not.toMatch(/famil/i);
    const importada = await aplicarImportacion({ organizationId, actorUserId: userId, csv: csv.replaceAll("Artículo QA", "Reimportado"), actualizarExistentes: true });
    expect(importada.ok).toBe(true);
    expect(await fila(directo)).toMatchObject({ name: "Reimportado", familyId: destino });
    expect(await db().select().from(schema.inventoryMovement).where(eq(schema.inventoryMovement.inventoryItemId, inactivo)))
      .toMatchObject([{ stockAfter: 7, quantityDelta: 7 }]);
    expect((await borrar(destino, { moveTo: null, familyCount: 1, itemCount: 2 })).status).toBe(200);
    expect((await fila(inactivo)).familyId).toBeNull();
  });

  it("096 — guarda ícono de lista o emoji, distingue omitido de null y rechaza valores arbitrarios", async () => {
    const raiz = await POST(peticion("POST", { name: "Con ícono", icon: "hammer" }));
    expect(raiz.status).toBe(201);
    const { family: creada } = await raiz.json();
    expect(creada).toMatchObject({ name: "Con ícono", parentId: null, icon: "hammer" });
    expect((await filaFamilia(creada.id)).icon).toBe("hammer");

    const sub = await POST(peticion("POST", { name: "Sub con emoji", parentId: creada.id, icon: "👍🏽" }));
    expect(sub.status).toBe(201);
    const { family: subfamilia } = await sub.json();
    expect(subfamilia).toMatchObject({ parentId: creada.id, icon: "👍🏽" });
    expect((await filaFamilia(subfamilia.id)).icon).toBe("👍🏽");

    const listado = await (await GET()).json();
    expect(listado.families.find((f: { id: string }) => f.id === creada.id)).toMatchObject({ icon: "hammer" });
    expect(listado.families.find((f: { id: string }) => f.id === subfamilia.id)).toMatchObject({ icon: "👍🏽" });

    // PATCH sin `icon` conserva el actual; cambiarlo y quitarlo con null lo actualiza.
    expect((await PATCH(peticion("PATCH", { name: "Con ícono renombrada" }), contexto(creada.id))).status).toBe(200);
    expect((await filaFamilia(creada.id)).icon).toBe("hammer");
    const aEmoji = await PATCH(peticion("PATCH", { icon: "❤️‍🔥" }), contexto(creada.id));
    expect(aEmoji.status).toBe(200);
    expect((await aEmoji.json()).family.icon).toBe("❤️‍🔥");
    expect((await filaFamilia(creada.id)).icon).toBe("❤️‍🔥");
    const quitar = await PATCH(peticion("PATCH", { icon: null }), contexto(creada.id));
    expect(quitar.status).toBe(200);
    expect((await quitar.json()).family.icon).toBeNull();
    expect((await filaFamilia(creada.id)).icon).toBeNull();

    // Variantes válidas de un grapheme completo.
    for (const emoji of ["👍🏽", "👨‍👩‍👧‍👦", "🏳️‍🌈", "🇲🇽", "1️⃣", "❤️"]) {
      const r = await PATCH(peticion("PATCH", { icon: emoji }), contexto(subfamilia.id));
      expect(r.status, emoji).toBe(200);
      expect((await filaFamilia(subfamilia.id)).icon, emoji).toBe(emoji);
    }

    // Valores arbitrarios: claves desconocidas, HTML, URL, varios emojis, texto y controles.
    for (const icon of [
      "no-existe", "Hammer", "<svg onload=alert(1)>", "https://example.com/icono.png",
      "data:image/png;base64,AAAA", "javascript:alert(1)", "👍👍", "😀abc", " ", "\u0000", 42, true,
    ]) {
      const alta = await POST(peticion("POST", { name: "Inválida", icon }));
      await esperado(alta, 422, "invalid_body");
      const edicion = await PATCH(peticion("PATCH", { icon }), contexto(creada.id));
      await esperado(edicion, 422, "invalid_body");
    }
    // Nada inválido quedó guardado y un body vacío sigue siendo inválido.
    expect((await filaFamilia(creada.id)).icon).toBeNull();
    expect((await filaFamilia(subfamilia.id)).icon).toBe("❤️");
    await esperado(await PATCH(peticion("PATCH", {}), contexto(creada.id)), 422, "invalid_body");
  });

  it("serializa altas equivalentes y movimientos que juntos formarían un ciclo", async () => {
    const iguales = await Promise.all([
      POST(peticion("POST", { name: "Raíz   QA" })),
      POST(peticion("POST", { name: "raiz qa" })),
    ]);
    expect(iguales.map((r) => r.status).sort()).toEqual([201, 409]);
    const a = await nueva("A");
    const b = await nueva("B");
    const movimientos = await Promise.all([mover(a, b), mover(b, a)]);
    expect(movimientos.map((r) => r.status).sort()).toEqual([200, 422]);
  });

  it("una asignación en otra conexión espera la eliminación y vuelve a validar en vez de generar una FK colgante", async () => {
    const a = await nueva("A");
    const id = await articulo(null);
    const conexion = postgres(process.env.ORDERS_TEST_DATABASE_URL!, { max: 1 });
    try {
      let asignacion: Promise<Response> | undefined;
      await conexion.begin(async (tx) => {
        const llave = `inventario:familias:${organizationId}`;
        await tx`select pg_advisory_xact_lock(hashtextextended(${llave}, 0))`;
        await tx`delete from inventory_family where id=${a} and organization_id=${organizationId}`;
        asignacion = asignar(id, a);
        await vi.waitFor(async () => {
          const [bloqueos] = await tx`
            select count(*)::int as n from pg_locks como
            join pg_locks espera using (locktype,database,classid,objid,objsubid)
            where como.pid=pg_backend_pid() and como.locktype='advisory' and como.granted and not espera.granted
          `;
          expect(bloqueos?.n).toBe(1);
        }, { timeout: 4000 });
      });
      await esperado(await asignacion!, 422, "familia_invalida");
      expect((await fila(id)).familyId).toBeNull();
    } finally {
      await conexion.end();
    }
  });
});
