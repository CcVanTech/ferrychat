"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/** Ancho del área de contenido (`.inv-area`) por debajo del cual la barra pasa a tres filas; el mismo de globals.css. */
export const ANCHO_BARRA_ESTRECHA = 600;

/**
 * Issue #14 — Barra de Inventario › Artículos.
 *
 *  - Ancha: buscador (todo el ancho libre) · orden · «Filtros»; filtros rápidos a la izquierda y contador, engranaje y
 *    conmutador a la derecha.
 *  - Estrecha (< 600 px de contenido): buscador · «Filtros»; filtros rápidos (desplazables) y contador; orden a la
 *    izquierda, engranaje y conmutador a la derecha.
 *  - Los chips de filtros activos solo ocupan sitio si los hay.
 *
 * Cada control existe una sola vez: el orden cambia de fila en el DOM (no con `order` de CSS) para que Tab siga al ojo.
 * El margen derecho descuenta la barra de desplazamiento de la lista, para que ambos bordes queden alineados.
 */
export function BarraInventario({ buscador, orden, filtros, rapidos, contador, engranaje, conmutador, chips, sobreTabla }: {
  buscador: ReactNode;
  /** Selector de orden; en Tabla no hay (se ordena por columnas). */
  orden: ReactNode;
  /** «Filtros» (hoja) y «Ocultar/Mostrar filtros» (panel): se ve uno u otro según el ancho. */
  filtros: ReactNode;
  rapidos: ReactNode;
  contador: ReactNode;
  /** En Tabla vive en el encabezado de la tabla. */
  engranaje: ReactNode;
  conmutador: ReactNode;
  chips: ReactNode;
  /** La tabla no trae el relleno superior de la lista: la barra lo pone. */
  sobreTabla: boolean;
}) {
  const barra = useRef<HTMLDivElement>(null);
  const [estrecha, setEstrecha] = useState(false);
  const [desplazamiento, setDesplazamiento] = useState(0);
  useEffect(() => {
    const el = barra.current;
    const area = el?.closest<HTMLElement>(".inv-area");
    const lista = el?.parentElement?.nextElementSibling as HTMLElement | null | undefined;
    if (!area || typeof ResizeObserver === "undefined") return;
    const medir = () => {
      setEstrecha(area.clientWidth < ANCHO_BARRA_ESTRECHA);
      setDesplazamiento(lista ? lista.offsetWidth - lista.clientWidth : 0);
    };
    const observador = new ResizeObserver(medir);
    observador.observe(area);
    if (lista) observador.observe(lista);
    // El contenido cambia de alto (filtrar, cargar, cambiar de vista) y con él aparece o no la barra de desplazamiento.
    const cambios = new MutationObserver(medir);
    if (lista) cambios.observe(lista, { childList: true, subtree: true });
    medir();
    return () => { observador.disconnect(); cambios.disconnect(); };
  }, []);

  return (
    <div ref={barra} data-estrecha={estrecha || undefined} style={{ paddingRight: desplazamiento || undefined }}
      className={sobreTabla ? "inv-barra flex flex-col gap-3 pb-1" : "inv-barra flex flex-col gap-3"}>
      <div className="inv-fila">
        {buscador}
        {!estrecha && orden}
        {filtros}
      </div>
      <div className="inv-fila">
        {rapidos}
        {contador}
        {!estrecha && engranaje}
        {!estrecha && conmutador}
      </div>
      {estrecha && (
        <div className="inv-fila">
          {orden}
          <div className="ml-auto flex shrink-0 items-center gap-2.5">
            {engranaje}
            {conmutador}
          </div>
        </div>
      )}
      {chips}
    </div>
  );
}
