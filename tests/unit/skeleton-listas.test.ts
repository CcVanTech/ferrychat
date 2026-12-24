import { readFileSync } from "node:fs";
import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Skeleton, SkeletonRegion, RETRASO_ESQUELETO_MS } from "@/components/ui/skeleton";
import { EsqueletoEnvios, EsqueletoLista, EsqueletoPipeline, EsqueletoTabla } from "@/components/lista/esqueletos";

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

  it("las piezas de listado conservan forma y alto reales", () => {
    const lista = renderToStaticMarkup(createElement(EsqueletoLista, { texto: "Cargando pedidos…", alto: "h-[72px]" }));
    expect(lista).toContain("h-[72px]");
    expect(lista).toContain('role="status"');
    expect(lista).toContain("Cargando pedidos…");
    const tabla = renderToStaticMarkup(createElement(EsqueletoTabla, { texto: "Cargando inventario…", filas: 3, columnas: 4 }));
    expect(tabla).toContain("rounded-xl");
    const envios = renderToStaticMarkup(createElement(EsqueletoEnvios, { texto: "Cargando envíos…" }));
    expect(envios).toContain("Cargando envíos…");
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
    expect(fuente("src/components/orders/orders-client.tsx")).toContain('<EsqueletoLista texto="Cargando pedidos…"');
    expect(fuente("src/components/orders/orders-client.tsx")).toContain('<EsqueletoTabla texto="Cargando pedidos…"');
    const envios = fuente("src/components/orders/envios-tab.tsx");
    expect(envios).toContain("<EsqueletoEnvios texto=\"Cargando envíos…\" />");
    expect(envios).toContain("<EsqueletoTablaEnvios texto=\"Cargando envíos…\" />");
    const inv = fuente("src/components/inventory/inventory-client.tsx");
    expect(inv).toContain('<EsqueletoLista texto="Cargando inventario…"');
    expect(inv).toContain('<EsqueletoTabla texto="Cargando inventario…"');
    expect(inv).toContain('<EsqueletoTarjetas texto="Cargando inventario…"');
    const mov = fuente("src/components/inventory/movimientos.tsx");
    expect(mov).toContain('<EsqueletoLista texto="Cargando movimientos…"');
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
    expect(fuente("src/components/contacts/contacts-client.tsx")).toContain("EsqueletoLista texto=\"Cargando contactos…\"");
    expect(fuente("src/components/pipeline/pipeline-client.tsx")).toContain("EsqueletoPipeline texto=\"Cargando pipeline…\"");
  });
});
