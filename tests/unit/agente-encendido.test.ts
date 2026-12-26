import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * El modelo del menú de IA se alimenta del interruptor real del agente
 * (`agent_profile.enabled`), no de tener proveedor de IA ni de la pausa por
 * chat. Esta prueba fija esa fuente única en el resolvedor de servidor.
 */

const db = vi.hoisted(() => ({
  filas: [] as { enabled?: boolean }[],
  select: vi.fn(),
  from: vi.fn(),
  where: vi.fn(),
  limit: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  getDb: () => db,
  schema: { agentProfile: { organizationId: "organization_id", enabled: "enabled" } },
}));
vi.mock("@/lib/db/tenant", () => ({
  scoped: (columna: string, organizacion: string) => ({ columna, organizacion }),
}));

import { agenteEncendido } from "@/server/agent/estado";

beforeEach(() => {
  db.filas = [];
  db.select.mockReset();
  db.from.mockReset();
  db.where.mockReset();
  db.limit.mockReset();
  db.select.mockReturnValue(db);
  db.from.mockReturnValue(db);
  db.where.mockReturnValue(db);
  db.limit.mockImplementation(async () => db.filas);
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("agenteEncendido", () => {
  it("lee solo agent_profile.enabled y devuelve true cuando está encendido", async () => {
    db.filas = [{ enabled: true }];
    expect(await agenteEncendido("org_1")).toBe(true);
    expect(db.select).toHaveBeenCalledWith({ enabled: "enabled" });
    expect(db.where).toHaveBeenCalledWith({ columna: "organization_id", organizacion: "org_1" });
  });

  it("apagado o sin perfil es false", async () => {
    db.filas = [{ enabled: false }];
    expect(await agenteEncendido("org_1")).toBe(false);
    db.filas = [];
    expect(await agenteEncendido("org_1")).toBe(false);
  });
});
