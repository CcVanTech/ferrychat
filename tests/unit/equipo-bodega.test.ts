import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resumenPerfilEquipo } from "@/lib/equipo-perfil";
import type { Permiso } from "@/lib/permisos/catalogo";
import { paginaPermitida } from "@/lib/permisos/superficies";
import { destinoSeguroSinBandeja } from "@/server/permisos/destino-pagina";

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
    expect(tarjeta).toContain("min-w-0 flex-1 truncate text-[15px] font-bold");
    expect(tarjeta).not.toContain("break-words text-[15px]");
    expect(tarjeta).toContain("soloLogistica: boolean");
  });

  it("en modo logística (Bodega) la tarjeta no recibe ni pinta saldo/importes", () => {
    const tarjeta = tab.slice(tab.indexOf("function FilaDeEnvio"), tab.indexOf("function TablaDeEnvios"));
    expect(tab).toContain("soloLogistica={soloLogistica}");
    expect(tarjeta).toContain("!soloLogistica && saldo !== null && e.currency");
    expect(tarjeta).toContain("!soloLogistica && (");
    expect(tarjeta).not.toContain("e.totalMinor");
    // En modo logística los artículos muestran un máximo fijo de líneas y «+N más».
    expect(tarjeta).toContain("soloLogistica && (");
    expect(tab).toContain("LINEAS_DE_ARTICULOS = 2");
    expect(tarjeta).toContain("LINEAS_DE_ARTICULOS");
    expect(fuente("src/server/permisos/datos.ts")).toContain("folio: folioPedido(e.id)");
  });
});

describe("#14 — /inbox sin permiso de Bandeja: destino seguro sin 404 inglés", () => {
  const efectivos = (
    perfil: string,
    permitidos: readonly Permiso[],
    rolBase: string | null = "member",
  ) => ({ perfil, rolBase, permitidos });

  it("Bodega y personalizado logístico van a Envíos si PEDIDOS está encendido y hay permiso", () => {
    vi.stubEnv("PEDIDOS", "on");
    for (const perfil of ["bodega", "personalizado"]) {
      const quien = efectivos(perfil, ["envios.operar", "inventario.ver", "inventario.existencias"]);
      const destino = destinoSeguroSinBandeja("/inbox", quien);
      expect(destino, perfil).toBe("/orders");
      expect(destino).not.toBe("/inbox");
      expect(paginaPermitida(destino!, quien.permitidos)).toBe(true);
      // Sin bucle: el destino no vuelve a pedir redirección.
      expect(destinoSeguroSinBandeja(destino!, quien)).toBeNull();
    }
  });

  it("si falta permiso de Envíos pero hay Inventario, va a /inventory; si no hay ninguno, a Apariencia", () => {
    vi.stubEnv("PEDIDOS", "on");
    const soloInventario = efectivos("personalizado", ["inventario.ver"]);
    expect(destinoSeguroSinBandeja("/inbox", soloInventario)).toBe("/inventory");
    expect(destinoSeguroSinBandeja("/inventory", soloInventario)).toBeNull();
    const sinPermiso = efectivos("personalizado", []);
    expect(destinoSeguroSinBandeja("/inbox", sinPermiso)).toBe("/settings/appearance");
    expect(paginaPermitida("/settings/appearance", sinPermiso.permitidos)).toBe(true);
    expect(destinoSeguroSinBandeja("/settings/appearance", sinPermiso)).toBeNull();
  });

  it("con PEDIDOS apagado no redirige a /orders ni /inventory (bandera): cae a Apariencia permitida", () => {
    vi.stubEnv("PEDIDOS", "");
    for (const perfil of ["bodega", "personalizado"]) {
      const quien = efectivos(perfil, ["envios.operar", "inventario.ver", "inventario.existencias"]);
      const destino = destinoSeguroSinBandeja("/inbox", quien);
      expect(destino, perfil).toBe("/settings/appearance");
      expect(paginaPermitida(destino!, quien.permitidos)).toBe(true);
    }
  });

  it("nunca redirige si la Bandeja está permitida, incluido el permiso concedido por excepción", () => {
    vi.stubEnv("PEDIDOS", "on");
    expect(destinoSeguroSinBandeja("/inbox", efectivos("vendedor", ["conversaciones.ver"]))).toBeNull();
    // Mismo perfil Bodega, pero una excepción le concede ver conversaciones: manda el permiso efectivo.
    expect(destinoSeguroSinBandeja("/inbox", efectivos("bodega", ["conversaciones.ver", "envios.operar"]))).toBeNull();
    expect(destinoSeguroSinBandeja("/inbox", efectivos("personalizado", ["conversaciones.ver", "envios.operar"]))).toBeNull();
  });

  it("deja intactos los 404 ajenos, /login, /sin-acceso, sin perfil y la política antigua", () => {
    vi.stubEnv("PEDIDOS", "on");
    const logistica = efectivos("personalizado", ["envios.operar"]);
    for (const ruta of ["/results", "/orders", "/login", "/sin-acceso", "/inbox-otra"]) {
      expect(destinoSeguroSinBandeja(ruta, logistica), ruta).toBeNull();
    }
    expect(destinoSeguroSinBandeja("/inbox", efectivos("sin_asignar", []))).toBeNull();
    expect(destinoSeguroSinBandeja("/inbox", efectivos("desconocido", []))).toBeNull();
    expect(destinoSeguroSinBandeja("/inbox", efectivos("sin_membresia", []))).toBeNull();
    expect(destinoSeguroSinBandeja("/inbox", efectivos("personalizado", ["envios.operar"], null))).toBeNull();
    // Política antigua / sin aplicar: no hay efectivos y la Bandeja sigue su curso normal.
    expect(destinoSeguroSinBandeja("/inbox", null)).toBeNull();
    expect(destinoSeguroSinBandeja("/inbox", undefined)).toBeNull();
    expect(paginaPermitida("/inbox", logistica.permitidos)).toBe(false);
    const paginas = fuente("src/server/permisos/paginas.ts");
    expect(paginas).toContain("destinoSeguroSinBandeja(ruta, sesion.efectivos)");
    expect(paginas).toContain("if (destino) redirect(destino);");
    expect(paginas).toContain("notFound();");
    // No se decide por nombre/clave de perfil en el helper.
    expect(fuente("src/server/permisos/destino-pagina.ts")).not.toMatch(/perfil\s*===\s*["']bodega["']/);
  });
});
