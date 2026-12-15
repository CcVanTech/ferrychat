import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, vi } from "vitest";
import { getDb, getSql, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";

export function usarPostgresDePedidos() {
  const organizaciones: string[] = [];
  const usuarios: string[] = [];
  const db = () => getDb();

  beforeAll(() => {
    const aislada = process.env.ORDERS_TEST_DATABASE_URL;
    if (!aislada) throw new Error("Falta ORDERS_TEST_DATABASE_URL: usa test:pedidos:postgres --db=<base aislada>");
    vi.stubEnv("DATABASE_URL", aislada);
    vi.stubEnv("PEDIDOS", "on");
  });

  afterEach(async () => {
    // Los movimientos restringen el borrado de pedidos/artículos, y los pedidos el de contactos.
    for (const id of organizaciones.splice(0)) {
      await db().delete(schema.inventoryMovement).where(eq(schema.inventoryMovement.organizationId, id));
      await db().delete(schema.customerOrder).where(eq(schema.customerOrder.organizationId, id));
      await db().delete(schema.inventoryItem).where(eq(schema.inventoryItem.organizationId, id));
      await db().delete(schema.organization).where(eq(schema.organization.id, id));
    }
    for (const id of usuarios.splice(0)) {
      await db().delete(schema.user).where(eq(schema.user.id, id));
    }
  });

  afterAll(async () => {
    if (process.env.ORDERS_TEST_DATABASE_URL) await getSql().end();
    vi.unstubAllEnvs();
  });

  async function organizacion() {
    const id = newId("organization");
    organizaciones.push(id);
    await db().insert(schema.organization).values({ id, name: "Panel de prueba", slug: id });
    return id;
  }

  async function contacto(organizationId: string) {
    const id = newId("contact");
    await db().insert(schema.contact).values({
      id, organizationId, name: "Cliente de prueba", waIdentity: id,
    });
    return id;
  }

  async function usuario() {
    const id = `u_${newId("member")}`;
    usuarios.push(id);
    await db().insert(schema.user).values({ id, name: "Operador de prueba", email: `${id}@qa.invalid` });
    return id;
  }

  return { db, organizacion, contacto, usuario };
}
