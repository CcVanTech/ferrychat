import { describe, expect, it } from "vitest";
import { diagnosticarAsignaciones, resolverMembresia, rolDeCompatibilidad } from "@/lib/permisos/membresia";

const m = (membresiaId: string, usuarioId: string, rolBase: string, organizacionId = "o1") => ({
  membresiaId,
  usuarioId,
  rolBase,
  organizacionId,
});

describe("el rol que ven sesión, API y OAuth", () => {
  const rol = (...roles: string[]) => rolDeCompatibilidad(roles.map((r, i) => m(String(i), "u", r)), "o1");

  it("con una sola fila no se reinterpreta; con varias no eleva", () => {
    expect(rol("admin,member")).toBe("admin,member");
    expect(rol("member", "owner")).toBe("owner");
    expect(rol("admin", "member")).toBe("member");
    expect(rol("x", "y")).toBe("");
    expect(rol()).toBeNull();
  });
});

describe("la membresía que vale en el negocio", () => {
  const rol = (...roles: string[]) =>
    resolverMembresia(roles.map((r, i) => m(String(i), "u", r)), "o1")?.rolBase ?? null;

  it("protege al propietario exacto en cualquier orden", () => {
    expect(rol("member", "owner")).toBe("owner");
    expect(rol("owner", "member")).toBe("owner");
    expect(rol("admin,member", "owner")).toBe("owner");
    expect(resolverMembresia([m("a", "u", "owner", "o2")], "o1")).toBeNull();
  });

  it("si discrepan da el menor privilegio", () => {
    expect(rol("admin", "member")).toBe("member");
    expect(rol("admin", "admin")).toBe("admin");
    expect(rol("admin", "gerente")).toBe("member");
  });

  it("los roles ilegibles no conceden, ni solos ni juntos", () => {
    for (const roles of [["gerente"], ["owner,admin"], ["admin,member"], [""], ["gerente", "jefe"]]) {
      expect(rol(...roles), roles.join("|")).toBeNull();
    }
  });
});

describe("diagnóstico previo a migrar", () => {
  const unico = (filas: ReturnType<typeof m>[]) => diagnosticarAsignaciones(["o1"], filas);

  it("correspondencia de cada rol y bloqueo solo de lo ambiguo", () => {
    const d = unico([
      m("1", "a", "owner"),
      m("2", "b", "admin"),
      m("3", "c", "member"),
      m("4", "d", "admin,member"),
      m("5", "e", "gerente"),
      m("6", "f", "member"),
      m("7", "f", "admin"),
      m("8", "a", "member"),
    ]);
    expect(d.precondiciones).toEqual([]);
    expect(Object.fromEntries(d.destinos.map((x) => [x.membresiaId, x.destino === "bloqueada" ? x.motivo : x.destino]))).toEqual({
      1: "propietario",
      2: "admin",
      3: "equipo_transitorio",
      4: "rol_compuesto",
      5: "rol_desconocido",
      6: "membresia_ambigua",
      7: "membresia_ambigua",
      8: "membresia_repetida",
    });
  });

  it("sin propietario exacto no asigna nada", () => {
    const d = unico([m("1", "a", "owner,admin"), m("2", "b", "admin"), m("3", "c", "member")]);
    expect(d).toEqual({ precondiciones: ["sin_propietario"], avisos: [], destinos: [] });
  });

  it("varias organizaciones son una anomalía: no elige ninguna, en ningún orden", () => {
    const filas = [m("1", "a", "owner"), m("2", "b", "owner", "o2")];
    const esperado = { precondiciones: ["varias_organizaciones"], avisos: [], destinos: [] };
    expect(diagnosticarAsignaciones(["o1", "o2"], filas)).toEqual(esperado);
    expect(diagnosticarAsignaciones(["o2", "o1"], filas)).toEqual(esperado);
    expect(diagnosticarAsignaciones([], []).precondiciones).toEqual(["sin_organizacion"]);
  });

  it("conserva varios propietarios y es repetible", () => {
    const filas = [m("1", "a", "owner"), m("2", "b", "owner")];
    expect(unico(filas).avisos).toEqual(["varios_propietarios"]);
    expect(unico([...filas].reverse())).toEqual(unico(filas));
  });
});
