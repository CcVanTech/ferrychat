import { readFileSync } from "node:fs";
import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Skeleton, SkeletonDato, SkeletonRegion, RETRASO_ESQUELETO_MS } from "@/components/ui/skeleton";
import {
  EsqueletoContactosLista, EsqueletoEnvios, EsqueletoInventarioLista, EsqueletoMovimientosLista,
  EsqueletoPedidosLista, EsqueletoPipeline, EsqueletoTabla, EsqueletoTarjetas,
} from "@/components/lista/esqueletos";

const fuente = (ruta: string) => readFileSync(ruta, "utf8");

describe("112 — primitivo de skeleton", () => {
  const prim = fuente("src/components/ui/skeleton.tsx");

  it("es decorativo (aria-hidden), anima con motion-reduce y usa tokens", () => {
    expect(prim).toContain("animate-pulse");
    expect(prim).toContain("motion-reduce:animate-none");
    expect(prim).toContain("aria-hidden");
    expect(prim).toContain("bg-secondary");
    expect(prim).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(prim).not.toContain("text-white");
  });

  it("el contenedor tiene un solo role=status con texto para lector de pantalla", () => {
    const Region = SkeletonRegion as unknown as ComponentType<{ texto: string }>;
    const html = renderToStaticMarkup(
      createElement(Region, { texto: "Cargando pedidos…" }, createElement(Skeleton, { className: "h-4 w-10" }))
    );
    expect(html.match(/role="status"/g)).toHaveLength(1);
    expect(html).toContain("Cargando pedidos…");
    expect(html).toContain('class="sr-only"');
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain("animate-pulse");
  });

  it("retrasa el esqueleto ~150 ms para no destellar", () => {
    expect(RETRASO_ESQUELETO_MS).toBe(150);
    expect(prim).toContain("setTimeout(() => setVisible(true), retraso)");
  });

  it("`SkeletonDato` reserva el hueco y el lector oye «Cargando…», no un cero", () => {
    const html = renderToStaticMarkup(createElement(SkeletonDato, { ancho: "w-[68px]" }));
    expect(html).toContain("Cargando…");
    expect(html).toContain('class="sr-only"');
    expect(html).toContain("inline-flex h-4");
    expect(html).not.toContain(">0<");
  });

  it("las piezas de listado tienen la forma real (borde, tarjeta, píldoras y columnas)", () => {
    const lista = renderToStaticMarkup(createElement(EsqueletoPedidosLista, { texto: "Cargando pedidos…", grupos: 1, filas: 2 }));
    expect(lista).toContain("h-[72px]");
    expect(lista).toContain("rounded-xl border bg-card");
    expect(lista).toContain("rounded-full");
    expect(lista).toContain("Cargando pedidos…");
    expect(lista.match(/role="status"/g)).toHaveLength(1);
    const envios = renderToStaticMarkup(createElement(EsqueletoEnvios, { texto: "Cargando envíos…", grupos: 1, filas: 1 }));
    expect(envios).toContain("rounded-2xl border bg-card");
    expect(envios).toContain("Cargando envíos…");
    const invLista = renderToStaticMarkup(createElement(EsqueletoInventarioLista, { texto: "Cargando inventario…" }));
    expect(invLista).toContain("rounded-xl border bg-card");
    const invTarjetas = renderToStaticMarkup(createElement(EsqueletoTarjetas, { texto: "Cargando inventario…" }));
    expect(invTarjetas).toContain("h-[190px]");
    expect(invTarjetas).toContain("border bg-card");
    const mov = renderToStaticMarkup(createElement(EsqueletoMovimientosLista, { texto: "Cargando movimientos…" }));
    expect(mov).toContain("rounded-xl border bg-card");
    const contactos = renderToStaticMarkup(createElement(EsqueletoContactosLista, { texto: "Cargando contactos…" }));
    expect(contactos).toContain("rounded-lg border bg-card");
    const tabla = renderToStaticMarkup(createElement(EsqueletoTabla, { texto: "Cargando inventario…", filas: 3, columnas: 4 }));
    expect(tabla).toContain("rounded-xl");
    const pipeline = renderToStaticMarkup(createElement(EsqueletoPipeline, { texto: "Cargando pipeline…" }));
    expect(pipeline).toContain("w-64");
    expect(pipeline).toContain("Cargando pipeline…");
    const esq = fuente("src/components/lista/esqueletos.tsx");
    expect(esq).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(esq).not.toContain("text-white");
  });
});

describe("112 — solo en la primera carga; al cambiar filtro se conservan las filas", () => {
  const vista = fuente("src/components/lista/vista-conmutable.tsx");

  it("VistaConmutable pinta el esqueleto de la vista tras el retraso y atenúa lo obsoleto sin interacción", () => {
    expect(vista).toContain("useDiferido(cargando && items.length === 0)");
    expect(vista).toContain("obsoleto && \"opacity-60 transition-opacity\"");
    expect(vista).toContain("aria-busy={obsoleto || undefined}");
    expect(vista).toContain("inert={obsoleto || undefined}");
    expect(vista).toContain('vista === "tabla" ? esqueletos?.tabla : vista === "tarjetas" ? esqueletos?.tarjetas : esqueletos?.lista');
  });

  it("los hooks conservan los datos anteriores y exponen `obsoleto` (el contador no pasa por «0 de 0»)", () => {
    for (const ruta of ["src/components/orders/use-lista-paginada.ts", "src/components/inventory/use-lista-paginada-inventario.ts"]) {
      const hook = fuente(ruta);
      expect(hook, ruta).toContain("const obsoleto = datos !== null && !error && (cargando || desfasado);");
      expect(hook, ruta).toContain("return { datos, cargando, error, obsoleto, irA, recargar, reiniciar };");
      expect(hook, ruta).toContain("const desfasado = datos !== null && (datos.clave !== clave || datos.pagina !== pedida);");
      expect(hook, ruta).not.toContain("datos.clave === clave ? datos : null");
    }
  });

  it("cada listado pasa sus esqueletos por vista y solo en la primera carga", () => {
    expect(fuente("src/components/orders/orders-client.tsx")).toContain('<EsqueletoPedidosLista texto="Cargando pedidos…"');
    expect(fuente("src/components/orders/orders-client.tsx")).toContain('<EsqueletoTabla texto="Cargando pedidos…"');
    const envios = fuente("src/components/orders/envios-tab.tsx");
    expect(envios).toContain("<EsqueletoEnvios texto=\"Cargando envíos…\" />");
    expect(envios).toContain("<EsqueletoTablaEnvios texto=\"Cargando envíos…\" />");
    const inv = fuente("src/components/inventory/inventory-client.tsx");
    expect(inv).toContain('<EsqueletoInventarioLista texto="Cargando inventario…"');
    expect(inv).toContain('<EsqueletoTabla texto="Cargando inventario…"');
    expect(inv).toContain('<EsqueletoTarjetas texto="Cargando inventario…"');
    const mov = fuente("src/components/inventory/movimientos.tsx");
    expect(mov).toContain('<EsqueletoMovimientosLista texto="Cargando movimientos…"');
    expect(mov).toContain('<EsqueletoTabla texto="Cargando movimientos…"');
    for (const [ruta, marca] of [
      ["src/components/orders/orders-client.tsx", "cargando={cargando && paginaPedidos === null}"],
      ["src/components/inventory/inventory-client.tsx", "cargando={cargando && pagina === null}"],
      ["src/components/inventory/movimientos.tsx", "cargando={cargando && datos === null}"],
    ] as const) expect(fuente(ruta), ruta).toContain(marca);
  });

  it("Bandeja, Contactos, Pipeline y el detalle de pedido también esqueletan su primera carga", () => {
    expect(fuente("src/components/inbox/conversation-list.tsx")).toContain("EsqueletoConversaciones texto=\"Cargando conversaciones…\"");
    expect(fuente("src/components/inbox/inbox-client.tsx")).toContain("EsqueletoHilo texto=\"Cargando mensajes…\"");
    expect(fuente("src/components/inbox/panel-pedidos-lista.tsx")).toContain("SkeletonRegion texto=\"Cargando pedidos…\"");
    expect(fuente("src/components/inbox/panel-pedidos-detalle.tsx")).toContain("SkeletonRegion texto=\"Cargando pedido…\"");
    expect(fuente("src/components/contacts/contacts-client.tsx")).toContain("EsqueletoContactosLista texto=\"Cargando contactos…\"");
    expect(fuente("src/components/pipeline/pipeline-client.tsx")).toContain("EsqueletoPipeline texto=\"Cargando pipeline…\"");
  });
});

describe("112 — sin ceros falsos en la primera carga", () => {
  it("el contador de la barra, el pie y las facetas se sustituyen por SkeletonDato mientras no hay datos", () => {
    const barra = fuente("src/components/lista/barra-listado.tsx");
    expect(barra).toContain("conteo?: { visibles: number; total: number; sinDatos?: boolean };");
    expect(barra).toContain("{conteo.sinDatos ? <SkeletonDato ancho=\"w-[68px]\" /> : <>{conteo.visibles} de {conteo.total}</>}");
    expect(barra).toContain("{conteo.sinDatos ? <SkeletonDato ancho=\"w-[64px]\" /> : <>{conteo.visibles} de {conteo.total}</>}");
    const pie = fuente("src/components/lista/pie-paginacion.tsx");
    expect(pie).toContain("sinDatos?: boolean;");
    expect(pie).toContain("sinDatos\n            ? <SkeletonDato ancho=\"w-64\" />");
    expect(pie).toContain(": textoPiePaginacion({ total, pagina, paginas, sustantivo, mostrando, totalGeneral })");
    // El texto con ceros sigue existiendo para un cero REAL ya cargado.
    expect(pie).toContain('"Mostrando 0 de 0"');
    const filtros = fuente("src/components/inventory/panel-filtros.tsx");
    expect(filtros).toContain("{sinDatos ? <SkeletonDato ancho=\"w-7\" /> : `(${n})`}");
    expect(filtros).toContain("contenido.sinDatos");
  });

  it("Pedidos, Envíos, Inventario y Movimientos pasan `sinDatos` solo cuando aún no hay datos", () => {
    const orders = fuente("src/components/orders/orders-client.tsx");
    expect(orders).toContain("sinDatos={paginaPedidos === null && !errorCarga}");
    expect(orders).toContain("sinDatos: paginaPedidos === null && !errorCarga,");
    const envios = fuente("src/components/orders/envios-tab.tsx");
    expect(envios).toContain("sinDatos={paginaEnvios === null && !errorCarga}");
    const inv = fuente("src/components/inventory/inventory-client.tsx");
    expect(inv).toContain("sinDatos: pagina === null && !errorCarga,");
    expect(inv).toContain("sinDatos={pagina === null && !errorCarga}");
    expect(inv).toContain("{cargado ? n : <SkeletonDato ancho=\"w-4\" />}");
    // El « · » no es aria-hidden: el nombre accesible cargado sigue siendo «Agotados · N» (e2e inventario-reposicion).
    expect(inv).toContain('{\" · \"}');
    expect(inv).not.toContain("<span aria-hidden> · </span>");
    expect(inv).toContain("{cargado ? (\n                    <>{totalFiltrado} de {totalGeneral}");
    const mov = fuente("src/components/inventory/movimientos.tsx");
    expect(mov).toContain("sinDatos: datos === null && !error");
    expect(mov.match(/sinDatos: datos === null && !error/g)).toHaveLength(2);
    expect(fuente("src/components/lista/vista-conmutable.tsx")).toContain("sinDatos={servidor?.sinDatos}");
    expect(fuente("src/components/orders/barra-pedidos.tsx")).toContain("conteo={{ visibles, total, sinDatos }}");
  });

  it("Bandeja cambia «Bandeja N», canales y pestañas por esqueletos mientras carga; un cero real sigue saliendo", () => {
    const lista = fuente("src/components/inbox/conversation-list.tsx");
    expect(lista).toContain("{loading ? <SkeletonDato ancho=\"w-6\" /> : conversations.length}");
    expect(lista).toContain("{loading ? <SkeletonDato ancho=\"w-4\" /> : inboxCount(ch)}");
    expect(lista).toContain("{loading ? <SkeletonDato ancho=\"w-5\" /> : f.count}");
    // La cadena de los canales y pestañas devuelve el número real cuando ya cargó.
    expect(lista).toContain(": f.count}");
    expect(lista).toContain(": inboxCount(ch)}");
  });
});
