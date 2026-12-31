import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireSession } from "@/lib/auth/session";
import { readImportFile } from "@/lib/contact-import";
import { buscaPorCedula } from "@/lib/datos-contacto";
import { schema } from "@/lib/db";
import type { Permiso } from "@/lib/permisos/catalogo";
import { PERMISOS_PERFIL, type ClavePerfil } from "@/lib/permisos/perfiles";
import { POST as exportar } from "@/app/api/contacts/export.csv/route";
import { POST as importar } from "@/app/api/contacts/import/route";
import * as ficha from "@/server/http/contact";
import * as lista from "@/server/http/contacts";
import { usarPostgresDePedidos } from "./fixture-pedidos";

vi.mock("@/lib/auth/session", () => ({
  requireSession: vi.fn(),
  UnauthorizedError: class UnauthorizedError extends Error {},
}));

const { db, organizacion, usuario } = usarPostgresDePedidos();
let org = "";
let otra = "";
let userId = "";

const CEDULA = "0102030400";
type Sesion = Parameters<typeof lista.GET>[0];
const sesion = (role: string, permitidos?: Permiso[], extra: object = {}) => {
  const s = {
    organizationId: org, userId, role, ...extra,
    ...(permitidos ? { efectivos: { rolBase: "member", perfil: "personalizado", permitidos } } : {}),
  } as unknown as Sesion;
  vi.mocked(requireSession).mockResolvedValue(s);
  return s;
};
const perfil = (p: ClavePerfil) => sesion("member", [...PERMISOS_PERFIL[p]]);
const soloVer = () => sesion("member", ["contactos.ver"]);
const llave = () => sesion("owner", undefined, { credencial: { tipo: "llave", id: "k" } });
const dueno = () => sesion("owner");

const req = (url: string, method = "GET", body?: object) => new Request(`http://localhost/api/${url}`, {
  method, ...(body ? { body: JSON.stringify(body) } : {}), headers: { "content-type": "application/json" },
});
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const json = async (r: Response) => ({ status: r.status, body: await r.json() });

async function crear(valores: Partial<typeof schema.contact.$inferInsert> & { id: string }, organizationId = org) {
  await db().insert(schema.contact).values({
    organizationId, waIdentity: valores.phone ?? valores.id, name: valores.id, ...valores,
  });
}
const fila = async (id: string) => (await db().select().from(schema.contact).where(eq(schema.contact.id, id)))[0]!;
let ana = "";

beforeEach(async () => {
  org = await organizacion();
  otra = await organizacion();
  userId = await usuario();
  ana = `ct_ana_${org.slice(-8)}`;
  await crear({ id: ana, name: "Ana", phone: "593991234567", nationalId: CEDULA, email: "ana@example.com", city: "Cuenca" });
});

describe("133 — quién ve la cédula", () => {
  it("la ven quienes editan contactos; a los demás ni les llega la llave", async () => {
    for (const s of [dueno(), perfil("admin"), perfil("supervisor"), perfil("vendedor")]) {
      expect((await json(await ficha.GET(s, req(`contacts/${ana}`), ctx(ana)))).body.contact)
        .toMatchObject({ cedula: CEDULA, email: "ana@example.com", city: "Cuenca" });
    }
    const ver = soloVer();
    const uno = (await json(await ficha.GET(ver, req(`contacts/${ana}`), ctx(ana)))).body.contact;
    const todos = (await json(await lista.GET(ver, req("contacts")))).body.contacts[0];
    for (const c of [uno, todos]) {
      expect(c).toMatchObject({ email: "ana@example.com", city: "Cuenca" });
      expect(c).not.toHaveProperty("cedula");
      expect(JSON.stringify(c)).not.toContain(CEDULA);
    }
  });

  it("por llave de API la forma es la de antes, con y sin política, y no escribe nada", async () => {
    for (const s of [llave(), sesion("owner", ["contactos.ver", "contactos.editar"], { credencial: { tipo: "oauth", id: "o" } })]) {
      const vistos = [
        (await json(await ficha.GET(s, req(`contacts/${ana}`), ctx(ana)))).body.contact,
        (await json(await lista.GET(s, req("contacts")))).body.contacts[0],
        (await json(await ficha.PATCH(s, req(`contacts/${ana}`, "PATCH", { cedula: "1710034065", email: "x@example.com", city: "Loja" }), ctx(ana)))).body.contact,
      ];
      for (const c of vistos) for (const k of ["cedula", "email"]) expect(c).not.toHaveProperty(k);
      expect((await json(await lista.BUSCAR(s, req("contacts/search", "POST", { q: CEDULA })))).body.contacts).toEqual([]);
    }
    expect(await fila(ana)).toMatchObject({ nationalId: CEDULA, email: "ana@example.com", city: "Cuenca" });
  });

  it("solo POST y solo quien edita encuentran por cédula", async () => {
    const buscar = async (s: Sesion, cuerpo: Record<string, string>) =>
      (await json(await lista.BUSCAR(s, req("contacts/search", "POST", cuerpo)))).body;
    expect((await buscar(dueno(), { q: "010203040-0" })).contacts).toHaveLength(1);
    expect((await buscar(dueno(), { q: CEDULA, page: "1" })).total).toBe(1);
    expect((await buscar(soloVer(), { q: CEDULA, page: "1" })).total).toBe(0);
    expect((await json(await lista.GET(dueno(), req(`contacts?q=${CEDULA}`)))).body.contacts).toEqual([]);
  });

  it("avisa de una cédula repetida (también archivada) sin bloquear, y no entre organizaciones", async () => {
    await crear({ id: `ct_ajeno_${org.slice(-8)}`, nationalId: "1710034065" }, otra);
    const alta = (cedula: string, phone: string) => lista.POST(dueno(), req("contacts", "POST", { name: "Luis", phone, cedula }));
    await db().insert(schema.pipelineStage).values({ id: `ps_${org.slice(-8)}`, organizationId: org, name: "Nuevo", position: 0 });
    expect((await json(await alta("1710034065", "593990000001"))).body).not.toHaveProperty("cedulaRepetida");
    await db().update(schema.contact).set({ archivedAt: new Date() }).where(eq(schema.contact.id, ana));
    const r = await json(await alta(CEDULA, "593990000002"));
    expect(r.status).toBe(201);
    expect(r.body.cedulaRepetida).toEqual([{ id: ana, name: "Ana" }]);
    expect((await json(await alta("12345", "593990000003"))).status).toBe(422);
  });
});

async function csv(s: Sesion, filtros: Record<string, string> = {}) {
  vi.mocked(requireSession).mockResolvedValue(s);
  const r = await exportar(req("contacts/export.csv", "POST", filtros));
  return { status: r.status, texto: (await r.text()).replace(/^\uFEFF/, "") };
}
const auditorias = () => db().select().from(schema.authorizationAudit)
  .where(eq(schema.authorizationAudit.organizationId, org));

async function subir(s: Sesion, texto: string, actualizar = true) {
  vi.mocked(requireSession).mockResolvedValue(s);
  const leido = readImportFile(texto);
  if (!leido.ok) throw new Error(leido.error);
  return json(await importar(req("contacts/import", "POST", { contacts: leido.valid, actualizar })));
}

describe("133 — exportar e importar", () => {
  it("exporta lo filtrado, sin columna de cédula para quien no edita, y lo anota", async () => {
    await crear({ id: `ct_ig_${org.slice(-8)}`, name: "Sin número", channel: "instagram" });
    await crear({ id: `ct_arch_${org.slice(-8)}`, name: "Viejo", archivedAt: new Date() });
    await crear({ id: `ct_x_${org.slice(-8)}`, name: "De otra" }, otra);
    const todo = await csv(dueno());
    expect(todo.status).toBe(200);
    expect(todo.texto).toContain("Ana;593 99 123 4567;010203040-0;ana@example.com;Cuenca");
    expect(todo.texto).toContain("Sin número;;;;");
    expect(todo.texto).not.toMatch(/Viejo|De otra/);
    expect((await csv(dueno(), { archived: "true" })).texto).toContain("Viejo");
    expect((await csv(dueno(), { q: CEDULA })).texto).toContain("Ana");

    const lector = sesion("member", ["contactos.ver", "contactos.exportar"]);
    const sin = await csv(lector);
    expect(sin.texto.split("\r\n")[0]).toBe("id;nombre;telefono;correo;ciudad");
    expect(sin.texto).not.toContain("010203040");
    expect((await csv(lector, { q: CEDULA })).texto.trim().split("\r\n")).toHaveLength(1);

    const anotadas = (await auditorias()).filter((a) => a.action === "datos.exportados");
    expect(anotadas).toHaveLength(5);
    expect(JSON.stringify(anotadas)).not.toContain(CEDULA);
  });

  it("exporta exactamente las filas de la pantalla, también con texto mixto", async () => {
    await crear({ id: `ct_casa_${org.slice(-8)}`, name: "Casa 123", phone: "593980000001" });
    await crear({ id: `ct_ced_${org.slice(-8)}`, name: "Solo cédula", phone: "593980000002", nationalId: "1234567890" });
    for (const q of ["Casa 123", "123", "010", "01", "Ana"]) {
      // La pantalla: POST si el texto puede ser una cédula, GET si no.
      const pantalla = (await json(await (buscaPorCedula(q)
        ? lista.BUSCAR(dueno(), req("contacts/search", "POST", { q }))
        : lista.GET(dueno(), req(`contacts?q=${encodeURIComponent(q)}`))))).body.contacts as { id: string }[];
      const archivo = (await csv(dueno(), { q })).texto.trim().split("\r\n").slice(1).map((l) => l.split(";")[0]);
      expect(archivo.sort(), q).toEqual(pantalla.map((c) => c.id).sort());
    }
    expect((await csv(dueno(), { q: "Casa 123" })).texto).not.toContain("Solo cédula");
  });

  it("un contacto llamado como su teléfono sobrevive a Excel sin cambiar de nombre", async () => {
    const id = `ct_tel_${org.slice(-8)}`;
    await crear({ id, name: "593970000001", phone: "593970000001" });
    const { texto } = await csv(dueno());
    expect(texto).toContain(`${id};;593 97 000 0001;`);
    for (const nombre of ["", "5,9397E+11"]) {
      const r = await subir(dueno(), texto.replace(`${id};;`, `${id};${nombre};`));
      expect(r.body).toMatchObject({ updated: 0, created: 0, skipped: [] });
      expect(await fila(id)).toMatchObject({ name: "593970000001", nameSource: "perfil" });
    }
    await subir(dueno(), `id;nombre;telefono\n${ana};5,93991E+11;`);
    expect((await fila(ana)).name).toBe("Ana");
  });

  it("solo propietario y admin de serie; nunca una llave", async () => {
    for (const s of [perfil("supervisor"), perfil("vendedor"), perfil("bodega"), soloVer(), llave(), sesion("member")]) {
      expect((await csv(s)).status).toBe(403);
    }
    for (const s of [dueno(), perfil("admin"), sesion("admin")]) expect((await csv(s)).status).toBe(200);
  });

  it("exportar → importar no cambia nada ni duplica; una celda vacía no borra", async () => {
    await crear({ id: `ct_ig_${org.slice(-8)}`, name: "Sin número", channel: "instagram", nationalId: "1790012345001" });
    const conDireccion = `ct_dir_${org.slice(-8)}`;
    await crear({ id: conDireccion, name: "Con  dirección", phone: "593990000009" });
    await db().insert(schema.contactAddress).values({
      id: `ad_${org.slice(-8)}`, organizationId: org, contactId: conDireccion, label: "Casa", street: "Larga", city: "Loja", isPrimary: true,
    });
    const antes = await db().select().from(schema.contact).where(eq(schema.contact.organizationId, org)).orderBy(schema.contact.id);
    const { texto } = await csv(dueno());
    for (let i = 0; i < 2; i++) {
      const r = await subir(dueno(), texto);
      expect(r.body).toMatchObject({ created: 0, existing: 3, updated: 0, cedulasRepetidas: 0, skipped: [] });
    }
    expect(await db().select().from(schema.contact).where(eq(schema.contact.organizationId, org)).orderBy(schema.contact.id)).toEqual(antes);

    const r = await subir(dueno(), `id;nombre;telefono;cedula;correo;ciudad\n${ana};Ana María;;;;Quito`);
    expect(r.body).toMatchObject({ updated: 1 });
    expect(await fila(ana)).toMatchObject({ name: "Ana María", nameSource: "manual", city: "Quito", nationalId: CEDULA, email: "ana@example.com", phone: "593991234567" });
  });

  it("sin la casilla no cambia existentes; un id ajeno no toca a nadie", async () => {
    const ajeno = `ct_aj_${org.slice(-8)}`;
    await crear({ id: ajeno, name: "Ajeno", phone: "593980000000" }, otra);
    expect((await subir(dueno(), "nombre;telefono;ciudad\nOtro;593991234567;Loja", false)).body).toMatchObject({ existing: 1, updated: 0 });
    const r = await subir(dueno(), `id;nombre;telefono\n${ajeno};Pisado;\n${ana};Ana;593987654321`);
    expect(r.body.skipped.map((p: { reason: string }) => p.reason).sort()).toEqual(["sin_telefono", "telefono_distinto"]);
    expect((await fila(ajeno)).name).toBe("Ajeno");
    expect(await fila(ana)).toMatchObject({ city: "Cuenca", phone: "593991234567" });
  });

  it("sin editar contactos: la cédula se ignora, no hay avisos de repetidas y actualizar da 403", async () => {
    const s = sesion("member", ["contactos.ver", "contactos.importar"]);
    const texto = `nombre;telefono;cedula\nLuis;593990000005;${CEDULA}`;
    expect((await subir(s, texto, true)).status).toBe(403);
    const r = await subir(s, texto, false);
    expect(r.body).toMatchObject({ created: 1, avisos: [] });
    expect(r.body).not.toHaveProperty("cedulasRepetidas");
    const [luis] = await db().select().from(schema.contact).where(eq(schema.contact.phone, "593990000005")).then((f) => f.filter((c) => c.organizationId === org));
    expect(luis!.nationalId).toBeNull();
  });
});
