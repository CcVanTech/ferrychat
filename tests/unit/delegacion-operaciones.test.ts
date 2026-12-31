import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";
import { casillaDeConjunto, enBloque } from "@/components/ui/selector-operaciones";
import { permisoDeDelegacion, type Permiso } from "@/lib/permisos/catalogo";
import {
  definicionDeOperacion, expandirAlcances, gruposDeOperaciones, IDS_DE_OPERACION, operacionDeRuta, type Operacion,
} from "@/lib/permisos/operaciones";
import { permisosDe, type Sujeto } from "@/lib/permisos/evaluar";
import { normalizarScopes } from "@/server/api-v1/llaves";
import type { Efectivos } from "@/server/permisos/efectivos";
import { operacionesVigentes, recortarPorCredencial } from "@/server/permisos/politica";

/** 143 — Delegación por operación: catálogo único, intersección y compatibilidad. */

const instancia = { organizacionId: "org_1", modulos: { pedidos: true, agenda: true, api: true } };

function persona(
  clave: "admin" | "supervisor" | "vendedor" | "bodega" | "propietario",
  excepciones: Sujeto["excepciones"] = [],
) {
  const rolBase = clave === "propietario" ? "owner" : "member";
  const permitidos = permisosDe({
    usuarioId: "u_1", membresia: { organizacionId: "org_1", rolBase },
    perfil: clave === "propietario" ? null : { tipo: "sistema", clave }, excepciones,
  }, instancia);
  const efectivos = { rolBase, perfil: clave, permitidos } as unknown as Efectivos;
  return { role: rolBase, efectivos };
}

const TODO = ["read", "operate", "send", "configure", "catalog_read", "stock_read", "orders_read", "promos_read"];

describe("catálogo único", () => {
  const raiz = join(process.cwd(), "src/app/api/v1");
  const rutas = (dir: string): string[] => readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? rutas(p) : n === "route.ts" ? [p] : [];
  });

  it("cada verbo de la v1 exige la operación que el catálogo declara para su ruta", () => {
    let vistas = 0;
    for (const archivo of rutas(raiz)) {
      const ruta = "/api/v1/" + relative(raiz, archivo).split(sep).slice(0, -1).join("/").replace(/\[(\w+)\]/g, "{$1}");
      for (const [, metodo, op] of readFileSync(archivo, "utf8").matchAll(/export const (\w+) = withApiKey\("([\w.]+)"/g)) {
        vistas++;
        expect(operacionDeRuta(ruta, metodo!), `${metodo} ${ruta}`).toBe(op);
      }
    }
    expect(vistas).toBeGreaterThan(30);
  });

  it("los paquetes anteriores no ganan operaciones ni se solapan", () => {
    const repartidas = TODO.flatMap((p) => expandirAlcances([p]));
    expect(new Set(repartidas).size).toBe(repartidas.length);
    expect(expandirAlcances(["promos_read"])).toEqual(["promotions.read"]);
    expect(expandirAlcances(["read"])).not.toContain("promotions.read");
  });

  it("una operación suelta no obliga a leer ni arrastra nada", () => {
    expect(normalizarScopes(["promotions.read"])).toEqual(["promotions.read"]);
    expect(normalizarScopes(["contacts.update"])).toEqual(["contacts.update"]);
  });
});

describe("persona vigente ∩ delegación ∩ concedido", () => {
  it("la propietaria puede delegar todo; el admin, todo lo que tiene", () => {
    expect(operacionesVigentes(persona("propietario"), IDS_DE_OPERACION)).toEqual(IDS_DE_OPERACION);
    expect(operacionesVigentes(persona("admin"), IDS_DE_OPERACION)).toEqual(IDS_DE_OPERACION);
  });

  it("nunca pasa de lo concedido", () => {
    expect(operacionesVigentes(persona("propietario"), ["orders.read"])).toEqual(["orders.read"]);
  });

  it("los predefinidos conservan lo que ya podían delegar", () => {
    expect(operacionesVigentes(persona("bodega"), TODO)).toEqual(["catalog.read", "stock.read", "stock_movements.read"]);
    expect(operacionesVigentes(persona("vendedor"), TODO)).toEqual(expect.arrayContaining(["contacts.update", "promotions.read"]));
  });

  it("poder operar en el CRM no basta sin poder delegarlo, y delegar no da el permiso", () => {
    const sinDelegar = persona("vendedor", [{ permiso: permisoDeDelegacion("promotions.read"), efecto: "denegar" }]);
    expect(sinDelegar.efectivos.permitidos).toContain("promociones.aplicar" as Permiso);
    expect(operacionesVigentes(sinDelegar, ["promos_read"])).toEqual([]);
    const sinPoder = persona("vendedor", [{ permiso: "promociones.aplicar", efecto: "denegar" }]);
    expect(sinPoder.efectivos.permitidos).toContain(permisoDeDelegacion("promotions.read"));
    expect(operacionesVigentes(sinPoder, ["promos_read"])).toEqual([]);
  });

  it("sin política: un miembro conserva lo de antes, sin configuración", () => {
    const miembro = operacionesVigentes({ role: "member" }, IDS_DE_OPERACION);
    expect(miembro).toContain("promotions.read");
    expect(miembro.filter((op) => definicionDeOperacion(op).paquete === "configure")).toEqual([]);
  });

  // Diagnóstico: `whoami` no listaba promociones porque solo `promos_read` (sin
  // marcar y fuera de `read`) abría `promociones.aplicar`, y sin `read` se omitía todo.
  it("las promociones concedidas salen en la vista de la credencial, sin lectura general", () => {
    const duena = persona("propietario");
    const vigentes = operacionesVigentes(duena, ["promotions.read"]);
    expect(vigentes).toEqual(["promotions.read"]);
    expect(recortarPorCredencial(duena.efectivos, vigentes).permitidos).toEqual(["promociones.aplicar"]);
    expect(recortarPorCredencial(duena.efectivos, operacionesVigentes(duena, ["read"])).permitidos)
      .not.toContain("promociones.aplicar");
  });
});

describe("selector", () => {
  const todas = gruposDeOperaciones(IDS_DE_OPERACION, (op) => op !== "ai.read").flatMap((g) => g.opciones);
  const sensibles = todas.filter((o) => o.sensible).map((o) => o.id as Operacion);

  it("en bloque no entra lo sensible ni lo que no se puede delegar", () => {
    const marcadas = casillaDeConjunto(todas, []).alternar();
    expect(sensibles.length).toBeGreaterThan(0);
    expect(marcadas).toEqual(enBloque(todas));
    for (const id of [...sensibles, "ai.read"]) expect(marcadas).not.toContain(id);
  });

  it("parcial con algo marcado; llena sin las sensibles; al desmarcar se van también", () => {
    expect(casillaDeConjunto(todas, ["contacts.read"])).toMatchObject({ marcada: false, parcial: true, marcadas: 1 });
    const llena = [...enBloque(todas), sensibles[0]!];
    expect(casillaDeConjunto(todas, llena)).toMatchObject({ marcada: true, parcial: false });
    expect(casillaDeConjunto(todas, llena).alternar()).toEqual([]);
  });
});
