import { describe, expect, it } from "vitest";
import { diagnosticarAsignaciones } from "@/lib/permisos/membresia";
import {
  NOMBRE_PERFIL_MIGRACION,
  PERMISOS_MIGRACION,
  planificarMigracion,
} from "@/lib/permisos/migracion";
import { EQUIPO_TRANSITORIO, validarPerfilPersonalizado } from "@/lib/permisos/perfiles";

/**
 * 098 — Plan puro de la migración (2.1.4). C10-11: no adivina roles
 * ilegibles, no elige organización por orden, protege al propietario y deja
 * D-4/D-5/D-10 como bloqueos visibles en vez de resolverlas solas.
 */

const m = (membresiaId: string, usuarioId: string, rolBase: string, organizacionId = "o1") => ({
  membresiaId,
  usuarioId,
  rolBase,
  organizacionId,
});

const sinPerfil = { yaAsignadas: new Set<string>(), perfilMigracion: null };

describe("perfil de migración", () => {
  it("es el Equipo transitorio propuesto, válido y sin abonos.anular (D-10)", () => {
    expect(NOMBRE_PERFIL_MIGRACION).toBe("Equipo (transitorio)");
    expect(PERMISOS_MIGRACION.map((c) => c.permiso).sort()).toEqual([...EQUIPO_TRANSITORIO].sort());
    expect(PERMISOS_MIGRACION.every((c) => c.alcance === "todos")).toBe(true);
    expect(validarPerfilPersonalizado(PERMISOS_MIGRACION)).toEqual([]);
    expect(PERMISOS_MIGRACION.map((c) => c.permiso)).not.toContain("abonos.anular");
  });
});

describe("planificar asignaciones", () => {
  it("conserva propietario, asigna Admin y Equipo transitorio, bloquea lo ambiguo (D-4)", () => {
    const d = diagnosticarAsignaciones(
      ["o1"],
      [
        m("m1", "a", "owner"),
        m("m2", "b", "admin"),
        m("m3", "c", "member"),
        m("m4", "d", "admin,member"),
        m("m5", "e", "gerente"),
        m("m6", "f", "member"),
        m("m7", "f", "admin"),
        m("m8", "a", "member"),
      ]
    );
    const plan = planificarMigracion(d, sinPerfil);
    expect(plan.precondiciones).toEqual([]);
    expect(plan.conflictos).toEqual([]);
    expect(Object.fromEntries(plan.entradas.map((e) => [e.membresiaId, e]))).toEqual({
      m1: { membresiaId: "m1", accion: "conservar_propietario" },
      m2: { membresiaId: "m2", accion: "asignar_sistema", clave: "admin" },
      m3: { membresiaId: "m3", accion: "asignar_migracion" },
      m4: { membresiaId: "m4", accion: "bloquear", motivo: "rol_compuesto" },
      m5: { membresiaId: "m5", accion: "bloquear", motivo: "rol_desconocido" },
      m6: { membresiaId: "m6", accion: "bloquear", motivo: "membresia_ambigua" },
      m7: { membresiaId: "m7", accion: "bloquear", motivo: "membresia_ambigua" },
      m8: { membresiaId: "m8", accion: "bloquear", motivo: "membresia_repetida" },
    });
  });

  it("con varias organizaciones o sin propietario no asigna nada y no elige por orden (D-5)", () => {
    const filas = [m("m1", "a", "owner"), m("m2", "b", "owner", "o2")];
    for (const orgs of [["o1", "o2"], ["o2", "o1"]]) {
      const plan = planificarMigracion(diagnosticarAsignaciones(orgs, filas), sinPerfil);
      expect(plan.precondiciones).toEqual(["varias_organizaciones"]);
      expect(plan.entradas).toEqual([]);
    }
    const sinOwner = diagnosticarAsignaciones(["o1"], [m("m1", "a", "owner,admin"), m("m2", "b", "member")]);
    expect(planificarMigracion(sinOwner, sinPerfil)).toMatchObject({
      precondiciones: ["sin_propietario"],
      entradas: [],
    });
  });

  it("conserva varios propietarios con aviso y no asciende a nadie", () => {
    const d = diagnosticarAsignaciones(["o1"], [m("m1", "a", "owner"), m("m2", "b", "owner"), m("m3", "c", "member")]);
    const plan = planificarMigracion(d, sinPerfil);
    expect(plan.avisos).toEqual(["varios_propietarios"]);
    expect(plan.entradas.filter((e) => e.accion === "conservar_propietario")).toHaveLength(2);
    expect(plan.entradas.find((e) => e.membresiaId === "m3")).toEqual({ membresiaId: "m3", accion: "asignar_migracion" });
  });

  it("no vuelve a tocar membresías que ya tienen fila y el resultado no depende del orden", () => {
    const filas = [m("m2", "b", "admin"), m("m1", "a", "owner"), m("m3", "c", "member"), m("m4", "d", "otro")];
    const plan = planificarMigracion(
      diagnosticarAsignaciones(["o1"], filas),
      { yaAsignadas: new Set(["m3", "m4"]), perfilMigracion: { id: "pp_1", origen: "migracion" } }
    );
    expect(plan.entradas.find((e) => e.membresiaId === "m3")).toEqual({
      membresiaId: "m3",
      accion: "sin_cambios",
      estado: "ya_asignada",
    });
    expect(plan.entradas.find((e) => e.membresiaId === "m4")).toEqual({
      membresiaId: "m4",
      accion: "sin_cambios",
      estado: "ya_bloqueada",
    });
    expect(planificarMigracion(diagnosticarAsignaciones(["o1"], [...filas].reverse()), sinPerfil)).toEqual(
      planificarMigracion(diagnosticarAsignaciones(["o1"], filas), sinPerfil)
    );
  });

  it("si el nombre del perfil de migración está ocupado por uno personalizado, no asigna nada", () => {
    const d = diagnosticarAsignaciones(["o1"], [m("m1", "a", "owner"), m("m2", "b", "member")]);
    const plan = planificarMigracion(d, {
      yaAsignadas: new Set(["m2"]),
      perfilMigracion: { id: "pp_otro", origen: "personalizado" },
    });
    expect(plan.conflictos).toEqual([]); // m2 ya no necesita migración
    const plan2 = planificarMigracion(d, {
      yaAsignadas: new Set(),
      perfilMigracion: { id: "pp_otro", origen: "personalizado" },
    });
    expect(plan2).toMatchObject({ conflictos: ["perfil_migracion_ocupado"], entradas: [] });
  });
});
