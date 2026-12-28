"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { flushSync } from "react-dom";
import { ArrowLeft, Printer } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { CasillaSeleccion } from "@/components/ui/casilla";
import { formatMoneyCents } from "@/lib/money";
import { cn } from "@/lib/utils";
import {
  PAGINA_A4_MM, PAGINA_TERMICA_MM, TEXTO_COBRAR, TEXTO_CONFIRMAR_COBRO, guardarIncluirCobro, leerIncluirCobro, opcionesPorDefecto, planearHojas, planearTermica, rejillaDeHoja,
  repartirEnHojas, type DatosDeEtiqueta, type EtiquetasPorHoja, type FormatoDeEtiqueta, type ProblemaDeEtiqueta,
} from "@/lib/etiquetas";
import type { AjustesDeImpresion } from "@/lib/negocio-ajustes";
import {
  almacenDeSesion, destinoDeVuelta, leerSeleccionEnvios, limpiarSeleccionEnvios, type OrigenDeVuelta, type PestanaDeVuelta,
} from "@/lib/envios";
import { SelectorDeDensidad, SelectorDeFormato } from "./selectores-etiqueta";

/**
 * 092 — Vista previa y impresión de etiquetas de envío (una o varias). La
 * impresión es la del navegador: `window.print()` sobre estas mismas hojas,
 * con `@page` fijando el tamaño y la barra de controles oculta.
 *
 * 128 — «Incluir instrucciones de cobro» (apagada de inicio) pide la instrucción
 * de contraentrega; el servidor decide si el saldo viaja. Con la casilla
 * encendida solo se imprime desde el botón, que relee los datos justo antes,
 * aunque al cargar no hubiera nada que cobrar.
 */

type Respuesta = {
  etiquetas: Array<
    | { orderId: string; folio: string; ok: true; etiqueta: DatosDeEtiqueta }
    | { orderId: string; folio: string; ok: false; problemas: ProblemaDeEtiqueta[] }
  >;
  noEncontrados: string[];
  impresion: AjustesDeImpresion;
};

async function leerEtiquetas(consulta: string): Promise<{ datos: Respuesta } | { error: string }> {
  const r = await fetch(`/api/orders/labels?${consulta}`, { cache: "no-store" }).catch(() => null);
  const datos = r?.ok ? await r.json().catch(() => null) as Respuesta | null : null;
  if (datos) return { datos };
  return { error: r?.status === 422 ? "Elige entre 1 y 200 pedidos." : "No se pudieron preparar las etiquetas. Vuelve a intentar." };
}

const MM_A_PX = 96 / 25.4;
/** Tamaño de letra (pt) por densidad: la etiqueta de 16 por hoja es de ~5 × 7 cm. */
const TAMANO_POR_HOJA: Record<EtiquetasPorHoja, number> = { 4: 11, 6: 10, 8: 9, 10: 8, 12: 8, 16: 7 };
/** Desde esta densidad la dirección va en renglones corridos («calle, sector, ciudad») para ganar alto. */
const DIRECCION_CORRIDA_DESDE = 8;

function Etiqueta({ d, corrida }: { d: DatosDeEtiqueta; corrida: boolean }) {
  const { remitente: r } = d;
  return (
    <article className="etiqueta-envio" aria-label={`Etiqueta ${d.folio}`} data-folio={d.folio}>
      <div className="etiqueta-remitente">
        <div className="etiqueta-remitente-datos">
          <strong>{r.nombre}</strong>
          {r.direccion && <span>{r.direccion}</span>}
          {r.telefono && <span>{r.direccion ? " · " : ""}Tel. {r.telefono}</span>}
        </div>
        <span className="etiqueta-folio">{d.folio}</span>
      </div>
      <p className="etiqueta-para">Para</p>
      <p className="etiqueta-destinatario">{d.destinatario}</p>
      {d.telefono && <p className="etiqueta-telefono">Tel. {d.telefono}</p>}
      <p className="etiqueta-direccion">{corrida ? d.direccion.replace(/\n+/g, ", ") : d.direccion}</p>
      {d.cobro && (
        <p className="etiqueta-cobro">
          {d.cobro.saldoMinor !== undefined && d.cobro.currency
            ? <>{TEXTO_COBRAR} · <strong>{formatMoneyCents(d.cobro.saldoMinor, d.cobro.currency)}</strong></>
            : TEXTO_CONFIRMAR_COBRO}
        </p>
      )}
      {d.fechaEntrega && (
        <div className="etiqueta-pie">
          <span>Entrega: {d.fechaEntrega}</span>
        </div>
      )}
    </article>
  );
}

export function VistaEtiquetas({ ids, volver = null, pedido = null, pestana = null }: {
  ids: string[]; volver?: OrigenDeVuelta | null; pedido?: string | null; pestana?: PestanaDeVuelta | null;
}) {
  const [carga, setCarga] = useState<{ clave: string } & ({ datos: Respuesta } | { error: string })>();
  const [formato, setFormato] = useState<FormatoDeEtiqueta | null>(null);
  const [porHoja, setPorHoja] = useState<EtiquetasPorHoja | null>(null);
  const [escala, setEscala] = useState(1);
  /** null = aún sin comprobar; true/false = si la selección de Envíos se podrá restaurar. */
  const [seleccionRestaurable, setSeleccionRestaurable] = useState<boolean | null>(null);
  const contenedor = useRef<HTMLDivElement>(null);
  const vista = useRef<HTMLDivElement>(null);
  /** null = aún sin leer la preferencia: no se pide nada hasta saberla. */
  const [incluirCobro, setIncluirCobro] = useState<boolean | null>(null);
  /** Los datos recién releídos por el botón: lo único que habilita imprimir con cobro. */
  const [recienLeido, setRecienLeido] = useState(false);
  const [avisoDeImpresion, setAvisoDeImpresion] = useState("");
  const [preparando, setPreparando] = useState(false);
  const listaDeIds = ids.join(",");
  const clave = incluirCobro === null || !listaDeIds ? "" : `ids=${encodeURIComponent(listaDeIds)}${incluirCobro ? "&cobro=1" : ""}`;
  const actual = carga?.clave === clave ? carga : null;
  const datos = actual && "datos" in actual ? actual.datos : null;
  const error = !listaDeIds ? "No se eligió ningún pedido. Vuelve a Pedidos y selecciona los que quieras imprimir."
    : actual && "error" in actual ? actual.error : "";
  const destino = destinoDeVuelta(volver, pedido, pestana);

  // Si se va a volver a Envíos, comprobar que la selección guardada cubre estos ids;
  // si no (otra pestaña, enlace compartido…), se avisa y se limpia lo que quede.
  useEffect(() => {
    if (volver !== "envios") { setSeleccionRestaurable(null); return; }
    const almacen = almacenDeSesion();
    const guardada = leerSeleccionEnvios(almacen);
    const pedidos = listaDeIds ? listaDeIds.split(",").filter(Boolean) : [];
    const sirve = guardada.length > 0 && pedidos.length > 0 && pedidos.every((id) => guardada.includes(id));
    setSeleccionRestaurable(sirve);
    if (!sirve) limpiarSeleccionEnvios(almacen);
  }, [volver, listaDeIds]);

  useEffect(() => {
    setIncluirCobro(leerIncluirCobro(() => window.localStorage));
    const caducar = () => setRecienLeido(false);
    window.addEventListener("afterprint", caducar);
    return () => window.removeEventListener("afterprint", caducar);
  }, []);

  useEffect(() => {
    if (!clave) return;
    let vigente = true;
    setRecienLeido(false);
    setAvisoDeImpresion("");
    void (async () => {
      const leida = await leerEtiquetas(clave);
      if (vigente) setCarga({ clave, ...leida });
    })();
    return () => { vigente = false; };
  }, [clave]);

  const porDefecto = datos ? opcionesPorDefecto(datos.impresion) : null;
  const formatoActual: FormatoDeEtiqueta = formato ?? porDefecto?.formato ?? "termica";
  const densidad: EtiquetasPorHoja = porHoja ?? porDefecto?.porHoja ?? 8;

  const validas = useMemo(() => (datos?.etiquetas ?? []).flatMap((e) => (e.ok ? [e.etiqueta] : [])), [datos]);
  // Cada composición necesita su propia medición, incluso si se vuelve a un formato anterior.
  const composicion = useMemo(() => ({ validas, formatoActual, densidad }), [validas, formatoActual, densidad]);
  const [medicion, setMedicion] = useState<{ composicion: typeof composicion; desbordadas: string[] }>();
  const descartadas = useMemo(() => (datos?.etiquetas ?? []).flatMap((e) => (e.ok ? [] : [e])), [datos]);
  const plan = formatoActual === "a4" ? planearHojas(validas.length, densidad) : planearTermica(validas.length);
  const hojas = formatoActual === "a4" ? repartirEnHojas(validas, densidad) : validas.map((e) => [e]);
  const rejilla = rejillaDeHoja(densidad);
  const pagina = formatoActual === "a4" ? PAGINA_A4_MM : PAGINA_TERMICA_MM;

  // Solo en pantalla: la hoja de papel se reduce para caber en el ancho disponible. Al imprimir, zoom: 1.
  useEffect(() => {
    const el = contenedor.current;
    if (!el) return;
    const ajustar = () => {
      const ancho = pagina.ancho * MM_A_PX;
      setEscala(Math.min(1, Math.max(0.3, (el.clientWidth - 32) / ancho)));
    };
    ajustar();
    const obs = new ResizeObserver(ajustar);
    obs.observe(el);
    return () => obs.disconnect();
  }, [pagina.ancho, datos]);

  // Medir a escala de papel, no con el zoom de la vista previa ni con fuentes pendientes.
  useLayoutEffect(() => {
    if (composicion.validas.length === 0) return;
    let vigente = true;
    const medio = window.matchMedia("print");
    const medir = () => {
      const el = vista.current;
      if (!vigente || !el || medio.matches) return;
      const etiquetas = [...el.querySelectorAll<HTMLElement>(".etiqueta-envio")];
      if (etiquetas.length !== composicion.validas.length) return;
      const zoom = el.style.zoom;
      el.style.zoom = "1";
      try {
        const desbordadas: string[] = [];
        for (const etiqueta of etiquetas) {
          const { clientHeight, clientWidth, scrollHeight, scrollWidth } = etiqueta;
          const folio = etiqueta.dataset.folio;
          if (!folio || clientHeight === 0 || clientWidth === 0) return;
          if (scrollHeight > clientHeight || scrollWidth > clientWidth) desbordadas.push(folio);
        }
        setMedicion({ composicion, desbordadas });
      } finally {
        el.style.zoom = zoom;
      }
    };
    const medirConFuentes = () => { if (!medio.matches) void document.fonts.ready.then(medir); };
    medirConFuentes();
    medio.addEventListener("change", medirConFuentes);
    return () => {
      vigente = false;
      medio.removeEventListener("change", medirConFuentes);
    };
  }, [composicion]);

  const hayNoEncontrados = (datos?.noEncontrados.length ?? 0) > 0;
  const medicionActual = medicion?.composicion === composicion ? medicion : null;
  const desbordadas = medicionActual?.desbordadas ?? [];
  const puedeImprimir = medicionActual !== null && desbordadas.length === 0;
  const salidaValida = puedeImprimir && (!incluirCobro || recienLeido);

  function alternarCobro() {
    const incluir = !incluirCobro;
    guardarIncluirCobro(() => window.localStorage, incluir);
    setIncluirCobro(incluir);
  }

  /** Un abono entre la vista previa y el papel cambiaría el saldo: se relee y, si cambió, se enseña antes. */
  async function imprimir() {
    if (!incluirCobro) return window.print();
    setRecienLeido(false);
    setPreparando(true);
    setAvisoDeImpresion("");
    const leida = await leerEtiquetas(clave);
    setPreparando(false);
    if ("error" in leida) return setAvisoDeImpresion("No se pudo comprobar el saldo vigente; no se imprimió. Vuelve a intentar.");
    if (JSON.stringify(leida.datos) !== JSON.stringify(datos)) {
      setCarga({ clave, datos: leida.datos });
      return setAvisoDeImpresion("Los datos cambiaron. Revisa la vista previa y vuelve a imprimir.");
    }
    flushSync(() => setRecienLeido(true));
    window.print();
  }

  return (
    <main className="min-h-screen bg-background text-foreground">
      <style>{`@page { size: ${formatoActual === "a4" ? "A4 portrait" : `${PAGINA_TERMICA_MM.ancho}mm ${PAGINA_TERMICA_MM.alto}mm`}; margin: 0; }`}</style>
      <div className="print:hidden">
        <header className="space-y-4 border-b p-4 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="kicker">Pedidos · Envíos</p>
              <h1 className="mt-1 text-xl font-semibold">Etiquetas de envío</h1>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link href={destino.href} className={cn(buttonVariants({ variant: "outline" }), "min-h-11")}
                onClick={() => { if (volver !== "envios") limpiarSeleccionEnvios(almacenDeSesion()); }}>
                <ArrowLeft className="mr-1.5 h-4 w-4" aria-hidden /> {destino.etiqueta}
              </Link>
              <Button className="min-h-11" disabled={!puedeImprimir || preparando} onClick={() => void imprimir()}>
                <Printer className="mr-1.5 h-4 w-4" aria-hidden />
                {validas.length > 0 ? `Imprimir ${validas.length} ${validas.length === 1 ? "etiqueta" : "etiquetas"}` : "Imprimir"}
              </Button>
            </div>
          </div>
          {volver === "envios" && seleccionRestaurable === false && (
            <p role="status" className="text-xs text-text-2">
              La selección de pedidos no se conservará al volver a Envíos.
            </p>
          )}
          {datos && (
            <div className="flex flex-wrap items-start gap-x-6 gap-y-3">
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-text-2">Formato</p>
                <SelectorDeFormato valor={formatoActual} onCambio={setFormato} />
              </div>
              {formatoActual === "a4" && (
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-text-2">Etiquetas por hoja</p>
                  <SelectorDeDensidad valor={densidad} onCambio={setPorHoja} />
                </div>
              )}
            </div>
          )}
          {incluirCobro !== null && (
            <label className="flex min-h-11 w-fit cursor-pointer items-center gap-2.5 text-sm font-semibold">
              <CasillaSeleccion checked={incluirCobro} etiqueta="Incluir instrucciones de cobro" deshabilitada={preparando} onChange={alternarCobro} />
              Incluir instrucciones de cobro
            </label>
          )}
          {error && <p role="alert" className="text-sm text-danger-text">{error}</p>}
          {avisoDeImpresion && <p role="alert" className="text-sm text-warning-text">{avisoDeImpresion}</p>}
          {incluirCobro && validas.length > 0 && <p className="text-xs text-text-2">Con instrucciones de cobro, imprime con el botón: así sale el saldo vigente.</p>}
          {datos && validas.length > 0 && (
            <p role="status" className="text-sm text-text-2">
              {validas.length} {validas.length === 1 ? "etiqueta" : "etiquetas"} en {plan.hojas} {plan.hojas === 1 ? (formatoActual === "a4" ? "hoja" : "página") : (formatoActual === "a4" ? "hojas" : "páginas")}
              {formatoActual === "a4" && plan.huecoRestante > 0 && ` · quedan ${plan.huecoRestante} ${plan.huecoRestante === 1 ? "espacio libre" : "espacios libres"} en la última hoja`}
              . Se imprime con el diálogo del navegador: elige tu impresora y deja la escala en 100 %.
            </p>
          )}
          {desbordadas.length > 0 && (
            <div role="alert" className="space-y-1 rounded-xl border border-danger-soft bg-danger-tint px-3 py-2 text-sm text-danger-text">
              <p className="font-semibold">Estas etiquetas no caben a este tamaño y saldrían cortadas, por eso no se puede imprimir:</p>
              <p className="font-mono">{desbordadas.join(", ")}</p>
              <p>Elige menos etiquetas por hoja o la térmica 10×15, o acorta la dirección del pedido.</p>
            </div>
          )}
          {(descartadas.length > 0 || hayNoEncontrados) && (
            <div role="alert" className="space-y-1 rounded-xl border border-warning-soft bg-warning-tint px-3 py-2 text-sm text-warning-text">
              <p className="font-semibold">
                {validas.length > 0 ? "Estos pedidos no se incluyen porque su etiqueta quedaría incompleta:" : "No se puede generar ninguna etiqueta:"}
              </p>
              <ul className="list-disc space-y-0.5 pl-5">
                {descartadas.map((d) => (
                  <li key={d.orderId}><span className="font-mono">{d.folio}</span>: {d.problemas.map((p) => p.mensaje).join(" ")}</li>
                ))}
                {datos?.noEncontrados.map((id) => <li key={id}>El pedido <span className="font-mono">{id}</span> no existe.</li>)}
              </ul>
            </div>
          )}
          {!datos && !error && <p role="status" className="text-sm text-text-3">Preparando etiquetas…</p>}
        </header>
      </div>
      {!salidaValida && (
        <p className="aviso-impresion-etiquetas">
          No se pudieron imprimir las etiquetas. Revisa la vista previa y vuelve a intentarlo{incluirCobro ? " con el botón Imprimir" : ""}.
        </p>
      )}
      <div ref={contenedor} data-validada={salidaValida} className="etiquetas-salida bg-muted p-2 sm:p-4 print:bg-transparent print:p-0">
      <div
        ref={vista}
        aria-label="Vista previa de las etiquetas"
        className="etiquetas-pantalla flex flex-col items-center gap-6"
        style={{ zoom: escala }}
      >
        {hojas.map((hoja, i) => {
          const celdas = formatoActual === "a4" ? densidad : 1;
          return (
            <section
              key={i}
              role="region"
              aria-label={`Hoja ${i + 1} de ${hojas.length}`}
              className={cn("hoja-etiquetas", formatoActual === "a4" ? "hoja-a4" : "hoja-termica")}
              style={{
                gridTemplateColumns: formatoActual === "a4" ? `repeat(${rejilla.columnas}, minmax(0, 1fr))` : "minmax(0, 1fr)",
                gridTemplateRows: formatoActual === "a4" ? `repeat(${rejilla.filas}, minmax(0, 1fr))` : "minmax(0, 1fr)",
                ["--tamano" as string]: formatoActual === "a4" ? `${TAMANO_POR_HOJA[densidad]}pt` : "12pt",
              }}
            >
              {Array.from({ length: celdas }, (_, j) => {
                const e = hoja[j];
                return e ? <Etiqueta key={e.orderId} d={e} corrida={formatoActual === "a4" && densidad >= DIRECCION_CORRIDA_DESDE} /> : <div key={`v${j}`} className="etiqueta-vacia" aria-hidden />;
              })}
            </section>
          );
        })}
      </div>
      </div>
    </main>
  );
}
