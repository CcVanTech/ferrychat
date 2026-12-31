import { describe, expect, it } from "vitest";
import { cambiosEntre, conInterruptor, loTiene, motivosDe, permisosPrevistos, requisitoQueFalta } from "@/lib/equipo-vista";
import { CATALOGO, definicionDe, dependientesDe, PERMISOS, requisitosDe, type Permiso } from "@/lib/permisos/catalogo";
import { evaluar, type Sujeto } from "@/lib/permisos/evaluar";
import { EQUIPO_TRANSITORIO, PERMISOS_PERFIL, PERFILES_SISTEMA, validarPerfilPersonalizado } from "@/lib/permisos/perfiles";
import { permiteRutaSesion } from "@/server/permisos/guardas";
import type { Efectivos } from "@/server/permisos/efectivos";

/** Fuente de verdad esperada: cambiarla es cambiar la autorización. */
const TABLA: Partial<Record<Permiso, Permiso[]>> = {
  "equipo.alta": ["equipo.ver"],
  "conversaciones.responder": ["conversaciones.ver"],
  "conversaciones.eliminar": ["conversaciones.ver"],
  "respuestas.gestionar": ["conversaciones.ver"],
  "contactos.editar": ["contactos.ver"],
  "contactos.importar": ["contactos.ver"],
  "contactos.exportar": ["contactos.ver"],
  "pedidos.operar": ["pedidos.ver"],
  "promociones.aplicar": ["pedidos.ver"],
  "promociones.gestionar": ["promociones.aplicar"],
  "abonos.registrar": ["pedidos.ver"],
  "abonos.anular": ["pedidos.ver"],
  "etiquetas.ver_saldo": ["envios.operar"],
  "pedidos.autorizar_bajo_costo": ["pedidos.ver"],
  "inventario.existencias": ["inventario.ver"],
  "inventario.precios": ["inventario.ver"],
  "inventario.costos": ["inventario.ver"],
  "inventario.catalogo": ["inventario.ver"],
};

const modulos = { pedidos: true, agenda: true, api: true };
const instancia = { organizacionId: "o", modulos };
const todo = PERMISOS.filter((p) => !definicionDe(p).protegido);
const sujeto = (cambios: Partial<Sujeto> = {}): Sujeto => ({
  usuarioId: "u",
  membresia: { organizacionId: "o", rolBase: "member" },
  perfil: { tipo: "personalizado", concesiones: todo.map((permiso) => ({ permiso, alcance: "todos" })) },
  excepciones: [],
  ...cambios,
});
const denegar = (permiso: Permiso) => sujeto({
  perfil: { tipo: "sistema", clave: "admin" },
  excepciones: [{ permiso, efecto: "denegar" }],
});

describe("123 — dependencias entre permisos", () => {
  it("la tabla del catálogo es la acordada y no tiene ciclos", () => {
    expect(Object.fromEntries(PERMISOS.flatMap((p) => (definicionDe(p).requiere ? [[p, definicionDe(p).requiere]] : []))))
      .toEqual(TABLA);
    for (const p of Object.keys(CATALOGO) as Permiso[]) expect(requisitosDe(p)).not.toContain(p);
  });

  it.each(["conversaciones.ver", "contactos.ver", "pedidos.ver", "inventario.ver", "equipo.ver"] as const)(
    "sin %s ninguno de sus dependientes surte efecto, y al devolverlo vuelven",
    (ver) => {
      const dependientes = dependientesDe(ver).filter((p) => PERMISOS_PERFIL.admin.has(p));
      for (const p of dependientes) {
        expect(evaluar(denegar(ver), p, instancia), p).toEqual({ permitido: false, motivo: "requisito_ausente" });
        expect(evaluar(sujeto({ perfil: { tipo: "sistema", clave: "admin" } }), p, instancia).permitido, p).toBe(true);
      }
    }
  );

  it("ningún predefinido ni el perfil transitorio pierde permisos", () => {
    for (const clave of PERFILES_SISTEMA) {
      for (const p of PERMISOS_PERFIL[clave]) {
        expect(evaluar(sujeto({ perfil: { tipo: "sistema", clave } }), p, instancia).permitido, `${clave} ${p}`).toBe(true);
      }
    }
    const transitorio = sujeto({
      perfil: { tipo: "personalizado", concesiones: EQUIPO_TRANSITORIO.map((permiso) => ({ permiso, alcance: "todos" })) },
    });
    for (const p of EQUIPO_TRANSITORIO) expect(evaluar(transitorio, p, instancia).permitido, p).toBe(true);
  });

  it("envíos no depende de pedidos y el propietario queda intacto", () => {
    expect(evaluar(sujeto({ perfil: { tipo: "sistema", clave: "bodega" } }), "envios.operar", instancia).permitido).toBe(true);
    const dueno = sujeto({ membresia: { organizacionId: "o", rolBase: "owner" }, perfil: null, excepciones: [{ permiso: "pedidos.ver", efecto: "denegar" }] });
    for (const p of PERMISOS) expect(evaluar(dueno, p, instancia).permitido, p).toBe(true);
  });

  it("a la credencial no se le pide el alcance del requisito, pero la persona sí lo necesita", () => {
    const llave = { alcances: ["messages.send"] };
    const exigencia = { alcanceCredencial: "messages.send" } as const;
    expect(evaluar(sujeto({ credencial: llave }), "conversaciones.responder", instancia, exigencia).permitido).toBe(true);
    expect(evaluar({ ...denegar("conversaciones.ver"), credencial: llave }, "conversaciones.responder", instancia, exigencia))
      .toEqual({ permitido: false, motivo: "requisito_ausente" });
  });

  it("con el módulo apagado manda el módulo", () => {
    expect(evaluar(sujeto(), "pedidos.operar", { organizacionId: "o", modulos: { ...modulos, pedidos: false } }))
      .toEqual({ permitido: false, motivo: "modulo_apagado" });
  });

  it("un personalizado incoherente no concede lo dependiente y no se puede guardar", () => {
    const concesiones = [{ permiso: "pedidos.operar", alcance: "todos" }];
    expect(evaluar(sujeto({ perfil: { tipo: "personalizado", concesiones } }), "pedidos.operar", instancia))
      .toEqual({ permitido: false, motivo: "requisito_ausente" });
    expect(validarPerfilPersonalizado(concesiones))
      .toEqual([{ permiso: "pedidos.operar", motivo: "requisito_ausente", requiere: "pedidos.ver" }]);
  });

  it.each([
    ["POST", "/api/conversations/c/messages", "conversaciones.ver"],
    ["PATCH", "/api/contacts/c", "contactos.ver"],
    ["POST", "/api/inventory/i/adjust", "inventario.ver"],
    ["GET", "/api/inventory/export.csv", "inventario.ver"],
    ["GET", "/api/inventory/movements/export.csv", "inventario.ver"],
    ["GET", "/api/inventory/imports/i/backup.csv", "inventario.ver"],
  ] as const)("%s %s se cierra sin %s", (metodo, ruta, ver) => {
    const actor = (s: Sujeto) => ({
      efectivos: {
        perfil: "admin", rolBase: "member",
        permitidos: PERMISOS.filter((p) => evaluar(s, p, instancia).permitido),
      } as unknown as Efectivos,
    });
    expect(permiteRutaSesion(actor(sujeto()), ruta, metodo)).toBe(true);
    expect(permiteRutaSesion(actor(denegar(ver)), ruta, metodo)).toBe(false);
  });

  it("la vista previa da lo mismo que el servidor y el interruptor no crea excepciones de más", () => {
    const persona = { userId: "u", rolBase: "member" };
    const perfil = { tipo: "sistema", clave: "vendedor" } as const;
    const excepciones = [{ permiso: "pedidos.ver", efecto: "denegar" }];
    expect(permisosPrevistos({ ...persona, excepciones }, perfil, modulos))
      .toEqual(PERMISOS.filter((p) => evaluar(sujeto({ perfil, excepciones }), p, instancia).permitido));

    const motivos = (m: ReadonlyMap<string, string>) =>
      motivosDe(persona, perfil, [...m].map(([permiso, efecto]) => ({ permiso, efecto })), modulos);
    const vacio = new Map<string, string>();
    const tiene = (p: Permiso) => (m: ReadonlyMap<string, string>) => loTiene(motivos(m)[p]);
    const apagado = conInterruptor(vacio, vacio, "pedidos.ver", false, tiene("pedidos.ver"));
    expect([...apagado]).toEqual([["pedidos.ver", "denegar"]]);
    expect(motivos(apagado)["abonos.registrar"]).toBe("requisito_ausente");
    expect(requisitoQueFalta("abonos.registrar", motivos(apagado))).toBe("pedidos.ver");
    const devuelto = conInterruptor(vacio, apagado, "pedidos.ver", true, tiene("pedidos.ver"));
    expect(cambiosEntre(vacio, devuelto)).toEqual([]);
    expect(cambiosEntre(apagado, vacio)).toEqual([{ permiso: "pedidos.ver", efecto: "heredar" }]);
  });
});
