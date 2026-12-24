import { describe, expect, it } from "vitest";
import { evaluar, permisosDe, type Instancia, type Sujeto } from "@/lib/permisos/evaluar";
import { clonarPerfil, PERMISOS_PERFIL, permisosDelegables, validarPerfilPersonalizado } from "@/lib/permisos/perfiles";
import { validarExcepcion } from "@/lib/permisos/excepciones";
import { puedeAutorizarBajoCosto } from "@/server/permisos/datos";
import type { Efectivos } from "@/server/permisos/efectivos";

const PERMISO = "pedidos.autorizar_bajo_costo";
const instancia: Instancia = { organizacionId: "o1", modulos: { pedidos: true, agenda: true, api: true } };
const sujeto = (perfil: "admin" | "supervisor" | "vendedor" | "bodega" | null, extra: Partial<Sujeto> = {}): Sujeto => ({
  usuarioId: "u1", membresia: { organizacionId: "o1", rolBase: "owner" }, perfil: perfil && { tipo: "sistema", clave: perfil },
  excepciones: [], ...extra,
});
const miembro = (perfil: "admin" | "supervisor" | "vendedor" | "bodega", excepciones: Sujeto["excepciones"] = []) =>
  sujeto(perfil, { membresia: { organizacionId: "o1", rolBase: "member" }, excepciones });

describe("117 — permiso independiente Autorizar ventas por debajo del costo", () => {
  it("propietario siempre; Admin/Supervisor no lo heredan; Vendedor/Bodega no", () => {
    expect(permisosDe(sujeto(null), instancia)).toContain(PERMISO);
    for (const perfil of ["admin", "supervisor", "vendedor", "bodega"] as const) {
      expect(PERMISOS_PERFIL[perfil].has(PERMISO), perfil).toBe(false);
      expect(evaluar(miembro(perfil), PERMISO, instancia).permitido, perfil).toBe(false);
    }
  });

  it("solo Admin y Supervisor pueden recibirlo por excepción explícita; personalizados no", () => {
    for (const perfil of ["admin", "supervisor"] as const) {
      expect(validarExcepcion({ tipo: "sistema", clave: perfil }, PERMISO, "permitir")).toEqual({ ok: true });
      expect(evaluar(miembro(perfil, [{ permiso: PERMISO, efecto: "permitir" }]), PERMISO, instancia).permitido).toBe(true);
    }
    for (const perfil of ["vendedor", "bodega"] as const) {
      expect(validarExcepcion({ tipo: "sistema", clave: perfil }, PERMISO, "permitir").ok).toBe(false);
      expect(evaluar(miembro(perfil, [{ permiso: PERMISO, efecto: "permitir" }]), PERMISO, instancia).permitido).toBe(false);
    }
    const custom = { tipo: "personalizado" as const, concesiones: [{ permiso: PERMISO, alcance: "todos" }] };
    expect(validarPerfilPersonalizado(custom.concesiones).length).toBeGreaterThan(0);
    expect(validarExcepcion(custom, PERMISO, "permitir").ok).toBe(false);
    expect(evaluar(sujeto(null, { perfil: custom, membresia: { organizacionId: "o1", rolBase: "member" } }), PERMISO, instancia).permitido).toBe(false);
    expect(permisosDelegables()).not.toContain(PERMISO);
    expect(clonarPerfil("admin").map((c) => c.permiso)).not.toContain(PERMISO);
  });

  it("sin política efectiva solo el propietario lo tiene; no hay compatibilidad admin", () => {
    const actor = (role: string, permitidos: string[] | null) => ({
      role, efectivos: permitidos === null ? null : ({ permitidos } as Efectivos),
    });
    expect(puedeAutorizarBajoCosto(actor("owner", null), "owner")).toBe(true);
    expect(puedeAutorizarBajoCosto(actor("admin", null), "admin")).toBe(false);
    expect(puedeAutorizarBajoCosto(actor("member", null), "member")).toBe(false);
    expect(puedeAutorizarBajoCosto(actor("member", [PERMISO]), "member")).toBe(true);
    expect(puedeAutorizarBajoCosto(actor("admin", ["inventario.costos"]), "admin")).toBe(false);
  });
});
