import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resumenPerfilEquipo } from "@/lib/equipo-perfil";
import { paginaPermitida } from "@/lib/permisos/superficies";
import { destinoSinBandejaParaBodega } from "@/server/permisos/destino-pagina";

const fuente = (ruta: string) => readFileSync(ruta, "utf8");

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("#14 — Ajustes → Equipo: perfil comercial frente al rol técnico", () => {
  it("muestra el perfil real, incluido el personalizado, sin confundirlo con Miembro", () => {
    expect(resumenPerfilEquipo({ rolBase: "member", perfil: { tipo: "sistema", clave: "bodega" } }, true))
      .toEqual({ texto: "Bodega", pendienteDeAplicar: false, sinPerfil: false, rolTecnico: "Miembro" });
    expect(resumenPerfilEquipo({
      rolBase: "member",
      perfil: { tipo: "personalizado", id: "pp_1", nombre: "Caja y mostrador", origen: "personalizado" },
    }, true)).toEqual({
      texto: "Caja y mostrador", pendienteDeAplicar: false, sinPerfil: false, rolTecnico: "Miembro",
    });
  });

  it("no presenta un perfil pendiente como permisos ya aplicados", () => {
    const resumen = resumenPerfilEquipo({ rolBase: "member", perfil: { tipo: "sistema", clave: "bodega" } }, false);
    expect(resumen.texto).toBe("Bodega");
    expect(resumen.pendienteDeAplicar).toBe(true);
  });

  it("preserva Propietario y Sin perfil", () => {
    expect(resumenPerfilEquipo({ rolBase: "owner", perfil: { tipo: "sin_asignar" } }, true)).toEqual({
      texto: "Propietario", pendienteDeAplicar: false, sinPerfil: false, rolTecnico: null,
    });
    expect(resumenPerfilEquipo({ rolBase: "member", perfil: { tipo: "sin_asignar", motivo: "rol_desconocido" } }, true))
      .toEqual({ texto: "Sin perfil", pendienteDeAplicar: false, sinPerfil: true, rolTecnico: "Miembro" });
    expect(resumenPerfilEquipo({ rolBase: "member" }, true).texto).toBe("Sin perfil");
    expect(resumenPerfilEquipo({ rolBase: "admin", perfil: { tipo: "sistema", clave: "supervisor" } }, true).rolTecnico)
      .toBe("Admin");
  });

  it("la API de Equipo agrega el perfil y el estado de la política con consultas acotadas a la organización", () => {
    const ruta = fuente("src/app/api/settings/team/route.ts");
    expect(ruta).toContain("memberProfile");
    expect(ruta).toContain("permissionProfile");
    expect(ruta).toContain("politicaAplicada(org, db)");
    expect(ruta).toContain("scoped(schema.memberProfile.organizationId, org)");
    expect(ruta).toContain("scoped(schema.permissionProfile.organizationId, org)");
    expect(ruta).toContain("politicaActiva,");
    const cliente = fuente("src/components/settings/team-client.tsx");
    expect(cliente).toContain("resumenPerfilEquipo(");
    expect(cliente).toContain("Pendiente de aplicar");
    expect(cliente).toContain("Rol técnico:");
    expect(cliente).not.toContain('"Propietario" : "Miembro"');
  });
});

describe("#14 — Envíos: folio visible en tarjetas, también para Bodega", () => {
  const tab = fuente("src/components/orders/envios-tab.tsx");

  it("la tarjeta muestra el folio con el formato existente y no lo esconde solo para lectores de pantalla", () => {
    const tarjeta = tab.slice(tab.indexOf("function FilaDeEnvio"), tab.indexOf("function TablaDeEnvios"));
    expect(tarjeta).toContain("folioPedido(e.id)");
    expect(tarjeta).toContain("<span className=\"sr-only\">Folio </span>{folio}");
    expect(tarjeta).not.toContain("<span className=\"sr-only\">, {folio}</span>");
    expect(tarjeta).toContain("shrink-0 whitespace-nowrap font-mono text-xs font-semibold");
    expect(tarjeta).toContain("min-w-0 flex-1 break-words text-[15px] font-bold");
    expect(tarjeta).toContain("soloLogistica: boolean");
  });

  it("en modo logística (Bodega) la tarjeta no recibe ni pinta saldo/importes", () => {
    const tarjeta = tab.slice(tab.indexOf("function FilaDeEnvio"), tab.indexOf("function TablaDeEnvios"));
    expect(tab).toContain("soloLogistica={soloLogistica}");
    expect(tarjeta).toContain("!soloLogistica && saldo !== null && e.currency");
    expect(tarjeta).not.toContain("e.totalMinor");
    expect(fuente("src/server/permisos/datos.ts")).toContain("folio: folioPedido(e.id)");
  });
});

describe("#14 — Bodega en /inbox: destino permitido sin 404 inglés", () => {
  const bodega = { perfil: "bodega", permitidos: ["envios.operar", "inventario.ver", "inventario.existencias"] as const };

  it("con PEDIDOS encendido lo lleva a Envíos (/orders), que sí puede abrir", () => {
    vi.stubEnv("PEDIDOS", "on");
    const destino = destinoSinBandejaParaBodega("/inbox", { perfil: bodega.perfil, permitidos: [...bodega.permitidos] });
    expect(destino).toBe("/orders");
    expect(destino).not.toBe("/inbox");
    expect(paginaPermitida(destino!, [...bodega.permitidos])).toBe(true);
  });

  it("con PEDIDOS apagado no redirige a una página 404: cae a Apariencia permitida", () => {
    vi.stubEnv("PEDIDOS", "");
    const destino = destinoSinBandejaParaBodega("/inbox", { perfil: bodega.perfil, permitidos: [...bodega.permitidos] });
    expect(destino).toBe("/settings/appearance");
    expect(paginaPermitida(destino!, [...bodega.permitidos])).toBe(true);
  });

  it("no cambia el 404 de otros perfiles, ni de otras rutas, ni amplía permisos", () => {
    vi.stubEnv("PEDIDOS", "on");
    expect(destinoSinBandejaParaBodega("/inbox", { perfil: "vendedor", permitidos: ["conversaciones.ver"] })).toBeNull();
    expect(destinoSinBandejaParaBodega("/inbox", { perfil: "personalizado", permitidos: ["envios.operar"] })).toBeNull();
    expect(destinoSinBandejaParaBodega("/results", bodega)).toBeNull();
    expect(destinoSinBandejaParaBodega("/inbox", null)).toBeNull();
    expect(paginaPermitida("/inbox", [...bodega.permitidos])).toBe(false);
    const paginas = fuente("src/server/permisos/paginas.ts");
    expect(paginas).toContain("destinoSinBandejaParaBodega(ruta, sesion.efectivos)");
    expect(paginas).toContain("if (destino) redirect(destino);");
    expect(paginas).toContain("notFound();");
  });
});
