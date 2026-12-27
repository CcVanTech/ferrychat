import { describe, expect, it } from "vitest";
import {
  alternarEnPerfil, completarRequisitos, contarEntradas, copiaDePerfil, motivosDe, personasDePerfil, plural,
  resumenCambioPerfil, senalDeFila, sinRequisito, vistaDePerfil, menuDePersona, permisosPrevistos,
} from "@/lib/equipo-vista";
import type { ModulosDelMenu } from "@/lib/nav";
import { PERMISOS_PERFIL, PERFILES_SISTEMA, validarPerfilPersonalizado } from "@/lib/permisos/perfiles";

const MODULOS: ModulosDelMenu = {
  agenda: true, atribucion: true, instagram: true, messenger: true, tiktok: true,
  api: true, pedidos: true, campanas: false, agente: "activado",
};
const activos = { pedidos: true, agenda: true, api: true };

describe("123 — edición de un perfil", () => {
  const inicial = { seleccion: ["pedidos.ver", "pedidos.operar", "abonos.registrar", "envios.operar"], memoria: {} };

  it("apagar arrastra los dependientes, reactivar los recupera y encender arrastra requisitos", () => {
    const apagado = alternarEnPerfil(inicial, "pedidos.ver");
    expect(apagado.seleccion).toEqual(["envios.operar"]);
    expect(apagado.aviso).toBe("También se apagó: Operar pedidos, Registrar abonos.");
    expect(senalDeFila(inicial.seleccion, apagado, "pedidos.ver")).toBe("Cambiado");
    expect(senalDeFila(inicial.seleccion, apagado, "pedidos.operar")).toBe("Se apaga con «Ver pedidos»");
    expect(senalDeFila(inicial.seleccion, apagado, "envios.operar")).toBeNull();

    const devuelto = alternarEnPerfil(apagado, "pedidos.ver");
    expect([...devuelto.seleccion].sort()).toEqual([...inicial.seleccion].sort());
    expect(senalDeFila(inicial.seleccion, devuelto, "pedidos.operar")).toBeNull();

    const encendido = alternarEnPerfil({ seleccion: [], memoria: {} }, "promociones.gestionar");
    expect([...encendido.seleccion].sort()).toEqual(["pedidos.ver", "promociones.aplicar", "promociones.gestionar"]);
  });

  it("resume omitiendo ceros y con singular", () => {
    expect(resumenCambioPerfil(["a", "b", "c", "d", "e"], []).texto).toBe("Quita 5 permisos");
    expect(resumenCambioPerfil(["a"], ["b", "c"]).texto).toBe("Añade 2 y quita 1");
    expect(resumenCambioPerfil([], ["a"]).texto).toBe("Añade 1 permiso");
    expect(plural(1, "persona", "personas")).toBe("1 persona");
    expect(plural(0, "persona", "personas")).toBe("0 personas");
  });

  it("detecta y completa un perfil guardado sin requisitos", () => {
    expect(sinRequisito(["pedidos.operar"])).toEqual(["pedidos.operar"]);
    expect(completarRequisitos(["pedidos.operar"]).sort()).toEqual(["pedidos.operar", "pedidos.ver"]);
  });

  it("duplica cada perfil fijo con lo que un personalizado admite y dice lo que no", () => {
    for (const clave of PERFILES_SISTEMA) {
      const permisos = [...PERMISOS_PERFIL[clave]];
      const copia = copiaDePerfil("X", { tipo: "sistema", clave, permisos }, []);
      expect(validarPerfilPersonalizado(copia.permisos.map((permiso) => ({ permiso, alcance: "todos" })))).toEqual([]);
      expect([...copia.permisos, ...copia.omitidos].sort()).toEqual([...permisos].sort());
    }
    const admin = copiaDePerfil("Admin", { tipo: "sistema", clave: "admin", permisos: [...PERMISOS_PERFIL.admin] }, ["Copia de Admin"]);
    expect(admin.nombre).toBe("Copia de Admin 2");
    expect(admin.omitidos).toEqual(["equipo.alta", "abonos.anular"]);
  });

  it("el perfil se ve igual que una persona con ese perfil y sin excepciones", () => {
    for (const clave of PERFILES_SISTEMA) {
      const perfil = { tipo: "sistema", clave } as const;
      const persona = { userId: "u", rolBase: "member", excepciones: [] };
      const permitidos = permisosPrevistos(persona, perfil, activos);
      const vista = vistaDePerfil(MODULOS, perfil);
      expect(vista.permitidos).toEqual(permitidos);
      expect(vista.motivos).toEqual(motivosDe(persona, perfil, [], activos));
      expect(vista.menu).toEqual(menuDePersona(MODULOS, { rolBase: "member", entra: true, permisos: permitidos, perfil: clave }));
      expect(contarEntradas(vista.menu)).toBeGreaterThan(0);
    }
  });

  it("lista las personas de un perfil sin contar al propietario", () => {
    const m = (id: string, esPropietario: boolean, clave: string) => ({ id, esPropietario, perfil: { tipo: "sistema", clave } });
    expect(personasDePerfil([m("a", true, "admin"), m("b", false, "admin"), m("c", false, "bodega")], "admin").map((x) => x.id))
      .toEqual(["b"]);
  });
});
