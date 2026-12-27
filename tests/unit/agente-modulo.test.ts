import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  evaluarModuloAgente,
  parseNivelAgenteIa,
} from "@/server/agent/estado";
import { esResponsableDelNegocio } from "@/server/agent/modulo";

/**
 * 2.2 — Política central del módulo de agente de IA (C04/P4): tres niveles
 * distintos y el interruptor de respuestas automáticas aparte.
 */

describe("AGENTE_IA de despliegue", () => {
  it("ausente no es off ni on; on/off aceptan lo habitual; desconocido veta", () => {
    expect(parseNivelAgenteIa(undefined)).toBe("ausente");
    expect(parseNivelAgenteIa("   ")).toBe("ausente");
    for (const v of ["on", "ON", "1", "true", "sí", "si"]) {
      expect(parseNivelAgenteIa(v), v).toBe("on");
    }
    for (const v of ["off", "OFF", "0", "false", "no"]) {
      expect(parseNivelAgenteIa(v), v).toBe("off");
    }
    expect(parseNivelAgenteIa("otro")).toBe("off");
  });
});

describe("evaluarModuloAgente — tres niveles", () => {
  it("off veta incluso con habilitación comercial y activación", () => {
    const p = evaluarModuloAgente({
      nivel: "off",
      modulo: { commercialEnabled: true, activated: true },
      perfilActivo: true,
    });
    expect(p).toMatchObject({ estado: "deshabilitado", motivo: "despliegue_off", activo: false });
  });

  it("on: sin habilitación comercial no existe; con comercial y sin activar queda pendiente; con ambas se activa", () => {
    expect(evaluarModuloAgente({ nivel: "on", modulo: null }).estado).toBe("deshabilitado");
    expect(
      evaluarModuloAgente({ nivel: "on", modulo: { commercialEnabled: false, activated: false } })
        .estado
    ).toBe("deshabilitado");
    const pendiente = evaluarModuloAgente({
      nivel: "on",
      modulo: { commercialEnabled: true, activated: false },
    });
    expect(pendiente).toMatchObject({
      estado: "habilitado_sin_activar",
      motivo: "pendiente_activacion",
      activo: false,
      pendienteActivacion: true,
    });
    const activo = evaluarModuloAgente({
      nivel: "on",
      modulo: { commercialEnabled: true, activated: true },
    });
    expect(activo).toMatchObject({ estado: "activado", activo: true, pendienteActivacion: false });
  });

  it("on: activar el módulo no depende de agent_profile.enabled (respuestas apagadas siguen los controles)", () => {
    const p = evaluarModuloAgente({
      nivel: "on",
      modulo: { commercialEnabled: true, activated: true },
      perfilActivo: false,
    });
    expect(p.estado).toBe("activado");
  });

  it("ausente: conserva la instalación ya activa (fila o perfil encendido), nunca abre una nueva", () => {
    expect(
      evaluarModuloAgente({
        nivel: "ausente",
        modulo: { commercialEnabled: true, activated: true },
        perfilActivo: false,
      }).estado
    ).toBe("activado");
    expect(evaluarModuloAgente({ nivel: "ausente", modulo: null, perfilActivo: true }))
      .toMatchObject({ estado: "activado", motivo: "legado_activo" });
    // Habilitación comercial sin activar en modo ausencia no muestra el flujo
    // de activación: para eso hay que encender AGENTE_IA=on.
    expect(
      evaluarModuloAgente({
        nivel: "ausente",
        modulo: { commercialEnabled: true, activated: false },
        perfilActivo: false,
      }).estado
    ).toBe("deshabilitado");
    expect(evaluarModuloAgente({ nivel: "ausente", modulo: null, perfilActivo: false }).estado)
      .toBe("deshabilitado");
  });

  it("solo el propietario del negocio es responsable de activar", () => {
    expect(esResponsableDelNegocio("owner")).toBe(true);
    for (const r of ["admin", "member", null, undefined]) {
      expect(esResponsableDelNegocio(r), String(r)).toBe(false);
    }
  });
});

// ── Activación con base simulada (tablas reales, transporte reemplazado) ──

const dbState = vi.hoisted(() => ({
  modulo: null as { commercialEnabled: boolean; activated: boolean } | null,
  perfilActivo: false,
  updates: [] as { table: unknown; set: Record<string, unknown> }[],
}));

vi.mock("@/lib/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db")>();
  const schema = actual.schema;
  const db = {
    select: () => {
      const chain = {
        from: (table: unknown) => {
          chain.table = table;
          return chain;
        },
        where: () => chain,
        limit: async () => {
          if (chain.table === schema.agentModule) {
            return dbState.modulo ? [dbState.modulo] : [];
          }
          if (chain.table === schema.agentProfile) {
            return [{ enabled: dbState.perfilActivo }];
          }
          return [];
        },
        table: undefined as unknown,
      };
      return chain;
    },
    update: (table: unknown) => ({
      set: (values: Record<string, unknown>) => {
        const payload = values;
        const chain = {
          where: () => chain,
          returning: async () => {
            dbState.updates.push({ table, set: payload });
            if (table === schema.agentModule) {
              dbState.modulo = {
                commercialEnabled:
                  payload.commercialEnabled === undefined
                    ? dbState.modulo?.commercialEnabled ?? false
                    : Boolean(payload.commercialEnabled),
                activated:
                  payload.activated === undefined
                    ? dbState.modulo?.activated ?? false
                    : Boolean(payload.activated),
              };
            }
            return [{ organizationId: "org_1" }];
          },
        };
        return chain;
      },
    }),
  };
  // 124 — La activación deja constancia en la misma transacción.
  const conTx = {
    ...db,
    insert: () => ({ values: async () => undefined }),
    transaction: async <T,>(fn: (tx: unknown) => Promise<T>) => fn(conTx),
  };
  return { ...actual, getDb: () => conTx };
});

import { activarModuloPorResponsable } from "@/server/agent/modulo";

beforeEach(() => {
  vi.stubEnv("AGENTE_IA", "on");
  dbState.modulo = { commercialEnabled: true, activated: false };
  dbState.perfilActivo = false;
  dbState.updates = [];
});
afterEach(() => vi.unstubAllEnvs());

describe("activación por el responsable", () => {
  it("deshabilitado (sin habilitación comercial) → 404 y no escribe", async () => {
    dbState.modulo = null;
    const r = await activarModuloPorResponsable({
      organizationId: "org_1",
      userId: "usr_1",
      role: "owner",
    });
    expect(r).toMatchObject({ ok: false, status: 404, code: "module_disabled" });
    expect(dbState.updates).toHaveLength(0);
  });

  it("un admin o un miembro no pueden activar aunque esté pendiente (403)", async () => {
    for (const role of ["admin", "member", null]) {
      const r = await activarModuloPorResponsable({
        organizationId: "org_1",
        userId: "usr_1",
        role,
      });
      expect(r, String(role)).toMatchObject({ ok: false, status: 403 });
    }
    expect(dbState.updates).toHaveLength(0);
  });

  it("el responsable activa: se marca agent_module y NO se toca agent_profile.enabled", async () => {
    const r = await activarModuloPorResponsable({
      organizationId: "org_1",
      userId: "usr_1",
      role: "owner",
    });
    expect(r).toMatchObject({ ok: true, yaActivado: false });
    if (r.ok) expect(r.estado.estado).toBe("activado");
    expect(dbState.updates).toHaveLength(1);
    expect(dbState.updates[0]!.set).toMatchObject({
      activated: true,
      activatedByUserId: "usr_1",
    });
    expect(dbState.updates[0]!.set).not.toHaveProperty("enabled");
    expect(dbState.perfilActivo).toBe(false);
  });

  it("repetición idempotente: ya activo responde ok sin escribir", async () => {
    dbState.modulo = { commercialEnabled: true, activated: true };
    const r = await activarModuloPorResponsable({
      organizationId: "org_1",
      userId: "usr_1",
      role: "owner",
    });
    expect(r).toMatchObject({ ok: true, yaActivado: true });
    expect(dbState.updates).toHaveLength(0);
  });
});
