import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getSql, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import {
  guardarEvento,
  marcarProcesado,
  reintentarOAgotar,
  tomarEvento,
} from "@/server/webhooks/eventos";
import { usarPostgresDePedidos } from "./fixture-pedidos";

/**
 * 047 — Contra Postgres real: con el reloj de la base adelantado, el reclamo
 * inmediato no puede depender del `now()` de la base. El evento recién
 * guardado se toma al momento y una sola vez; la entrega repetida sigue sin
 * procesarse dos veces; un reintento sigue esperando su hora.
 */

const { db, organizacion } = usarPostgresDePedidos();
let organizationId: string;

const restaurarDefault = () =>
  getSql().unsafe(`ALTER TABLE "webhook_event" ALTER COLUMN "not_before" SET DEFAULT now()`);

beforeEach(async () => {
  organizationId = await organizacion();
});

afterEach(async () => {
  await restaurarDefault();
});

const evento = (rawBody = `{"entry":[]}`) => ({
  organizationId,
  fuente: "whatsapp" as const,
  payload: { entry: [] },
  rawBody,
});

describe("reclamo inmediato del evento guardado", () => {
  it("con not_before por defecto 2 s adelantado, guardarEvento usa el reloj de la app y tomarEvento lo reclama al momento, una sola vez", async () => {
    await getSql().unsafe(
      `ALTER TABLE "webhook_event" ALTER COLUMN "not_before" SET DEFAULT (now() + interval '2 seconds')`
    );
    const antes = new Date();
    const guardado = await guardarEvento(evento(`{"caso":"reloj-${newId("message")}"}`));
    const despues = new Date();
    expect(guardado.nuevo).toBe(true);

    const [fila] = await db()
      .select()
      .from(schema.webhookEvent)
      .where(eq(schema.webhookEvent.id, guardado.id));
    expect(fila).toBeTruthy();
    expect(fila!.notBefore.getTime()).toBeGreaterThanOrEqual(antes.getTime() - 1);
    expect(fila!.notBefore.getTime()).toBeLessThanOrEqual(despues.getTime() + 1);

    const tomada = await tomarEvento(guardado.id);
    expect(tomada?.id).toBe(guardado.id);
    expect(tomada?.attempts).toBe(1);
    expect(await tomarEvento(guardado.id)).toBeNull();
  });
});

describe("idempotencia de la entrega repetida", () => {
  it("el mismo cuerpo no crea otra fila ni se vuelve a procesar después de reclamado o procesado", async () => {
    await getSql().unsafe(
      `ALTER TABLE "webhook_event" ALTER COLUMN "not_before" SET DEFAULT (now() + interval '2 seconds')`
    );
    const rawBody = `{"caso":"repetido-${newId("message")}"}`;
    const primero = await guardarEvento(evento(rawBody));
    const repetido = await guardarEvento(evento(rawBody));
    expect(primero.nuevo).toBe(true);
    expect(repetido).toEqual({ id: primero.id, nuevo: false });

    const filas = await db()
      .select()
      .from(schema.webhookEvent)
      .where(eq(schema.webhookEvent.id, primero.id));
    expect(filas).toHaveLength(1);

    const tomada = await tomarEvento(primero.id);
    expect(tomada?.attempts).toBe(1);
    expect(await tomarEvento(primero.id)).toBeNull();

    await marcarProcesado(tomada!);
    const tarde = await guardarEvento(evento(rawBody));
    expect(tarde).toEqual({ id: primero.id, nuevo: false });
    expect(await tomarEvento(primero.id)).toBeNull();
  });
});

describe("espera del reintento", () => {
  it("un evento pendiente vuelve a reclamarse solo cuando vence su not_before", async () => {
    const guardado = await guardarEvento(evento(`{"caso":"reintento-${newId("message")}"}`));
    const tomada = await tomarEvento(guardado.id);
    expect(tomada).not.toBeNull();

    const ahora = new Date();
    const cuando = await reintentarOAgotar(tomada!, new Error("fallo de prueba"), ahora);
    expect(cuando).toBeInstanceOf(Date);
    expect(cuando!.getTime()).toBeGreaterThan(ahora.getTime());

    expect(await tomarEvento(guardado.id, new Date(cuando!.getTime() - 1))).toBeNull();
    const reintento = await tomarEvento(guardado.id, cuando!);
    expect(reintento?.id).toBe(guardado.id);
    expect(reintento?.attempts).toBe(2);
  });
});
