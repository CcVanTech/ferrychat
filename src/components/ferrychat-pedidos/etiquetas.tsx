"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { FORMATOS, repartirEnHojas, type FormatoEtiqueta } from "@/lib/envios";
import { formatMoneyCents } from "@/lib/money";

export type DatosEtiqueta = {
  id: string; folio: string; nombre: string; telefono: string | null; direccion: string | null;
  saldoMinor: number; currency: string; fragil: boolean;
};
export type Remitente = { nombre: string; direccion: string; telefono: string };

const CLAVE = "ferrychat_etiqueta";
const POR_DEFECTO = { remitente: { nombre: "", direccion: "", telefono: "" }, formato: "a4-8" as FormatoEtiqueta, saldo: true, telefonoCliente: true };
export type AjustesEtiqueta = typeof POR_DEFECTO;

/** Lo que se eligió para imprimir, guardado en este navegador. */
export function useAjustesEtiqueta(nombreNegocio: string) {
  const [ajustes, setAjustes] = useState<AjustesEtiqueta>({ ...POR_DEFECTO, remitente: { ...POR_DEFECTO.remitente, nombre: nombreNegocio } });
  useEffect(() => {
    try {
      const g = JSON.parse(localStorage.getItem(CLAVE) ?? "null") as Partial<AjustesEtiqueta> | null;
      if (g) setAjustes((a) => ({ ...a, ...g, remitente: { ...a.remitente, ...g.remitente } }));
    } catch { /* sin guardado */ }
  }, []);
  const cambiar = (siguiente: AjustesEtiqueta) => {
    setAjustes(siguiente);
    try { localStorage.setItem(CLAVE, JSON.stringify(siguiente)); } catch { /* modo privado */ }
  };
  return [ajustes, cambiar] as const;
}

/** Una etiqueta en blanco y negro, en milímetros reales. */
export function Etiqueta({
  d, remitente, formato, saldo, telefonoCliente, bulto = "1 de 1",
}: { d: DatosEtiqueta; remitente: Remitente; formato: FormatoEtiqueta; saldo: boolean; telefonoCliente: boolean; bulto?: string }) {
  const { anchoMm, altoMm } = FORMATOS[formato];
  const grande = formato === "termica";
  const k = grande ? 1 : 0.62;
  const px = (n: number) => `${(n * k).toFixed(1)}px`;
  const folio = d.folio;
  return (
    <div
      className="etiqueta flex flex-col overflow-hidden bg-white text-black"
      style={{ width: `${anchoMm}mm`, height: `${altoMm}mm`, padding: grande ? "4mm" : "2.5mm", gap: px(7), boxSizing: "border-box" }}
    >
      <div className="flex items-start justify-between gap-2 border-b-2 border-black" style={{ fontSize: px(16), lineHeight: 1.25, paddingBottom: px(5) }}>
        <div><b>DE: {remitente.nombre || "—"}</b><br />{[remitente.direccion, remitente.telefono].filter(Boolean).join(" · ")}</div>
        <div className="whitespace-nowrap text-right"><b>{folio}</b><br />Bulto {bulto}</div>
      </div>
      <div className="flex-1" style={{ fontSize: px(19), lineHeight: 1.22 }}>
        <div style={{ fontWeight: 800, fontSize: px(15) }}>PARA:</div>
        <div style={{ fontWeight: 800, fontSize: px(34) }}>{d.nombre}</div>
        {telefonoCliente && d.telefono && <div style={{ fontWeight: 800, fontSize: px(25) }}>Tel. {d.telefono}</div>}
        <div style={{ marginTop: px(3), fontSize: px(21), overflowWrap: "anywhere" }}>{d.direccion || "Sin dirección"}</div>
      </div>
      {saldo && (d.saldoMinor > 0 ? (
        <div className="flex items-center justify-between bg-black text-white" style={{ padding: `${px(7)} ${px(10)}`, fontWeight: 800, fontSize: px(19) }}>
          <span>COBRAR AL ENTREGAR</span><span style={{ fontSize: px(32) }}>{formatMoneyCents(d.saldoMinor, d.currency)}</span>
        </div>
      ) : (
        <div className="border-2 border-black text-center" style={{ padding: px(7), fontWeight: 800, fontSize: px(19) }}>PAGADO · NO COBRAR</div>
      ))}
      {d.fragil && <div className="border-dashed border-black text-center" style={{ borderWidth: grande ? 3 : 2, fontWeight: 800, fontSize: px(20), padding: px(2) }}>▲ FRÁGIL ▲</div>}
    </div>
  );
}

/** Las hojas, tal como saldrán en papel (solo para vista previa e impresión). */
export function Hojas({
  etiquetas, ajustes, salto = 0,
}: { etiquetas: DatosEtiqueta[]; ajustes: AjustesEtiqueta; salto?: number }) {
  const f = FORMATOS[ajustes.formato];
  const hojas = repartirEnHojas(etiquetas, f.porHoja, salto);
  return (
    <>
      {hojas.map((hoja, i) => (
        <div
          key={i} className="hoja-etiquetas bg-white"
          style={ajustes.formato === "a4-8"
            ? { width: "210mm", height: "297mm", display: "grid", gridTemplateColumns: "105mm 105mm", gridAutoRows: "74.25mm", breakAfter: "page" }
            : { width: "100mm", height: "150mm", breakAfter: "page" }}
        >
          {hoja.map((d, j) => (
            <div key={j} style={ajustes.formato === "a4-8" ? { outline: "1px dashed #888", outlineOffset: -1 } : undefined}>
              {d && <Etiqueta d={d} remitente={ajustes.remitente} formato={ajustes.formato} saldo={ajustes.saldo} telefonoCliente={ajustes.telefonoCliente} />}
            </div>
          ))}
        </div>
      ))}
    </>
  );
}

/**
 * Imprime con el diálogo del sistema: las hojas se montan aparte, la pantalla
 * se oculta en el papel y `@page` fija el tamaño del formato elegido.
 */
export function Impresion({ etiquetas, ajustes, salto, onTerminado }: { etiquetas: DatosEtiqueta[]; ajustes: AjustesEtiqueta; salto?: number; onTerminado: () => void }) {
  useEffect(() => {
    const t = setTimeout(() => window.print(), 150);
    const fin = () => onTerminado();
    window.addEventListener("afterprint", fin);
    return () => { clearTimeout(t); window.removeEventListener("afterprint", fin); };
  }, [onTerminado]);
  return createPortal(
    <div className="etiquetas-impresion">
      <style>{`@media print { @page { size: ${FORMATOS[ajustes.formato].pagina}; margin: 0 } }`}</style>
      <Hojas etiquetas={etiquetas} ajustes={ajustes} salto={salto} />
    </div>,
    document.body
  );
}
