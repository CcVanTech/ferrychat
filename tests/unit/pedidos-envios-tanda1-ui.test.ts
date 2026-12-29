import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { filtrosActivos } from "@/components/orders/barra-pedidos";
import { etiquetaDeFiltros } from "@/components/lista/boton-filtros";
import { formaDeConteo } from "@/components/ui/insignia-conteo";
import { ChipsDeEnvio, type Envio } from "@/components/orders/envio-partes";
import { vistaPorDefecto, vistaPermitida } from "@/lib/pedidos-vista";
import { ETIQUETA_DE_ENVIO } from "@/lib/envios";
import { ETIQUETA_COBRO } from "@/lib/cobro";

const fuente = (ruta: string) => readFileSync(ruta, "utf8");

/**
 * Tanda 1 — maqueta aprobada «pedidos-envios-propuestas.html» (pestaña Elegido).
 * Guardarraíles de fuente: lo visual se mide en `pnpm e2e envios` y `pnpm e2e pedidos`.
 */
describe("Envíos: tarjeta B3 con «⋯» (C2) y su menú", () => {
  const tab = fuente("src/components/orders/envios-tab.tsx");
  const partes = fuente("src/components/orders/envio-partes.tsx");

  it("el menú trae Ver detalle, Marcar En camino, Llamar y WhatsApp, o «Sin teléfono»", () => {
    for (const t of ["Ver detalle", "Marcar En camino", "Volver a Por enviar", "Llamar", "WhatsApp", "Sin teléfono"]) expect(partes).toContain(t);
    expect(partes).toContain('aria-haspopup="menu"');
    expect(partes).toContain('role="menu"');
    expect(partes).toContain('"Escape"');
  });

  it("C2: «⋮» sin recuadro (32 px, área ≥ 44) con tooltip «Acciones» y aria-label «Acciones de PED-…»", () => {
    expect(partes).toContain("className={CLASE_BOTON_PUNTOS}");
    expect(partes).toContain('texto="Acciones"');
    expect(partes).toContain("aria-label={`Acciones de ${folio}, ${e.contactName}`}");
    expect(partes).toContain("EllipsisVertical");
    expect(tab).not.toContain("124px");
  });

  it("los chips distinguen «Por cobrar» de «Por enviar»; el resto de la app conserva «Pendiente» en el cobro", () => {
    expect(partes).toContain('cobro.estado === "pendiente" ? "Por cobrar"');
    expect(ETIQUETA_DE_ENVIO.pendiente).toBe("Por enviar");
    expect(ETIQUETA_COBRO.pendiente).toBe("Pendiente");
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

  it("la rejilla llena el contenedor con columnas de 300 px repartidas en 1fr (sin huecos a la derecha)", () => {
    const css = fuente("src/app/globals.css");
    expect(css).toContain("grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr));");
    expect(css).toContain("align-items: stretch;");
    expect(css).toContain("gap: 12px;");
    // Las columnas se reparten el ancho disponible: no hay columnas fijas ni hueco a la derecha con 1–2 tarjetas.
    expect(css).not.toContain("repeat(auto-fill, minmax(min(100%, 310px), 310px))");
    expect(css).not.toContain("justify-content: start;");
    // La regla de una sola columna ya la da min(100%, 300px): no hace falta la container query aparte.
    expect(css).not.toContain("@container envios-lista (max-width: 631px)");
  });

  it("las tarjetas reservan las mismas zonas y recortan en una/dos líneas para medir todas lo mismo", () => {
    const tarjeta = tab.slice(tab.indexOf("function FilaDeEnvio"), tab.indexOf("function TablaDeEnvios"));
    // Nombre en una línea con puntos suspensivos; folio visible aparte.
    expect(tarjeta).toContain("min-w-0 flex-1 truncate text-[15px] font-bold");
    expect(tarjeta).not.toContain("break-words text-[15px]");
    // Chips en una zona reservada: una línea si la tarjeta alcanza, dos por debajo del umbral (container query en la tarjeta).
    expect(tarjeta).toContain("tarjeta-envio");
    expect(tarjeta).toContain('className="envios-chips"');
    const css = fuente("src/app/globals.css");
    expect(css).toContain(".tarjeta-envio { container: envio-tarjeta / inline-size; }");
    expect(css).toContain(".envios-chips { align-content: flex-start; min-height: 22px; }");
    expect(css).toContain("@container envio-tarjeta (max-width: 287.5px) {");
    expect(css).toContain(".envios-chips { min-height: 47px; }");
    // Dirección en dos líneas como máximo, con el sitio reservado aunque falte.
    expect(tarjeta.match(/line-clamp-2/g)).toHaveLength(1);
    expect(tarjeta.match(/min-h-\[36px\]/g)?.length).toBeGreaterThanOrEqual(2);
    // Saldo abajo a la derecha, con el sitio reservado aunque no haya (invisible y fuera del árbol accesible).
    expect(tarjeta).toContain('aria-hidden={monto === null ? true : undefined}');
    expect(tarjeta).toContain('monto === null && "invisible"');
    // Artículos: máximo fijo de líneas y «+N más»; la lista completa queda para lectores de pantalla.
    expect(tab).toContain("const LINEAS_DE_ARTICULOS = 2;");
    expect(tarjeta).toContain("LINEAS_DE_ARTICULOS");
    expect(tarjeta).toContain("{restantes > 0 && <span className=\"truncate font-semibold\">+{restantes} más</span>}");
    expect(tarjeta).toContain("<span className=\"sr-only\">Artículos: {articulos.map(textoDeArticulo).join(\"; \")}</span>");
    expect(tarjeta).toContain("min-h-[32px]");
  });

  it("soloLogistica oculta el chip de cobro en tarjetas y tabla; conserva pedido, envío y cobro autorizado", () => {
    const envio: Envio = {
      id: "ord_cobro", contactName: "Cliente ficticio", status: "confirmado",
      deliveryAddress: "Calle 1", deliveryDate: null, shipDate: null,
      shipmentState: "pendiente", currency: "MXN", totalMinor: 2500,
      cobro: { pagadoMinor: 0, saldoMinor: 2500, estado: "pendiente" },
    };
    const oculto = renderToStaticMarkup(createElement(ChipsDeEnvio, { envio, soloLogistica: true }));
    expect(oculto).toContain("Confirmado");
    expect(oculto).toContain("Por enviar");
    expect(oculto).not.toContain("Por cobrar");
    expect(oculto).not.toContain("Cobro:");
    const autorizado = renderToStaticMarkup(createElement(ChipsDeEnvio, { envio }));
    expect(autorizado).toContain("Confirmado");
    expect(autorizado).toContain("Por enviar");
    expect(autorizado).toContain("Por cobrar");
    expect(autorizado).toContain("Cobro:");
    // Tarjeta y tabla pasan el modo logística al mismo componente de chips.
    expect(tab.match(/<ChipsDeEnvio envio=\{e\} soloLogistica=\{soloLogistica\}/g)).toHaveLength(2);
  });

  it("el ítem del menú tiene radio de 8 px (no la píldora de rounded-lg) y el menú deja 4 px de margen", () => {
    expect(partes).toContain("rounded-[8px] px-2.5");
    expect(partes).not.toMatch(/CLASE_ITEM = "[^"]*\brounded-lg\b/);
    expect(partes).toContain("rounded-xl border border-border-strong bg-popover p-1 shadow-lg");
  });

  it("quita el subtítulo «Pedidos a domicilio por día de despacho.»", () => {
    expect(tab).not.toContain("Pedidos a domicilio por día de despacho");
  });

  it("usa la barra de lote única (toolbar «Acciones de la selección») y ya no la fila fija «Seleccionar todos»", () => {
    expect(tab).toContain("<BarraDeLote");
    expect(tab).not.toContain('aria-label="Acciones sobre los envíos elegidos"');
    expect(tab).not.toMatch(/<label[^>]*>\s*<CasillaSeleccion[^>]*etiqueta="Seleccionar todos"/);
    expect(tab).not.toContain("casillaTodos");
    const barra = fuente("src/components/lista/barra-de-lote.tsx");
    expect(barra).toContain('aria-label="Acciones de la selección"');
    expect(barra).toContain('"toolbar"');
    expect(barra).toContain("Cancelar");
    expect(barra).toContain("textoSeleccionados(seleccionados)");
  });

  it("la barra de lote SUSTITUYE a la de herramientas (ranura): sin hueco reservado con 0 y sin desplazamiento con ≥ 1", () => {
    const barra = fuente("src/components/lista/barra-de-lote.tsx");
    // Sin reserva de altura, sin versión «vacía» de la barra ni transiciones: con 0 no existe.
    expect(barra).not.toContain("min-h-14");
    expect(barra).not.toContain("invisible opacity-0");
    expect(barra).not.toContain("min-w-[8.5rem]");
    expect(barra).not.toContain('data-lote={activa ? "activa" : "vacia"}');
    expect(barra).not.toContain("transition-");
    expect(barra).toContain("max-md:hidden"); // «Seleccionar todos» no se muestra en móvil
    // El listado se la entrega a su barra solo con selección; la barra de herramientas sigue maquetada (misma altura) pero invisible.
    expect(tab).toContain("reemplazo={n > 0 ? (");
    expect(tab).not.toMatch(/<div[^>]*ref=\{barra\}[^>]*className="mt-2"/);
    const listado = fuente("src/components/lista/barra-listado.tsx");
    expect(listado).toContain("reemplazo?: ReactNode");
    expect(listado).toContain("[&>:not(.bl-conmutador):not(.bl-reemplazo)]:invisible");
    expect(listado).toContain('className={cn("bl-conmutador ml-auto flex shrink-0 items-center gap-2", claseConmutador)}'); // el conmutador no se mueve (la pestaña decide si se oculta)
    expect(listado).toContain("absolute inset-x-0 top-1/2 z-10 -translate-y-1/2"); // flota centrada: no suma alto
    expect(listado).toContain("if (sustituida.current) return;"); // «/» no enfoca el buscador oculto
    const css = fuente("src/app/globals.css");
    expect(css).toContain(".barra-pedidos .barra-lote");
    expect(css).toMatch(/\.barra-lote \{[^}]*pointer-events: none/);
    expect(css).toContain("--bl-conmutador");
  });

  it("el recuento se anuncia con una región aria-live persistente y el foco vuelve al buscador al cancelar", () => {
    expect(fuente("src/components/lista/barra-de-lote.tsx")).toContain('role="status" aria-live="polite" className="sr-only"');
    expect(tab).toContain("<AnuncioDeSeleccion seleccionados={n} />");
    expect(tab).toContain("input[type=\"search\"]");
    // Los controles de la barra de herramientas no están disponibles mientras dura la selección (visibility: hidden); nada se desmonta, así que el texto se conserva.
    expect(tab).toContain("hayFiltros={hayFiltros} onLimpiar");
  });

  it("Escape cancela la selección desde la lista y desde la barra", () => {
    expect(tab.match(/alEscape\(ev, n, cancelarSeleccion\)/g)).toHaveLength(2);
    expect(tab).toContain("el primer Escape solo lo cierra");
    expect(fuente("src/components/lista/barra-de-lote.tsx")).toContain('ev.key !== "Escape"');
  });

  it("en la forma estrecha las acciones van en su propia fila, a la izquierda del conmutador", () => {
    const css = fuente("src/app/globals.css");
    expect(css).toContain(".barra-pedidos .barra-lote .bll-acciones { order: 3; flex-basis: 100%; padding-right: var(--bl-conmutador); pointer-events: none; }");
    expect(fuente("src/components/lista/barra-de-lote.tsx")).toContain('className="bll-acciones"');
    // El conmutador ya no está en esta fila: sube a la barra de filtros.
    expect(tab).not.toContain('className="order-2 ml-auto md:order-3 md:ml-0"');
  });

  it("«Imprimir» y «Más acciones» son hijos de la barra y su recuento se anuncia con textoSeleccionados", () => {
    expect(tab).toContain("etiquetaDeImpresion(n)");
    expect(tab).toContain("aria-controls={idExtras}");
    expect(fuente("src/components/lista/barra-de-lote.tsx")).toContain("textoSeleccionados(seleccionados)");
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
    expect(tab).toContain('etiqueta="Seleccionar todos"'); // maestra del encabezado de la tabla
    expect(fuente("src/components/lista/vista-conmutable.tsx")).toContain('etiqueta="Seleccionar todos"');
  });

  it("la tabla tiene th scope=col y selección compartida con las tarjetas", () => {
    expect(tab).toContain('scope="col"');
    expect(tab).toContain("TablaDeEnvios");
    expect(tab).toContain("seleccion={seleccion}");
  });

  it("la tabla lleva la maestra en el encabezado (th scope=col de 44 px) y su estado parcial", () => {
    expect(tab).toContain('<th scope="col" className="te-maestra w-11 p-0 font-bold">');
    expect(tab).toContain("<CasillaMaestra estado={estadoDeLaMaestra}");
    expect(fuente("src/components/lista/barra-de-lote.tsx")).toContain("indeterminada={estado === \"parcial\"}");
    // La maestra del encabezado solo existe con la tabla visible (≥ 760 px); ya no hay versión de tarjetas de la tabla.
    expect(fuente("src/app/globals.css")).not.toContain(".envios-tabla thead th");
  });

  it("la casilla de la tarjeta va arriba a la derecha, visible con selección; «⋮» se aparta y «Saldo» va abajo", () => {
    const tarjeta = tab.slice(tab.indexOf("function FilaDeEnvio"), tab.indexOf("function TablaDeEnvios"));
    expect(tarjeta).toContain("<SeleccionEnEsquina visible={seleccionando}");
    expect(tarjeta.indexOf("{e.contactName}")).toBeLessThan(tarjeta.indexOf("<SeleccionEnEsquina"));
    expect(tarjeta.indexOf("<SeleccionEnEsquina")).toBeLessThan(tarjeta.indexOf("<MenuAcciones"));
    expect(tarjeta).toContain('seleccionando && "invisible"');
    expect(tarjeta).toContain("peer-has-[:focus-visible]:opacity-0");
    expect(tarjeta).toContain("pr-[calc(var(--area-seleccion)-8px)]"); // el nombre no pasa por debajo
    expect(tarjeta.indexOf("{direccion}")).toBeLessThan(tarjeta.indexOf(">Saldo<"));
    expect(tarjeta).not.toContain("<CasillaSeleccion");
    expect(tab).toContain("seleccionando={n > 0}");
    expect(tab).toContain("before:-inset-[13px]"); // filas de la tabla
  });

  it("la búsqueda es en el cliente: no hay endpoints nuevos", () => {
    expect(tab).toContain('"/api/orders/shipments"');
    expect(tab).not.toMatch(/fetch\("\/api\/orders\/[^s]/);
  });

  it("solo usa colores de token (sin hex ni text-white)", () => {
    for (const ruta of ["src/components/orders/envios-tab.tsx", "src/components/orders/envio-partes.tsx", "src/components/orders/chip-con-icono.tsx", "src/components/orders/barra-pedidos.tsx", "src/components/lista/conmutador-vista.tsx", "src/components/lista/boton-filtros.tsx", "src/components/ui/insignia-conteo.tsx"]) {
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
    expect(barra).toContain("<BotonFiltros");
    expect(barra).toContain("activos={nFiltros}");
    expect(barra).not.toContain("Filtros ({nFiltros})");
  });

  it("el botón «Filtros» compartido con Inventario: píldora, insignia solo con filtros y nombre accesible", () => {
    const boton = fuente("src/components/lista/boton-filtros.tsx");
    expect(boton).toContain("h-[38px]");
    expect(boton).toContain("before:-inset-y-[4px]"); // área táctil de 44 px (38 - 2 de borde + 8)
    expect(boton).toContain("rounded-full");
    expect(boton).toContain("bg-primary text-primary-foreground");
    expect(boton).toContain("{n > 0 && <InsigniaConteo cantidad={n} tamano=\"sm\" />}");
    expect(boton).not.toContain("(0)");
    expect(etiquetaDeFiltros(0)).toBe("Filtros");
    expect(etiquetaDeFiltros(2)).toBe("Filtros, 2 activos");
    expect(formaDeConteo(9)).toBe("circulo");
    expect(formaDeConteo(10)).toBe("capsula");
    expect(fuente("src/components/inventory/inventory-client.tsx")).toContain("<BotonFiltros activos={nFiltros}");
    expect(fuente("src/components/orders/envios-tab.tsx")).toContain("<InsigniaConteo cantidad={n} />");
  });

  it("«Con saldo» es un botón-chip (aria-pressed) y «Limpiar» solo aparece con filtros", () => {
    expect(barra).toContain("aria-pressed={activo}");
    expect(barra).toContain("{hayFiltros && <EnlaceLimpiar");
    expect(barra).toContain(">\n      Limpiar filtros\n");
  });

  it("«Filtros» cuenta estado, entrega y fecha distintos del defecto", () => {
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
 * Tanda 1 (Envíos): una sola medida decide la forma de la pestaña, el área de contenido de `.envios-raiz`.
 * ≥ 760 px: conmutador y tabla. < 760 px: solo tarjetas, el conmutador sale del árbol (display: none) y la
 * preferencia «tabla» se conserva guardada. Las dos reglas usan el mismo `@container` (complementarias).
 * La medida real (ventana, 759 y 760) se comprueba en `pnpm e2e envios`.
 */
describe("Envíos: conmutador y tabla por el ancho del área de contenido (760 px)", () => {
  const tab = fuente("src/components/orders/envios-tab.tsx");
  const css = fuente("src/app/globals.css");

  it("una sola raíz medible (container inline-size con nombre) y el resto la consulta", () => {
    expect(css).toContain(".envios-raiz { container: envios-raiz / inline-size; }");
    expect(tab).toContain('<div ref={raiz} className="envios-raiz flex min-h-0 min-w-0 flex-1 flex-col">');
    // La tabla ya no mide por su propio contenedor (dos medidas podían discrepar).
    expect(css).not.toContain("container: envios-tabla");
    expect(css).not.toContain("@container envios-tabla");
  });

  it("por debajo de 760 px oculta el conmutador y la tabla con el mismo @container que la complementaria", () => {
    expect(css).toContain("@container envios-raiz (max-width: 759px) {");
    expect(css).toContain("@container envios-raiz not (max-width: 759px) {");
    expect(css).toContain(".envios-raiz .envios-conmutador { display: none; }");
    expect(css).toContain(".envios-raiz .envios-tabla { display: none; }");
    expect(css).toContain(".envios-raiz .envios-cedida { display: none; }");
  });

  it("sin conmutador la barra de lote no reserva el sitio de la píldora", () => {
    expect(css).toContain(".envios-raiz .barra-pedidos .barra-lote { --bl-conmutador: 0rem; }");
  });

  it("el conmutador lleva la clase que la pestaña oculta y la tabla no se monta sin preferencia «tabla»", () => {
    expect(tab).toContain('claseConmutador="envios-conmutador"');
    expect(tab).toContain('{vista === "tabla" && visibles.length > 0 && (');
  });

  it("con preferencia «tabla» las tarjetas siguen montadas (cede la tabla desde 760 px) y la preferencia no se borra", () => {
    expect(tab).toContain('className={cn("space-y-1.5", vista === "tabla" && "envios-cedida")}');
    expect(tab).toContain('guardarVistaPedidos(siguiente, "envios")');
    expect(tab).not.toContain("removeItem");
  });

  it("la lista se espacia con gap (no space-y): una vista oculta no deja margen fantasma", () => {
    expect(tab).toContain("envios-lista flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto");
    expect(tab).not.toContain("envios-lista min-h-0 flex-1 space-y-3");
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
