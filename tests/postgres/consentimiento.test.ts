import { beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { GET, POST } from "@/app/api/contacts/[id]/consentimiento/route";
import { requireSession, UnauthorizedError } from "@/lib/auth/session";
import { schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import { importContacts } from "@/server/contacts-import";
import { permitePromociones } from "@/server/consentimiento-contacto";
import { usarPostgresDePedidos } from "./fixture-pedidos";

vi.mock("@/lib/auth/session", () => ({
  requireSession: vi.fn(),
  UnauthorizedError: class UnauthorizedError extends Error {},
}));

const { db, organizacion, contacto, usuario } = usarPostgresDePedidos();
let organizacionId: string;
let usuarioId: string;
let contactoId: string;

async function sesion(perfil: "owner" | "vendedor" | "bodega" | "solo_lectura") {
  const rol = perfil === "owner" ? "owner" : "member";
  const memberId = newId("member");
  await db().insert(schema.member).values({ id: memberId, organizationId: organizacionId, userId: usuarioId, role: rol });
  if (perfil !== "owner") {
    await db().insert(schema.memberProfile).values({
      memberId, organizationId: organizacionId, systemProfile: perfil === "solo_lectura" ? "vendedor" : perfil,
    });
    if (perfil === "solo_lectura") {
      await db().insert(schema.memberPermissionException).values({
        memberId, organizationId: organizacionId, permissionKey: "contactos.editar", effect: "denegar",
      });
    }
  }
  vi.mocked(requireSession).mockResolvedValue({ organizationId: organizacionId, userId: usuarioId, role: rol });
}

beforeEach(async () => {
  organizacionId = await organizacion();
  usuarioId = await usuario();
  contactoId = await contacto(organizacionId);
});

const datos = () => ({
  estado: "otorgado", origen: "whatsapp", nota: " Confirmación de prueba ",
  ocurridoEn: "2025-01-01T15:00:00.000Z", clave: crypto.randomUUID(),
});
const ruta = (id: string) => `http://localhost/api/contacts/${id}/consentimiento`;
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const leer = (id = contactoId) => GET(new Request(ruta(id)), ctx(id));
const registrar = (body: object, id = contactoId) => POST(new Request(ruta(id), {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
}), ctx(id));

describe("consentimiento promocional · API y Postgres", () => {
  it("exige sesión y aplica permisos efectivos aun sin política general activada", async () => {
    vi.mocked(requireSession).mockRejectedValueOnce(new UnauthorizedError());
    expect((await leer()).status).toBe(401);
    await sesion("bodega");
    expect((await leer()).status).toBe(403);
    expect((await registrar(datos())).status).toBe(403);
    expect(await permitePromociones(organizacionId, contactoId)).toBe(false);
  });

  it("distingue lectura y escritura", async () => {
    await sesion("solo_lectura");
    expect(await (await leer()).json()).toEqual({ estado: "sin_registro", eventos: [] });
    expect((await registrar(datos())).status).toBe(403);
  });

  it("trata el contacto ajeno como inexistente, y no expone sus decisiones", async () => {
    await sesion("owner");
    expect((await registrar(datos())).status).toBe(201);
    const otroOrg = await organizacion();
    const otroUsuario = await usuario();
    await db().insert(schema.member).values({
      id: newId("member"), organizationId: otroOrg, userId: otroUsuario, role: "owner",
    });
    vi.mocked(requireSession).mockResolvedValue({ organizationId: otroOrg, userId: otroUsuario, role: "owner" });
    expect((await leer()).status).toBe(404);
    expect((await registrar(datos())).status).toBe(404);
    expect(await permitePromociones(otroOrg, contactoId)).toBe(false);
    expect(await permitePromociones(organizacionId, contactoId)).toBe(true);
  });

  it("deduplica reintentos simultáneos y rechaza reutilizar la clave con otros datos", async () => {
    await sesion("vendedor");
    const alta = datos();
    const respuestas = await Promise.all(Array.from({ length: 4 }, () => registrar(alta)));
    expect(respuestas.map((r) => r.status).sort()).toEqual([200, 200, 200, 201]);
    const ids = await Promise.all(respuestas.map(async (r) => (await r.json()).id));
    expect(new Set(ids).size).toBe(1);
    expect((await registrar({ ...alta, nota: "Otra nota" })).status).toBe(409);
    const historial = await (await leer()).json();
    expect(historial.eventos).toMatchObject([{
      id: ids[0], nota: "Confirmación de prueba", autor: "Operador de prueba",
    }]);
    expect(historial.eventos).toHaveLength(1);
  });

  it("conserva los hechos simultáneos; un empate se resuelve por baja", async () => {
    await sesion("owner");
    const respuestas = await Promise.all([registrar(datos()), registrar({ ...datos(), estado: "retirado" })]);
    expect(respuestas.map((r) => r.status)).toEqual([201, 201]);
    expect(await permitePromociones(organizacionId, contactoId)).toBe(false);
    const baja = await (await leer()).json();
    expect(baja.estado).toBe("baja");
    expect(baja.eventos).toEqual(expect.arrayContaining([expect.objectContaining({ estado: "retirado" })]));
    expect((await registrar({ ...datos(), ocurridoEn: "2025-01-01T15:00:00.001Z" })).status).toBe(201);
    expect(await permitePromociones(organizacionId, contactoId)).toBe(true);
    expect((await (await leer()).json()).eventos).toHaveLength(3);
  });

  it("rechaza fechas futuras, campos no declarados y evidencia excesiva", async () => {
    await sesion("owner");
    for (const cambio of [{ ocurridoEn: "9999-01-01T00:00:00Z" }, { autor: "falso" }, { origen: "csv" }, { nota: "a".repeat(241) }]) {
      expect((await registrar({ ...datos(), ...cambio })).status).toBe(422);
    }
    expect(await (await leer()).json()).toEqual({ estado: "sin_registro", eventos: [] });
  });

  it("importar un contacto no opta por promociones y reimportar no revierte una baja", async () => {
    await sesion("owner");
    const filas = [{ phone: "525555000114", name: "Contacto importado" }];
    expect(await importContacts(organizacionId, filas, { aiPaused: false })).toMatchObject({ created: 1 });
    const [importado] = await db().select().from(schema.contact).where(scoped(
      schema.contact.organizationId, organizacionId, eq(schema.contact.phone, filas[0]!.phone),
    ));
    expect(importado).toBeDefined();
    const id = importado!.id;
    expect(await (await leer(id)).json()).toEqual({ estado: "sin_registro", eventos: [] });
    expect((await registrar({ ...datos(), estado: "retirado" }, id)).status).toBe(201);
    expect(await importContacts(organizacionId, filas, { aiPaused: true })).toMatchObject({ existing: 1 });
    expect(await (await leer(id)).json()).toMatchObject({ estado: "baja" });
    expect((await (await leer(id)).json()).eventos).toHaveLength(1);
    expect(await permitePromociones(organizacionId, id)).toBe(false);
  });
});
