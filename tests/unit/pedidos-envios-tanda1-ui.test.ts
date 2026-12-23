import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { filtrosActivos } from "@/components/orders/barra-pedidos";
import { vistaPorDefecto, vistaPermitida } from "@/lib/pedidos-vista";

const fuente = (ruta: string) => readFileSync(ruta, "utf8");

/**
 * Tanda 1 — maqueta aprobada «pedidos-envios-propuestas.html» (pestaña Elegido).
 * Guardarraíles de fuente: lo visual se mide en `pnpm e2e envios` y `pnpm e2e pedidos`.
 */
describe("Envíos: tarjeta B3 con «⋯» (C2) y su menú", () => {
  const tab = fuente("src/components/orders/envios-tab.tsx");
  const partes = fuente("src/components/orders/envio-partes.tsx");

  it("el menú trae Ver detalle, Marcar En camino, Llamar y WhatsApp, o «Sin teléfono»", () => {
    for (const t of ["Ver detalle", "Marcar En camino", "Volver a Pendiente", "Llamar", "WhatsApp", "Sin teléfono"]) expect(partes).toContain(t);
    expect(partes).toContain('aria-haspopup="menu"');
    expect(partes).toContain('role="menu"');
    expect(partes).toContain('"Escape"');
  });

  it("C2: botón de solo icono de 44 × 44 con tooltip «Acciones» y aria-label «Acciones de PED-…»", () => {
    expect(partes).toContain("h-11 w-11");
    expect(partes).toContain('texto="Acciones"');
    expect(partes).toContain("aria-label={`Acciones de ${folio}, ${e.contactName}`}");
    expect(partes).toContain("MoreHorizontal");
    expect(tab).not.toContain("124px");
  });

  it("menú en un portal con foco que sigue al puntero y anillo solo con :focus-visible", () => {
    expect(partes).toContain("createPortal");
    expect(partes).toContain("group-data-[puntero=true]:focus-visible:ring-0");
    expect(partes).toContain("focus-visible:ring-inset");
    expect(partes).toContain("focus:bg-subtle");
    expect(partes).toContain("window.innerHeight");
  });

  it("ninguna tarjeta lleva `title` nativo (taparía la barra de selección)", () => {
    for (const f of [tab, partes, fuente("src/components/orders/chip-con-icono.tsx")]) expect(f).not.toMatch(/<(span|li|div|button|a|td)\b[^>]*\stitle=/);
  });

  it("la rejilla de tarjetas es auto-fill de 320 px con 1fr para que todas midan igual", () => {
    expect(fuente("src/app/globals.css")).toContain("repeat(auto-fill, minmax(min(100%, 320px), 1fr))");
  });

  it("el ítem del menú tiene radio de 8 px (no la píldora de rounded-lg) y el menú deja 4 px de margen", () => {
    expect(partes).toContain("rounded-[8px] px-2.5");
    expect(partes).not.toMatch(/CLASE_ITEM = "[^"]*\brounded-lg\b/);
    expect(partes).toContain("rounded-xl border border-border-strong bg-popover p-1 shadow-lg");
  });

  it("la barra de selección no tiene caja: sin borde, fondo de tarjeta ni sombra", () => {
    expect(tab).toContain('aria-label="Acciones sobre los envíos elegidos" className="mt-2 min-h-11"');
    expect(tab).not.toMatch(/aria-label="Acciones sobre los envíos elegidos" className="[^"]*(border|bg-card|shadow)/);
  });

  it("en móvil, con 0 seleccionados los botones no ocupan fila (sin hueco); en escritorio se reserva su espacio", () => {
    expect(tab).toContain('n === 0 ? "hidden md:flex md:invisible md:opacity-0" : "flex basis-full"');
    // El conmutador ya no está en esta fila: sube a la barra de filtros.
    expect(tab).not.toContain('className="order-2 ml-auto md:order-3 md:ml-0"');
  });

  it("«Imprimir» y «Más acciones» se ocultan sin selección reservando su espacio, y se anuncia el cambio", () => {
    expect(tab).toContain('aria-live="polite"');
    expect(tab).toContain("textoSeleccionados(n)");
    expect(tab).toContain("motion-reduce:transition-none");
  });

  it("el conmutador es el único de la app: píldora de iconos, grupo de radios, tooltip y vista recordada", () => {
    expect(tab).toContain('<ConmutadorVista etiqueta="Vista de envíos"');
    expect(tab).not.toContain("variante=");
    expect(tab).toContain('leerVistaPedidos("envios")');
    const c = fuente("src/components/lista/conmutador-vista.tsx");
    expect(c).toContain('role="radiogroup"');
    expect(c).toContain('role="radio"');
    expect(c).toContain("aria-checked");
    expect(c).toContain("ArrowRight");
    expect(c).toContain("<Tooltip");
    expect(c).toContain("bg-brand-tint text-brand-ink");
    expect(fuente("src/components/lista/vista-conmutable.tsx")).toContain("<ConmutadorVista");
  });

  it("las casillas se llaman «Seleccionar …» y la maestra «Seleccionar todos» (sin «Elegir»)", () => {
    expect(tab).toContain("`Seleccionar ${folio}`");
    // Solo el texto que ve o lee la persona («Elegir …», «>Elegir<»); los nombres de props (`onElegir`) no cuentan.
    expect(tab).not.toMatch(/Elegir \$\{|>Elegir</);
    expect(tab).not.toContain("Seleccionar todos los envíos");
    expect(fuente("src/components/lista/vista-conmutable.tsx")).toContain('etiqueta="Seleccionar todos"');
  });

  it("la tabla tiene th scope=col y selección compartida con las tarjetas", () => {
    expect(tab).toContain('scope="col"');
    expect(tab).toContain("TablaDeEnvios");
    expect(tab).toContain("seleccion={seleccion}");
  });

  it("la búsqueda es en el cliente: no hay endpoints nuevos", () => {
    expect(tab).toContain('"/api/orders/shipments"');
    expect(tab).not.toMatch(/fetch\("\/api\/orders\/[^s]/);
  });

  it("solo usa colores de token (sin hex ni text-white)", () => {
    for (const ruta of ["src/components/orders/envios-tab.tsx", "src/components/orders/envio-partes.tsx", "src/components/orders/chip-con-icono.tsx", "src/components/orders/barra-pedidos.tsx", "src/components/lista/conmutador-vista.tsx"]) {
      const f = fuente(ruta);
      expect(f, ruta).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(f, ruta).not.toContain("text-white");
    }
  });
});

describe("Pedidos: barra por ancho del contenido", () => {
  const css = fuente("src/app/globals.css");
  const barra = fuente("src/components/orders/barra-pedidos.tsx");

  it("usa container query de 1100 px sobre el contenedor, no media query de la ventana", () => {
    expect(css).toContain("@container barra-pedidos (min-width: 1100px)");
    expect(css).toContain(".barra-pedidos { container: barra-pedidos / inline-size; }");
    expect(barra).toContain("Filtros ({nFiltros})");
  });

  it("«Con saldo» es un botón-chip (aria-pressed) y «Limpiar» solo aparece con filtros", () => {
    expect(barra).toContain("aria-pressed={activo}");
    expect(barra).toContain("{hayFiltros && <EnlaceLimpiar");
    expect(barra).toContain(">\n      Limpiar filtros\n");
  });

  it("«Filtros (n)» cuenta estado, entrega y fecha distintos del defecto", () => {
    const base = { filtro: "todos", filtroEntrega: "todas", fecha: { tipo: "todas" as const }, valorTodos: "todos", entregaTodos: "todas" };
    expect(filtrosActivos(base)).toBe(0);
    expect(filtrosActivos({ ...base, filtro: "confirmado" })).toBe(1);
    expect(filtrosActivos({ ...base, filtro: "confirmado", filtroEntrega: "domicilio", fecha: { tipo: "hoy" as const } })).toBe(3);
  });
});

describe("Pedidos: fila R2-b", () => {
  const cliente = fuente("src/components/orders/orders-client.tsx");
  const css = fuente("src/app/globals.css");

  it("72 px, columna derecha de 96 px (80 px en caja estrecha), 7 px entre total y saldo", () => {
    expect(cliente).toContain('claseFila="h-[72px]');
    expect(cliente).toContain("r2-lado flex w-24");
    expect(cliente).toContain("gap-[7px]");
    expect(cliente).toContain("gap-x-4");
    expect(css).toContain(".fila-r2 .r2-lado { width: 5rem; }");
  });

  it("el hueco del saldo se reserva aunque no haya saldo", () => {
    expect(cliente).toContain('!saldo && "invisible"');
  });
});

describe("Envíos: vista recordada", () => {
  it("abre en tarjetas por defecto y admite la tabla", () => {
    expect(vistaPorDefecto("envios")).toBe("tarjetas");
    expect(vistaPermitida("tabla", true)).toBe("tabla");
  });
});

/**
 * Barra de listado estándar: sin fila superior ni pista «/ para buscar»; el conmutador vive dentro de la barra
 * (una sola implementación, `BarraListado`) y el atajo «/» sigue enfocando el buscador.
 */
describe("Barra de listado: conmutador en la barra y atajo «/» sin pista", () => {
  const lista = fuente("src/components/lista/vista-conmutable.tsx");
  const barra = fuente("src/components/lista/barra-listado.tsx");
  const atajos = fuente("src/lib/atajos.ts");

  it("no hay pista «para buscar» ni fila superior con borde en ningún listado", () => {
    for (const ruta of [
      "src/components/lista/vista-conmutable.tsx", "src/components/lista/barra-listado.tsx",
      "src/components/orders/barra-pedidos.tsx", "src/components/orders/envios-tab.tsx",
      "src/components/inventory/inventory-client.tsx", "src/components/inventory/movimientos.tsx",
    ]) expect(fuente(ruta)).not.toMatch(/para buscar/);
    expect(lista).not.toContain("justify-between gap-2 border-b bg-background pb-2");
  });

  it("el conmutador llega a la barra como slot y se pinta una sola vez", () => {
    expect(lista.match(/<ConmutadorVista/g)).toHaveLength(1);
    expect(lista).toContain("barra({ conmutador:");
    expect(barra).toContain("{conmutador &&");
    expect(fuente("src/components/orders/barra-pedidos.tsx")).toContain("conmutador={conmutador}");
    expect(fuente("src/components/orders/envios-tab.tsx")).toMatch(/conmutador=\{<ConmutadorVista etiqueta="Vista de envíos"/);
  });

  it("«/» enfoca el buscador (salvo escribiendo en un campo) y la hoja del «?» lo enseña", () => {
    expect(barra).toContain('e.key !== "/"');
    expect(barra).toContain("esEditable(e.target)");
    expect(barra).toContain("inputRef.current?.focus()");
    expect(atajos).toContain('que: "Buscar en la lista", donde: "Listados"');
    expect(fuente("src/components/atajos-globales.tsx")).toContain('"Listados"');
  });
});
