import { describe, expect, it } from "vitest";
import {
  ACCIONES_AUDITORIA,
  ErrorAuditoria,
  LIMITE_DENEGACIONES_POR_MINUTO,
  MOTIVOS_SIN_ASIGNAR,
  esAccionAuditoria,
  sanearDetalle,
} from "@/lib/permisos/auditoria";
import { esEfectoExcepcion, validarExcepcion } from "@/lib/permisos/excepciones";
import type { Perfil } from "@/lib/permisos/perfiles";

/**
 * 098 — Auditoría y excepciones puras: catálogo cerrado, sin PII ni texto
 * libre en `antes`/`despues`, y límites de D-10 / `equipo.alta`.
 */

const sentinela = "SENTINELA-5512345678-ana@ejemplo.test";

describe("detalle de auditoría estricto", () => {
  it("acepta solo IDs opacos, claves de permiso, efectos y motivos cerrados", () => {
    expect(
      sanearDetalle({
        perfilId: "pp_abc123",
        perfilSistema: "admin",
        permisos: ["pedidos.ver", "conversaciones.ver", "pedidos.ver"],
        efecto: "denegar",
        motivo: "rol_compuesto",
      })
    ).toEqual({
      perfilId: "pp_abc123",
      perfilSistema: "admin",
      permisos: ["conversaciones.ver", "pedidos.ver"],
      efecto: "denegar",
      motivo: "rol_compuesto",
    });
    expect(sanearDetalle(null)).toBeNull();
    expect(sanearDetalle({})).toBeNull();
  });

  it.each([
    ["nombre", { nombre: sentinela }],
    ["correo", { correo: sentinela }],
    ["telefono", { telefono: "5512345678" }],
    ["mensaje", { mensaje: sentinela }],
    ["notas", { notas: sentinela }],
    ["ip", { ip: "203.0.113.7" }],
    ["token", { token: sentinela }],
    ["motivo libre", { motivo: sentinela }],
    ["perfilId con PII", { perfilId: sentinela }],
    ["permiso desconocido", { permisos: [sentinela] }],
    ["efecto raro", { efecto: "quizas" }],
    ["perfil de sistema raro", { perfilSistema: "gerente" }],
  ])("rechaza %s sin repetir el valor recibido", (_n, valor) => {
    let capturado: unknown = null;
    try {
      sanearDetalle(valor);
    } catch (err) {
      capturado = err;
    }
    expect(capturado).toBeInstanceOf(ErrorAuditoria);
    expect(`${(capturado as Error).message}`).not.toContain(sentinela);
    expect(`${(capturado as Error).message}`).not.toContain("5512345678");
  });

  it("catálogo cerrado y límite de denegaciones", () => {
    expect(esAccionAuditoria("acceso.perfil_asignado")).toBe(true);
    expect(esAccionAuditoria("accion.inventada")).toBe(false);
    expect(esAccionAuditoria(sentinela)).toBe(false);
    expect(ACCIONES_AUDITORIA).toContain("acceso.ultimo_propietario_intento");
    expect(ACCIONES_AUDITORIA).toContain("migracion.sin_asignar");
    expect(ACCIONES_AUDITORIA).toContain("autorizacion.denegada");
    expect(MOTIVOS_SIN_ASIGNAR).toContain("rol_compuesto");
    expect(LIMITE_DENEGACIONES_POR_MINUTO).toBeGreaterThan(0);
  });
});

describe("validación pura de excepciones", () => {
  const sistema = (clave: "admin" | "supervisor" | "vendedor" | "bodega"): Perfil => ({ tipo: "sistema", clave });
  const personalizado: Perfil = { tipo: "personalizado", concesiones: [] };

  it("protegidos y desconocidos nunca se conceden ni se deniegan", () => {
    expect(validarExcepcion(sistema("admin"), "equipo.perfiles", "permitir")).toEqual({ ok: false, motivo: "protegido" });
    expect(validarExcepcion(sistema("admin"), "auditoria.ver", "denegar")).toEqual({ ok: false, motivo: "protegido" });
    expect(validarExcepcion(sistema("admin"), "inventado.ver", "permitir")).toEqual({ ok: false, motivo: "permiso_desconocido" });
    expect(validarExcepcion(sistema("admin"), "pedidos.ver", "quizas")).toEqual({ ok: false, motivo: "efecto_desconocido" });
    expect(esEfectoExcepcion("heredar")).toBe(true);
    expect(esEfectoExcepcion("otro")).toBe(false);
  });

  it("equipo.alta solo admite excepción sobre Admin", () => {
    expect(validarExcepcion(sistema("admin"), "equipo.alta", "permitir")).toEqual({ ok: true });
    for (const perfil of [sistema("supervisor"), sistema("vendedor"), sistema("bodega"), personalizado]) {
      expect(validarExcepcion(perfil, "equipo.alta", "permitir"), JSON.stringify(perfil)).toEqual({
        ok: false,
        motivo: perfil === personalizado ? "solo_predefinidos" : "nunca_en_perfil",
      });
    }
  });

  it("D-10: abonos.anular nunca para Vendedor, Bodega ni personalizados", () => {
    expect(validarExcepcion(sistema("admin"), "abonos.anular", "permitir")).toEqual({ ok: true });
    expect(validarExcepcion(sistema("supervisor"), "abonos.anular", "permitir")).toEqual({ ok: true });
    expect(validarExcepcion(sistema("vendedor"), "abonos.anular", "permitir")).toEqual({ ok: false, motivo: "nunca_en_perfil" });
    expect(validarExcepcion(sistema("bodega"), "abonos.anular", "permitir")).toEqual({ ok: false, motivo: "nunca_en_perfil" });
    expect(validarExcepcion(personalizado, "abonos.anular", "permitir")).toEqual({ ok: false, motivo: "solo_predefinidos" });
    expect(validarExcepcion(personalizado, "abonos.anular", "denegar")).toEqual({ ok: false, motivo: "solo_predefinidos" });
  });

  it("el resto de permisos admite permitir/denegar/heredar según el perfil", () => {
    expect(validarExcepcion(sistema("vendedor"), "inventario.precios", "permitir")).toEqual({ ok: true });
    expect(validarExcepcion(sistema("vendedor"), "pedidos.ver", "denegar")).toEqual({ ok: true });
    expect(validarExcepcion(personalizado, "inventario.precios", "permitir")).toEqual({ ok: true });
    expect(validarExcepcion(null, "pedidos.ver", "permitir")).toEqual({ ok: false, motivo: "perfil_desconocido" });
    expect(validarExcepcion(null, "pedidos.ver", "heredar")).toEqual({ ok: true });
  });
});
