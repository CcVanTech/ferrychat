import { describe, expect, it } from "vitest";
import { menuDePersona, vistaDePerfil } from "@/lib/equipo-vista";
import { appNavGroups, type ModulosDelMenu } from "@/lib/nav";
import { puedeVerCampanas } from "@/lib/permisos/campanas";
import { PERMISOS } from "@/lib/permisos/catalogo";

const modulos: ModulosDelMenu = {
  agenda: true, atribucion: true, instagram: true, messenger: true, tiktok: true,
  api: true, pedidos: true, campanas: true, agente: "activado",
};
const enMenu = (menu: ReturnType<typeof menuDePersona>) =>
  menu.grupos.flatMap((g) => g.entradas).some((e) => e.href === "/campaigns" && e.visible);

describe("Campañas: solo propietario y perfil Admin", () => {
  it("con política decide el perfil de sistema; sin ella, el rol", () => {
    expect(puedeVerCampanas("owner", { perfil: "propietario" })).toBe(true);
    expect(puedeVerCampanas("member", { perfil: "admin" })).toBe(true);
    for (const perfil of ["supervisor", "vendedor", "bodega", "personalizado", "sin_asignar", "desconocido"]) {
      expect(puedeVerCampanas("member", { perfil }), perfil).toBe(false);
    }
    expect(puedeVerCampanas("admin", { perfil: "vendedor" })).toBe(false);
    expect(puedeVerCampanas("owner")).toBe(true);
    expect(puedeVerCampanas("admin")).toBe(true);
    expect(puedeVerCampanas("member")).toBe(false);
  });

  it("el menú real la conserva con la política aplicada", () => {
    const hrefs = appNavGroups({ campanas: true, permisos: PERMISOS }).flatMap((g) => g.items.map((i) => i.href));
    expect(hrefs).toContain("/campaigns");
  });

  it("la pestaña «Menú» de Equipo coincide", () => {
    const persona = (perfil: string) =>
      menuDePersona(modulos, { rolBase: "member", entra: true, permisos: PERMISOS, perfil });
    expect(enMenu(persona("admin"))).toBe(true);
    expect(enMenu(persona("supervisor"))).toBe(false);
    expect(enMenu(vistaDePerfil(modulos, { tipo: "sistema", clave: "admin" }).menu)).toBe(true);
    expect(enMenu(vistaDePerfil(modulos, { tipo: "sistema", clave: "vendedor" }).menu)).toBe(false);
  });
});
