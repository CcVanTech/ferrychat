import { describe, expect, it } from "vitest";
import { definicionDe, PERMISOS } from "@/lib/permisos/catalogo";
import { evaluar, permisosDe, puedeAsignarEnAlta, type Instancia, type Sujeto } from "@/lib/permisos/evaluar";
import {
  clonarPerfil,
  EQUIPO_TRANSITORIO,
  PERFILES_SISTEMA,
  PERMISOS_PERFIL,
  validarPerfilPersonalizado,
  type ClavePerfil,
} from "@/lib/permisos/perfiles";

const instancia: Instancia = { organizacionId: "o1", modulos: { pedidos: true, agenda: true, api: true } };

function sujeto(perfil: ClavePerfil | null, extra: Partial<Sujeto> = {}): Sujeto {
  return {
    usuarioId: "u1",
    membresia: { organizacionId: "o1", rolBase: "member" },
    perfil: perfil && { tipo: "sistema", clave: perfil },
    excepciones: [],
    ...extra,
  };
}

const propietario = sujeto(null, { membresia: { organizacionId: "o1", rolBase: "owner" } });
const motivo = (s: Sujeto, p: string, i = instancia, e = {}) => evaluar(s, p, i, e).motivo;

describe("perfiles predefinidos (matriz §2)", () => {
  it("el propietario tiene todo el catálogo, también sin perfil", () => {
    expect(permisosDe(propietario, instancia)).toEqual(PERMISOS);
  });

  it("Vendedor opera ventas y no toca lo sensible", () => {
    const v = sujeto("vendedor");
    for (const p of ["conversaciones.responder", "pedidos.operar", "abonos.registrar", "envios.operar", "promociones.aplicar"]) {
      expect(evaluar(v, p, instancia).permitido, p).toBe(true);
    }
    for (const p of ["inventario.precios", "inventario.costos", "inventario.existencias", "datos.exportar", "resultados.ver", "abonos.anular", "negocio.configurar", "integraciones.configurar"]) {
      expect(motivo(v, p), p).toBe("sin_permiso");
    }
  });

  it("Bodega solo tiene envíos y existencias", () => {
    const propios = permisosDe(sujeto("bodega"), instancia);
    expect(propios.filter((p) => !p.startsWith("delegar."))).toEqual(["envios.operar", "etiquetas.ver_saldo", "inventario.ver", "inventario.existencias"]);
  });

  it("Admin no gestiona perfiles, ni marca ni canales; las altas las trae de serie", () => {
    const a = sujeto("admin");
    expect(motivo(a, "equipo.perfiles")).toBe("protegido");
    expect(motivo(a, "auditoria.ver")).toBe("protegido");
    expect(motivo(a, "marca.configurar")).toBe("sin_permiso");
    expect(motivo(a, "canales.configurar")).toBe("sin_permiso");
    expect(motivo(a, "equipo.alta")).toBe("concedido");
    for (const clave of ["supervisor", "vendedor", "bodega"] as const) {
      expect(motivo(sujeto(clave), "equipo.alta")).toBe("sin_permiso");
    }
  });

  it("el perfil transitorio es Vendedor más existencias", () => {
    expect([...EQUIPO_TRANSITORIO].sort()).toEqual([...PERMISOS_PERFIL.vendedor, "inventario.existencias"].sort());
  });
});

describe("orden de evaluación y denegación por defecto", () => {
  it.each([
    ["sin identidad", sujeto("admin", { usuarioId: null }), "pedidos.ver", "sin_identidad"],
    ["sin membresía", sujeto("admin", { membresia: null }), "pedidos.ver", "sin_membresia"],
    ["otra organización", sujeto("admin", { membresia: { organizacionId: "o2", rolBase: "owner" } }), "pedidos.ver", "sin_membresia"],
    ["permiso desconocido", propietario, "costos.ver", "permiso_desconocido"],
    ["sin asignar", sujeto(null), "conversaciones.ver", "sin_asignar"],
  ])("%s", (_n, s, permiso, esperado) => {
    expect(motivo(s, permiso)).toBe(esperado);
  });

  it("perfil desconocido o ilegible deniega", () => {
    expect(motivo(sujeto("gerente" as ClavePerfil), "pedidos.ver")).toBe("perfil_desconocido");
    expect(motivo(sujeto(null, { perfil: { tipo: "otro" } as never }), "pedidos.ver")).toBe("perfil_desconocido");
  });

  it("el módulo apagado prevalece, también para el propietario", () => {
    const sinPedidos = { ...instancia, modulos: { ...instancia.modulos, pedidos: false } };
    expect(motivo(propietario, "pedidos.ver", sinPedidos)).toBe("modulo_apagado");
    const sinAgenda = { ...instancia, modulos: { ...instancia.modulos, agenda: false } };
    expect(motivo(propietario, "ventas.operar", sinAgenda, { modulo: "agenda" })).toBe("modulo_apagado");
    expect(motivo(propietario, "ventas.operar", sinAgenda)).toBe("concedido");
  });
});

describe("excepciones", () => {
  const con = (perfil: ClavePerfil, permiso: string, efecto: string) =>
    sujeto(perfil, { excepciones: [{ permiso, efecto }] });

  it("denegar gana a permitir y al perfil", () => {
    const s = sujeto("vendedor", {
      excepciones: [
        { permiso: "pedidos.ver", efecto: "permitir" },
        { permiso: "pedidos.ver", efecto: "denegar" },
      ],
    });
    expect(motivo(s, "pedidos.ver")).toBe("excepcion_denegada");
  });

  it("un efecto ilegible deniega", () => {
    expect(motivo(con("vendedor", "pedidos.ver", "quizas"), "pedidos.ver")).toBe("excepcion_invalida");
  });

  it("Supervisor anula abonos solo con excepción; Vendedor y Bodega ni así", () => {
    expect(motivo(sujeto("supervisor"), "abonos.anular")).toBe("sin_permiso");
    expect(motivo(con("supervisor", "abonos.anular", "permitir"), "abonos.anular")).toBe("concedido");
    expect(motivo(con("vendedor", "abonos.anular", "permitir"), "abonos.anular")).toBe("excepcion_invalida");
    expect(motivo(con("bodega", "abonos.anular", "permitir"), "abonos.anular")).toBe("excepcion_invalida");
  });

  it("el alta solo existe en Admin y se retira por excepción", () => {
    expect(motivo(con("admin", "equipo.alta", "denegar"), "equipo.alta")).toBe("excepcion_denegada");
    expect(motivo(con("admin", "equipo.alta", "permitir"), "equipo.alta")).toBe("concedido");
    expect(motivo(con("supervisor", "equipo.alta", "permitir"), "equipo.alta")).toBe("excepcion_invalida");
  });

  it("nunca conceden un protegido ni activan a quien está sin asignar", () => {
    expect(motivo(con("admin", "equipo.perfiles", "permitir"), "equipo.perfiles")).toBe("protegido");
    const sinAsignar = sujeto(null, { excepciones: [{ permiso: "pedidos.ver", efecto: "permitir" }] });
    expect(motivo(sinAsignar, "pedidos.ver")).toBe("sin_asignar");
  });
});

describe("perfiles personalizados", () => {
  const personalizado = (concesiones: { permiso: string; alcance: string }[], excepciones: Sujeto["excepciones"] = []) =>
    sujeto(null, { perfil: { tipo: "personalizado", concesiones }, excepciones });

  it("un alcance reservado nunca vale como «todos», ni con excepción", () => {
    for (const alcance of ["asignados", "equipo", ""]) {
      const s = personalizado([{ permiso: "pedidos.ver", alcance }], [{ permiso: "pedidos.ver", efecto: "permitir" }]);
      expect(motivo(s, "pedidos.ver")).toBe("alcance_no_disponible");
    }
  });

  it("protegidos y alta guardados a mano no conceden", () => {
    const s = personalizado([
      { permiso: "equipo.perfiles", alcance: "todos" },
      { permiso: "equipo.alta", alcance: "todos" },
    ]);
    expect(permisosDe(s, instancia)).toEqual([]);
  });

  it("la validación rechaza desconocidos, protegidos, alta, alcances reservados y repetidos", () => {
    const errores = validarPerfilPersonalizado([
      { permiso: "nada", alcance: "todos" },
      { permiso: "auditoria.ver", alcance: "todos" },
      { permiso: "equipo.alta", alcance: "todos" },
      { permiso: "pedidos.ver", alcance: "asignados" },
      { permiso: "pedidos.ver", alcance: "todos" },
    ]);
    expect(errores.map((e) => e.motivo)).toEqual(["desconocido", "protegido", "solo_predefinidos", "alcance_no_disponible", "repetido"]);
  });

  it("clonar cualquier predefinido da un perfil válido", () => {
    for (const clave of PERFILES_SISTEMA) expect(validarPerfilPersonalizado(clonarPerfil(clave))).toEqual([]);
  });
});

describe("regresiones de QA", () => {
  it("un rol compuesto o desconocido no concede, ni con perfil", () => {
    for (const rolBase of ["owner,admin", "admin,member", "gerente", ""]) {
      const s = sujeto("admin", { membresia: { organizacionId: "o1", rolBase } });
      expect(permisosDe(s, instancia), rolBase).toEqual([]);
      expect(motivo(s, "conversaciones.ver")).toBe("rol_ilegible");
    }
  });

  it("D-10 abierta: ningún clon ni personalizado anula abonos", () => {
    const concesion = [{ permiso: "abonos.anular", alcance: "todos" }];
    expect(validarPerfilPersonalizado(concesion).map((e) => e.motivo)).toEqual(["solo_predefinidos"]);
    for (const clave of PERFILES_SISTEMA) {
      expect(clonarPerfil(clave).map((c) => c.permiso)).not.toContain("abonos.anular");
    }
    for (const concesiones of [concesion, clonarPerfil("vendedor")]) {
      const s = sujeto(null, {
        perfil: { tipo: "personalizado", concesiones },
        excepciones: [{ permiso: "abonos.anular", efecto: "permitir" }],
      });
      expect(motivo(s, "abonos.anular")).toBe("sin_permiso");
    }
  });
});

describe("credenciales: solo recortan", () => {
  const llave = (s: Sujeto, alcances: string[]) => ({ ...s, credencial: { alcances } });
  const pide = (alcanceCredencial: "contacts.read" | "contacts.update" | "messages.send" | "agent.update" | "pipeline.read") => ({ alcanceCredencial });

  it("no dan a la persona lo que no tiene", () => {
    const s = llave(sujeto("vendedor"), ["contacts.read", "contacts.update", "messages.send", "agent.update"]);
    expect(motivo(s, "agente.configurar", instancia, pide("agent.update"))).toBe("sin_permiso");
  });

  it("exigen el alcance de la superficie y que el permiso lo admita", () => {
    expect(motivo(llave(propietario, ["contacts.read"]), "ventas.operar", instancia, pide("contacts.update"))).toBe("credencial_insuficiente");
    expect(motivo(llave(propietario, ["pipeline.read"]), "ventas.operar", instancia, pide("pipeline.read"))).toBe("concedido");
    expect(motivo(llave(propietario, ["contacts.read"]), "contactos.editar", instancia, pide("contacts.read"))).toBe("credencial_insuficiente");
    expect(motivo(llave(propietario, ["contacts.read"]), "ventas.operar")).toBe("credencial_insuficiente");
  });

  it("los protegidos y lo sin alcance declarado nunca se ejercen con llave", () => {
    const s = llave(propietario, ["contacts.read", "contacts.update", "messages.send", "agent.update"]);
    for (const p of PERMISOS.filter((x) => !definicionDe(x).credencial)) {
      for (const a of ["contacts.read", "contacts.update", "messages.send", "agent.update"] as const) {
        expect(evaluar(s, p, instancia, pide(a)).permitido, p).toBe(false);
      }
    }
  });

  it("sin la API encendida no vale ninguna", () => {
    const sinApi = { ...instancia, modulos: { ...instancia.modulos, api: false } };
    expect(motivo(llave(propietario, ["contacts.read"]), "contactos.ver", sinApi, pide("contacts.read"))).toBe("modulo_apagado");
  });
});

describe("alta operativa", () => {
  const admin = sujeto("admin");

  it("Admin solo asigna Vendedor o Bodega; el propietario, cualquiera", () => {
    expect(puedeAsignarEnAlta(admin, "vendedor", instancia)).toBe(true);
    expect(puedeAsignarEnAlta(admin, "bodega", instancia)).toBe(true);
    for (const destino of ["supervisor", "admin", "personalizado"] as const) {
      expect(puedeAsignarEnAlta(admin, destino, instancia), destino).toBe(false);
      expect(puedeAsignarEnAlta(propietario, destino, instancia), destino).toBe(true);
    }
  });

  it("no supera sus propios permisos, y retirada la excepción no asigna nada", () => {
    const con = (permiso: string) => sujeto("admin", { excepciones: [{ permiso, efecto: "denegar" }] });
    expect(puedeAsignarEnAlta(con("pedidos.operar"), "vendedor", instancia)).toBe(false);
    expect(puedeAsignarEnAlta(con("equipo.alta"), "vendedor", instancia)).toBe(false);
    expect(puedeAsignarEnAlta(sujeto("supervisor"), "vendedor", instancia)).toBe(false);
  });
});
