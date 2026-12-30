import { describe, expect, it } from "vitest";
import {
  AREAS_PERMISOS, agruparActividad, fraseDeGrupo, diferenciaMenu, diferenciaPermisos, excepcionAplica, fraseAuditoria, menuDePersona,
  permisosPrevistos, resumenEquipo, tonoPerfil,
} from "@/lib/equipo-vista";
import { appNavGroups, argumentosDeAjustes, settingsSections, type ModulosDelMenu } from "@/lib/nav";
import { ACCIONES_AUDITORIA } from "@/lib/permisos/auditoria";
import { PERMISOS } from "@/lib/permisos/catalogo";
import type { ClavePerfil } from "@/lib/permisos/perfiles";

const evento = { permiso: null, resultado: "permitido", antes: null, despues: null };

describe("123 — vista de Equipo", () => {
  it("un guardado en lote se lee sin repetir quién y a quién", () => {
    const base = {
      ...evento, createdAt: "2026-12-26T10:00:00.000Z", actorId: "u1", objetivoId: "m1", actor: "Lucía", persona: "Bruno",
    };
    const lote = [
      { ...base, accion: "acceso.excepcion_creada", despues: { permisos: ["abonos.anular"], efecto: "permitir" } },
      { ...base, accion: "acceso.excepcion_creada", despues: { permisos: ["datos.exportar"], efecto: "permitir" } },
      { ...base, accion: "acceso.excepcion_creada", despues: { permisos: ["contactos.ver"], efecto: "denegar" } },
    ];
    const grupos = agruparActividad([...lote, { ...lote[0]!, createdAt: "2026-12-26T09:00:00.000Z" }]);
    expect(grupos.map((g) => g.length)).toEqual([3, 1]);
    expect(fraseDeGrupo(grupos[0]!))
      .toBe("Lucía permitió «Anular abonos» y «Exportar datos» y restringió «Ver contactos» a Bruno.");
  });

  it("cada permiso del catálogo está en exactamente un área", () => {
    expect(AREAS_PERMISOS.flatMap((a) => a.permisos).sort()).toEqual([...PERMISOS].sort());
  });

  it("cuenta personas y distingue los tonos", () => {
    expect(resumenEquipo(1, 0)).toBe("1 persona · 0 sin perfil");
    expect(resumenEquipo(4, 1)).toBe("4 personas · 1 sin perfil");
    expect(tonoPerfil("owner", null)).toBe("propietario");
    expect(tonoPerfil("member", null)).toBe("sin_perfil");
    expect(tonoPerfil("member", { tipo: "sistema", clave: "bodega" })).toBe("bodega");
    expect(tonoPerfil("member", { tipo: "sistema", clave: "admin" })).toBe("otro");
  });

  it("toda acción registrada tiene frase en español", () => {
    for (const accion of ACCIONES_AUDITORIA) {
      for (const resultado of ["permitido", "denegado"]) {
        expect(fraseAuditoria({ ...evento, accion, resultado })).not.toContain(accion);
      }
    }
  });

  it("nombra perfil y permiso, y deja legible lo desconocido", () => {
    expect(fraseAuditoria({ ...evento, accion: "acceso.perfil_asignado", despues: { perfilSistema: "bodega" } }))
      .toBe("Alguien que ya no está asignó el perfil «Bodega» a una persona que ya no está.");
    expect(fraseAuditoria({
      ...evento, accion: "acceso.excepcion_creada", despues: { permisos: ["contactos.ver"], efecto: "denegar" },
    })).toBe("Alguien que ya no está restringió «Ver contactos» a una persona que ya no está.");
    expect(fraseAuditoria({
      ...evento, accion: "acceso.excepcion_creada", actor: "Lucía", persona: "Bruno",
      despues: { permisos: ["abonos.anular"], efecto: "permitir" },
    })).toBe("Lucía permitió «Anular abonos» a Bruno.");
    expect(fraseAuditoria({
      ...evento, accion: "acceso.cuenta_creada", actor: "Lucía", persona: "Bruno", despues: { perfilSistema: "bodega" },
    })).toBe("Lucía creó la cuenta de Bruno con el perfil «Bodega».");
    expect(fraseAuditoria({ ...evento, accion: "nueva.cosa" })).toBe("Actividad registrada (nueva.cosa).");
  });
});

const TODO: ModulosDelMenu = {
  agenda: true, atribucion: true, instagram: true, messenger: true, tiktok: true,
  api: true, pedidos: true, campanas: true, agente: "activado",
};
const MODULOS = { pedidos: true, agenda: true, api: true };

function previsto(clave: ClavePerfil | null, excepciones: { permiso: string; efecto: string }[] = [], rolBase = "member") {
  return permisosPrevistos(
    { userId: "u", rolBase, excepciones }, clave ? { tipo: "sistema", clave } : null, MODULOS
  );
}
function menu(clave: ClavePerfil | null, excepciones: { permiso: string; efecto: string }[] = [], modulos = TODO) {
  const rolBase = "member";
  return menuDePersona(modulos, { rolBase, entra: clave !== null, permisos: previsto(clave, excepciones, rolBase), perfil: clave });
}
const ajustes = (m: ReturnType<typeof menu>) => m.ajustes.flatMap((s) => s.links);
const visibles = (m: ReturnType<typeof menu>) => ajustes(m).filter((l) => l.visible).map((l) => l.label);

describe("123 — vista previa del menú y de los permisos", () => {
  it.each(["vendedor", "supervisor", "bodega"] as const)("%s ve 3 de 22 en Ajustes: su cuenta y sus apps", (clave) => {
    const m = menu(clave);
    expect(ajustes(m)).toHaveLength(22);
    expect(visibles(m)).toEqual(["Apariencia", "Contraseña", "Apps conectadas"]);
  });

  it("Admin ve 15 de 21 y el propietario 21", () => {
    const admin = menu("admin");
    expect(visibles(admin)).toHaveLength(15);
    expect(ajustes(admin).filter((l) => !l.visible).map((l) => l.label).sort())
      .toEqual(["Actividad", "Estado", "Instagram", "Marca", "Messenger", "TikTok"]);
    const dueno = menuDePersona(TODO, { rolBase: "owner", entra: true, permisos: previsto(null, [], "owner") });
    expect(visibles(dueno)).toHaveLength(21);
  });

  it("lo visible va primero y las excepciones de marca suman", () => {
    const m = menu("vendedor", [{ permiso: "marca.configurar", efecto: "permitir" }]);
    expect(visibles(m)).toContain("Marca");
    expect(m.ajustes[0]!.links[0]!.visible).toBe(true);
  });

  it("los módulos apagados no cuentan y sin perfil no se ve nada", () => {
    const sin = { ...TODO, pedidos: false, instagram: false, messenger: false, tiktok: false };
    expect(ajustes(menu("admin", [], sin)).map((l) => l.label)).not.toContain("Pagos");
    expect(ajustes(menu("admin", [], sin)).length).toBe(14);
    const nadie = menu(null);
    expect(visibles(nadie)).toEqual([]);
    expect(nadie.grupos.flatMap((g) => g.entradas).some((e) => e.visible)).toBe(false);
  });

  it("coincide con la navegación real para cada perfil", () => {
    for (const clave of ["admin", "supervisor", "vendedor", "bodega"] as const) {
      const permisos = previsto(clave);
      const real = [
        ...appNavGroups({ agenda: true, pedidos: true, campanas: clave === "admin", agente: true, role: "member", permisos })
          .flatMap((g) => g.items),
        ...settingsSections(argumentosDeAjustes(TODO, "member", permisos)).flatMap((s) => s.links),
      ].map((i) => i.href).sort();
      const m = menu(clave);
      const vista = [...m.grupos.flatMap((g) => g.entradas), ...ajustes(m)]
        .filter((i) => i.visible).map((i) => i.href).sort();
      expect(vista).toEqual(real);
    }
  });

  it("resume las diferencias y omite el lado vacío", () => {
    expect(diferenciaPermisos([], ["contactos.ver"]).resumen).toBe("Gana 1 permiso");
    expect(diferenciaPermisos(["contactos.ver", "ventas.operar"], []).resumen).toBe("Pierde 2 permisos");
    expect(diferenciaPermisos(["ventas.operar"], ["contactos.ver"]).resumen).toBe("Gana 1 permiso y pierde 1");
    expect(diferenciaPermisos([], []).resumen).toBe("Sus permisos no cambian");
    expect(diferenciaMenu(menu("vendedor"), menu("vendedor"))).toBeNull();
    expect(diferenciaMenu(menu("vendedor"), menu("bodega"))).toMatch(/^En el menú: pierde Bandeja, Contactos y \d+ más$/);
  });

  it("una excepción permitir puede no aplicarse con otro perfil, y entonces no concede", () => {
    const e = { permiso: "abonos.anular", efecto: "permitir" };
    expect(excepcionAplica({ tipo: "sistema", clave: "supervisor" }, e)).toBe(true);
    expect(excepcionAplica({ tipo: "sistema", clave: "vendedor" }, e)).toBe(false);
    expect(excepcionAplica(null, e)).toBe(false);
    expect(previsto("vendedor", [e])).not.toContain("abonos.anular");
  });
});

// 143 — El menú de Ajustes recibe de verdad lo que calcula el servidor.
it("el menú de Ajustes reenvía cada argumento del servidor", async () => {
  const { readFileSync } = await import("node:fs");
  const fuente = readFileSync("src/components/settings/settings-nav.tsx", "utf8");
  const llamada = fuente.match(/settingsSections\(\{([^}]*)\}\)/)![1]!;
  for (const clave of Object.keys(argumentosDeAjustes(TODO, "member"))) expect(llamada).toContain(clave);
});
