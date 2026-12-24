import { beforeEach, describe, expect, it, vi } from "vitest";

/** 098 — Rutas de Ajustes → Equipo → Permisos: Zod primero, errores de dominio mapeados y sin lógica en route.ts. */
const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  estado: vi.fn(),
  crear: vi.fn(),
  editar: vi.fn(),
  borrar: vi.fn(),
  asignar: vi.fn(),
  excepcion: vi.fn(),
  auditoria: vi.fn(),
  revision: vi.fn(),
  vistaPrevia: vi.fn(),
}));

vi.mock("@/lib/auth/session", async (original) => ({
  ...(await original<typeof import("@/lib/auth/session")>()),
  requireSession: mocks.session,
}));
vi.mock("@/server/permisos/gestion", () => ({
  estadoDeEquipo: mocks.estado,
  crearPerfil: mocks.crear,
  editarPerfil: mocks.editar,
  borrarPerfil: mocks.borrar,
  asignarPerfil: mocks.asignar,
  fijarExcepcion: mocks.excepcion,
  listarAuditoria: mocks.auditoria,
  vistaPreviaEfectivosDeMiembro: mocks.vistaPrevia,
}));
vi.mock("@/server/permisos/migracion", () => ({
  confirmarRevision: mocks.revision,
}));

import { GET as estadoGet } from "@/app/api/settings/team/permisos/route";
import { POST as perfilPost } from "@/app/api/settings/team/permisos/perfiles/route";
import { PATCH as perfilPatch, DELETE as perfilDelete } from "@/app/api/settings/team/permisos/perfiles/[id]/route";
import { PUT as miembroPut } from "@/app/api/settings/team/permisos/miembros/[id]/route";
import { PUT as excepcionPut } from "@/app/api/settings/team/permisos/miembros/[id]/excepciones/route";
import { GET as auditoriaGet } from "@/app/api/settings/team/permisos/auditoria/route";
import { GET as efectivosGet } from "@/app/api/settings/team/permisos/miembros/[id]/efectivos/route";
import { POST as revisionPost } from "@/app/api/settings/team/permisos/revision/route";
import { ErrorPermisos } from "@/server/permisos/errores";

const actor = { organizationId: "org_a", userId: "u_actor" };
const como = (role: string) => mocks.session.mockResolvedValue({ ...actor, role });
const json = (url: string, method: string, body: unknown) =>
  new Request(url, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
const ctx = (id = "m1") => ({ params: Promise.resolve({ id }) });
const prohibido = () => new ErrorPermisos(403, "forbidden", "Solo el propietario puede gestionar perfiles, excepciones y auditoría");

beforeEach(() => {
  vi.clearAllMocks();
  como("owner");
  mocks.estado.mockResolvedValue({ perfiles: [], miembros: [] });
  mocks.crear.mockResolvedValue({ id: "pp_1", nombre: "Caja", origen: "personalizado", permisos: [] });
  mocks.editar.mockResolvedValue({ id: "pp_1", nombre: "Caja", permisos: [], sinCambios: false });
  mocks.borrar.mockResolvedValue({ ok: true });
  mocks.asignar.mockResolvedValue({ miembroId: "m1", perfil: { tipo: "sistema", clave: "vendedor" }, sinCambios: false });
  mocks.excepcion.mockResolvedValue({ miembroId: "m1", permiso: "pedidos.ver", efecto: "permitir", sinCambios: false });
  mocks.auditoria.mockResolvedValue({ eventos: [], pagina: 1, limite: 20, hayMas: false });
  mocks.revision.mockResolvedValue({ confirmada: true, sinCambios: false });
  mocks.vistaPrevia.mockResolvedValue({
    prevista: true,
    controlaOperaciones: false,
    aviso: "aviso",
    efectivos: { permitidos: ["pedidos.ver"], detalle: [] },
  });
});

describe("GET /api/settings/team/permisos", () => {
  it("el propietario recibe el estado y un no propietario recibe 403", async () => {
    expect((await estadoGet()).status).toBe(200);
    expect(mocks.estado).toHaveBeenCalledWith(actor);

    como("admin");
    mocks.estado.mockRejectedValueOnce(prohibido());
    const res = await estadoGet();
    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe("forbidden");
  });

  it("sin sesión es 401", async () => {
    mocks.session.mockRejectedValueOnce(new (await import("@/lib/auth/session")).UnauthorizedError());
    expect((await estadoGet()).status).toBe(401);
  });
});

describe("perfiles", () => {
  it("la validación del cuerpo va antes de tocar el servicio", async () => {
    const res = await perfilPost(json("http://localhost/x", "POST", { nombre: "", concesiones: "no" }));
    expect(res.status).toBe(422);
    expect(mocks.crear).not.toHaveBeenCalled();
  });

  it("crear: propietario 201 y no propietario 403 sin llamar al servicio si el servidor niega", async () => {
    const cuerpo = { nombre: "Caja", concesiones: [{ permiso: "pedidos.ver", alcance: "todos" }] };
    const ok = await perfilPost(json("http://localhost/x", "POST", cuerpo));
    expect(ok.status).toBe(201);
    expect(mocks.crear).toHaveBeenCalledWith(actor, cuerpo);

    como("member");
    mocks.crear.mockRejectedValueOnce(prohibido());
    const res = await perfilPost(json("http://localhost/x", "POST", cuerpo));
    expect(res.status).toBe(403);
  });

  it("editar y borrar delegan con el id del path", async () => {
    const cuerpo = { nombre: "Caja 2", concesiones: [] };
    expect((await perfilPatch(json("http://localhost/x", "PATCH", cuerpo), ctx("pp_1"))).status).toBe(200);
    expect(mocks.editar).toHaveBeenCalledWith(actor, "pp_1", cuerpo);
    expect((await perfilDelete(new Request("http://localhost/x", { method: "DELETE" }), ctx("pp_1"))).status).toBe(200);
    expect(mocks.borrar).toHaveBeenCalledWith(actor, "pp_1");
  });

  it("los errores de dominio se mapean a su estado y código", async () => {
    mocks.editar.mockRejectedValueOnce(new ErrorPermisos(409, "perfil_en_uso", "En uso"));
    const res = await perfilPatch(json("http://localhost/x", "PATCH", { nombre: "X", concesiones: [] }), ctx("pp_1"));
    expect(res.status).toBe(409);
    expect((await res.json()).error.code).toBe("perfil_en_uso");
  });
});

describe("asignaciones y excepciones", () => {
  it("un destino inválido es 422 y no llama al servicio", async () => {
    const res = await miembroPut(json("http://localhost/x", "PUT", { destino: { tipo: "propietario" } }), ctx());
    expect(res.status).toBe(422);
    expect(mocks.asignar).not.toHaveBeenCalled();
  });

  it("asignar perfil: propietario pasa, no propietario 403", async () => {
    const cuerpo = { destino: { tipo: "personalizado", id: "pp_1" } };
    expect((await miembroPut(json("http://localhost/x", "PUT", cuerpo), ctx("m1"))).status).toBe(200);
    expect(mocks.asignar).toHaveBeenCalledWith(actor, "m1", cuerpo.destino);

    como("admin");
    mocks.asignar.mockRejectedValueOnce(prohibido());
    expect((await miembroPut(json("http://localhost/x", "PUT", cuerpo), ctx("m1"))).status).toBe(403);
  });

  it("excepción: efecto inválido 422; válido 200; protegido 422 con código", async () => {
    expect(
      (await excepcionPut(json("http://localhost/x", "PUT", { permiso: "pedidos.ver", efecto: "forzar" }), ctx())).status
    ).toBe(422);
    expect(mocks.excepcion).not.toHaveBeenCalled();

    const cuerpo = { permiso: "pedidos.ver", efecto: "denegar" };
    expect((await excepcionPut(json("http://localhost/x", "PUT", cuerpo), ctx("m1"))).status).toBe(200);
    expect(mocks.excepcion).toHaveBeenCalledWith(actor, "m1", cuerpo);

    mocks.excepcion.mockRejectedValueOnce(new ErrorPermisos(422, "permiso_protegido", "Protegido"));
    const res = await excepcionPut(json("http://localhost/x", "PUT", { permiso: "equipo.perfiles", efecto: "permitir" }), ctx());
    expect(res.status).toBe(422);
    expect((await res.json()).error.code).toBe("permiso_protegido");
  });
});

describe("auditoría y revisión", () => {
  it("la consulta valida los parámetros y delega paginada", async () => {
    const mal = await auditoriaGet(new Request("http://localhost/api/settings/team/permisos/auditoria?limite=999"));
    expect(mal.status).toBe(422);
    expect(mocks.auditoria).not.toHaveBeenCalled();

    const ok = await auditoriaGet(new Request("http://localhost/api/settings/team/permisos/auditoria?limite=10&pagina=2"));
    expect(ok.status).toBe(200);
    expect(mocks.auditoria).toHaveBeenCalledWith(actor, { limite: 10, pagina: 2 });
  });

  it("vista previa de efectivos: Propietario 200; Admin 403; delega con org de sesión", async () => {
    const ok = await efectivosGet(new Request("http://localhost/x"), ctx("m1"));
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ prevista: true, controlaOperaciones: false });
    expect(mocks.vistaPrevia).toHaveBeenCalledWith(actor, "m1");

    como("admin");
    mocks.vistaPrevia.mockRejectedValueOnce(prohibido());
    expect((await efectivosGet(new Request("http://localhost/x"), ctx("m1"))).status).toBe(403);
  });

  const pedirRevision = () => new Request("https://crm.test/api/settings/team/permisos/revision", { method: "POST" });

  it("confirmar revisión solo pasa por el servicio (que exige Propietario)", async () => {
    expect((await revisionPost(pedirRevision())).status).toBe(200);
    expect(mocks.revision).toHaveBeenCalledWith(actor);
    como("supervisor");
    mocks.revision.mockRejectedValueOnce(prohibido());
    expect((await revisionPost(pedirRevision())).status).toBe(403);
  });
});
