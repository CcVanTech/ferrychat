import { describe, expect, it, vi } from "vitest";
import { codificarCursor, leerCursor } from "@/lib/actividad";
import { ErrorAuditoria, sanearDetalle } from "@/lib/permisos/auditoria";
import { settingsSections } from "@/lib/nav";
import { paginaPermitida } from "@/lib/permisos/superficies";
import { PERMISOS } from "@/lib/permisos/catalogo";
import { ACCIONES_AUDITORIA } from "@/lib/permisos/auditoria";
import { AREAS_ACTIVIDAD, claveGrupo } from "@/lib/actividad";
import { AREA_DE_ACCION, describirAccion, nombreSeguro } from "@/server/actividad/servicio";
import { actorDe } from "@/server/actividad/constancia";
import { registrosCsv } from "@/server/actividad/exportacion";

vi.mock("@/lib/db", async (importOriginal) => ({ ...(await importOriginal<object>()), getDb: () => ({}) }));

describe("124 — actividad del negocio", () => {
  it("el cursor conserva los microsegundos y rechaza lo que no es suyo", () => {
    const c = { hora: "2030-01-02T03:04:05.123456", fuente: 4, id: "opay_demo" };
    expect(leerCursor(codificarCursor(c))).toEqual(c);
    for (const malo of ["", "x", btoa('["hoy",1,"a"]'), btoa('{"a":1}')]) expect(leerCursor(malo)).toBeNull();
  });

  it("un nombre que es un teléfono o un correo sale enmascarado", () => {
    expect(nombreSeguro("+593 99 000 1234")).toBe("+593 •••• 1234");
    expect(nombreSeguro("Cliente 0990001234")).not.toContain("099000");
    expect(nombreSeguro("persona@ejemplo.test")).toBe("p•••@ejemplo.test");
    expect(nombreSeguro("Tubo PVC 1/2 x 6 m")).toBe("Tubo PVC 1/2 x 6 m");
  });

  it("el detalle admite solo importes enteros, contadores y claves de catálogo", () => {
    expect(sanearDetalle({ precioCentavos: 150, ivaPb: 1500, cantidad: 3, seccion: "pagos", canal: "whatsapp" }))
      .toEqual({ precioCentavos: 150, ivaPb: 1500, cantidad: 3, seccion: "pagos", canal: "whatsapp" });
    for (const malo of [{ precioCentavos: "150" }, { cantidad: -1 }, { seccion: "clave secreta" }, { valor: "x" }]) {
      expect(() => sanearDetalle(malo)).toThrow(ErrorAuditoria);
    }
  });

  it("menú y página: solo el Propietario", () => {
    const enlaces = (role: string) => settingsSections({ role }).flatMap((s) => s.links.map((l) => l.href));
    expect(enlaces("owner")).toContain("/settings/activity");
    for (const role of ["admin", "member"]) expect(enlaces(role)).not.toContain("/settings/activity");
    expect(paginaPermitida("/settings/activity", PERMISOS.filter((p) => p !== "auditoria.ver"))).toBe(false);
  });

  it("el actor es la sesión, la llave o la app; las exportaciones cuentan registros", () => {
    expect(actorDe({ userId: "u1" })).toEqual({ tipo: "sesion", id: "u1" });
    expect(actorDe({ userId: "u1", credencial: { tipo: "llave", id: "key_1" } })).toEqual({ tipo: "llave", id: "key_1" });
    expect(registrosCsv('a,b\n1,"x\ny"\n2,z\n')).toBe(2);
  });

  it("toda acción de la auditoría tiene área, título y frase, permitida o rechazada", () => {
    for (const accion of ACCIONES_AUDITORIA) {
      expect(AREAS_ACTIVIDAD).toContain(AREA_DE_ACCION[accion]);
      for (const denegada of [false, true]) {
        const d = describirAccion({ accion, denegada, quien: "Dana Ficticia" });
        expect(d.titulo, accion).toBeTruthy();
        // La migración la hizo la actualización, no una persona.
        if (denegada || !accion.startsWith("migracion.")) expect(d.frase, accion).toContain("Dana Ficticia");
        expect(d.frase, accion).not.toMatch(/undefined|Actividad registrada|Intento rechazado \(/);
        expect(d.frase, accion).not.toContain(accion);
      }
    }
    expect(describirAccion({ accion: "autorizacion.denegada", denegada: true, quien: "X", permiso: "auditoria.ver" }).frase)
      .toBe("Se rechazó a X: «Consultar auditoría»");
  });

  it("los rechazos de una persona se juntan aunque cambie el permiso, nunca entre días", () => {
    const r = (frase: string, quien = "X") => ({ frase, quien, rechazado: true as const });
    expect(claveGrupo(r("a"), "d1")).toBe(claveGrupo(r("b"), "d1"));
    expect(claveGrupo(r("a"), "d1")).not.toBe(claveGrupo(r("a"), "d2"));
    expect(claveGrupo(r("a"), "d1")).not.toBe(claveGrupo(r("a", "Y"), "d1"));
    expect(claveGrupo({ frase: "a", quien: "X" }, "d1")).not.toBe(claveGrupo(r("a"), "d1"));
  });
});
