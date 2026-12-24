"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent } from "react";
import { createPortal } from "react-dom";
import {
  Archive, ArchiveRestore, ChevronRight, ClipboardList, Download, EllipsisVertical, Pencil, Send,
  ShieldAlert,
} from "lucide-react";
import { Tooltip } from "@/components/ui/tooltip";
import { CLASE_BOTON_PUNTOS } from "@/components/ui/boton-puntos";
import type { ContactDto } from "@/lib/types";

const CLASE_ITEM =
  "flex min-h-11 w-full items-center gap-2 rounded-[8px] px-2.5 text-left text-sm font-semibold text-foreground focus:bg-subtle focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring group-data-[puntero=true]:focus-visible:ring-0 disabled:opacity-60";
const ALTO_ITEM = 46;

export type AccionesDeContacto = {
  puedeVerDetalle?: boolean;
  puedeEditar?: boolean;
  pedidos?: boolean;
  puedeEnviarPlantilla?: boolean;
  onVerDetalle?: (disparador: HTMLElement) => void;
  onEditar?: () => void;
  onPedidos?: (disparador: HTMLElement) => void;
  onEnviarPlantilla?: () => void;
  onArchivar?: () => void;
  /** 118 — Solo Propietario/Administrador; el servidor lo exige igual. */
  puedePrivacidad?: boolean;
  onExportarDatos?: () => void;
  onEliminarDatos?: () => void;
};

/**
 * 119 — Menú «⋮» de una fila o tarjeta de Contactos. Mismo comportamiento que
 * el de Envíos: portal con posición fija, foco al primer ítem, ↑↓/Inicio/Fin,
 * Escape cierra y devuelve el foco, el puntero mueve un solo resaltado y el
 * botón lleva tooltip («Más acciones») además de `aria-label`.
 * Cada ítem aparece solo si su permiso y bandera están activos.
 */
export function MenuContacto({
  contacto: c,
  ...acciones
}: { contacto: ContactDto } & AccionesDeContacto) {
  const idMenu = useId();
  const [pos, setPos] = useState<{ top?: number; bottom?: number; right: number } | null>(null);
  const [puntero, setPuntero] = useState(false);
  const disparador = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const abierto = pos !== null;

  const itemsVisibles = () => Array.from(
    menu.current?.querySelectorAll<HTMLElement>("[role=menuitem]:not([aria-disabled=true])") ?? []
  );

  function abrir(porRaton: boolean) {
    const r = disparador.current?.getBoundingClientRect();
    if (!r) return;
    const n = (acciones.puedeVerDetalle ? 1 : 0) + (acciones.puedeEditar ? 2 : 0)
      + (acciones.pedidos ? 1 : 0) + (acciones.puedeEnviarPlantilla ? 1 : 0)
      + (acciones.puedePrivacidad ? 2 : 0);
    const alto = ALTO_ITEM * Math.max(1, n) + 16;
    const caeAbajo = window.innerHeight - r.bottom >= alto + 8 || r.top < alto + 8;
    setPuntero(porRaton);
    setPos({
      right: Math.max(8, window.innerWidth - r.right),
      ...(caeAbajo ? { top: r.bottom + 6 } : { bottom: window.innerHeight - r.top + 6 }),
    });
  }
  function cerrar(devolverFoco: boolean) {
    setPos(null);
    if (devolverFoco) disparador.current?.focus({ preventScroll: true });
  }

  useEffect(() => {
    if (!abierto) return;
    itemsVisibles()[0]?.focus({ preventScroll: true });
    const fuera = (ev: PointerEvent) => {
      const t = ev.target as Node;
      if (!menu.current?.contains(t) && !disparador.current?.contains(t)) setPos(null);
    };
    const alDesplazar = (ev: Event) => {
      if (!menu.current?.contains(ev.target as Node)) setPos(null);
    };
    const cierra = () => setPos(null);
    document.addEventListener("pointerdown", fuera);
    window.addEventListener("scroll", alDesplazar, true);
    window.addEventListener("resize", cierra);
    return () => {
      document.removeEventListener("pointerdown", fuera);
      window.removeEventListener("scroll", alDesplazar, true);
      window.removeEventListener("resize", cierra);
    };
  }, [abierto]);

  function teclas(ev: ReactKeyboardEvent<HTMLDivElement>) {
    if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); cerrar(true); return; }
    if (ev.key === "Tab") { setPos(null); return; }
    const lista = itemsVisibles();
    const i = lista.indexOf(document.activeElement as HTMLElement);
    const destino = ev.key === "ArrowDown" ? lista[(i + 1) % lista.length]
      : ev.key === "ArrowUp" ? lista[(i - 1 + lista.length) % lista.length]
      : ev.key === "Home" ? lista[0] : ev.key === "End" ? lista[lista.length - 1] : undefined;
    if (!destino) return;
    ev.preventDefault();
    setPuntero(false);
    destino.focus({ preventScroll: true });
  }
  function alMoverPuntero(ev: ReactMouseEvent<HTMLDivElement>) {
    const item = (ev.target as Element).closest<HTMLElement>("[role=menuitem]:not([aria-disabled=true])");
    setPuntero(true);
    if (item && document.activeElement !== item) item.focus({ preventScroll: true });
  }

  const verDetalle = acciones.puedeVerDetalle && acciones.onVerDetalle;
  const editar = acciones.puedeEditar && acciones.onEditar;
  const pedidos = acciones.pedidos && acciones.onPedidos;
  const plantilla = acciones.puedeEnviarPlantilla && acciones.onEnviarPlantilla;
  const archivar = acciones.puedeEditar && acciones.onArchivar;
  const exportar = acciones.puedePrivacidad && acciones.onExportarDatos;
  const eliminarDatos = acciones.puedePrivacidad && acciones.onEliminarDatos;

  return (
    <span className="relative inline-flex">
      <Tooltip texto="Más acciones" oculto={abierto}>
        {(descrito) => (
          <button
            ref={disparador}
            type="button"
            aria-haspopup="menu"
            aria-expanded={abierto}
            aria-controls={abierto ? idMenu : undefined}
            aria-label={`Más acciones de ${c.name}`}
            aria-describedby={descrito}
            onClick={(ev) => { if (abierto) cerrar(false); else abrir(ev.detail > 0); }}
            onKeyDown={(ev) => { if (ev.key === "ArrowDown" && !abierto) { ev.preventDefault(); abrir(false); } }}
            data-puntos
            className={CLASE_BOTON_PUNTOS}
          >
            <EllipsisVertical className="h-[18px] w-[18px]" strokeWidth={2.2} aria-hidden />
          </button>
        )}
      </Tooltip>
      {abierto && typeof document !== "undefined" && createPortal(
        <div
          ref={menu}
          id={idMenu}
          role="menu"
          aria-label={`Acciones de ${c.name}`}
          data-puntero={puntero}
          onKeyDown={teclas}
          onMouseMove={alMoverPuntero}
          onClick={(ev) => ev.stopPropagation()}
          style={{ top: pos.top, bottom: pos.bottom, right: pos.right }}
          className="group fixed z-[80] grid min-w-[210px] gap-0.5 rounded-xl border border-border-strong bg-popover p-1 shadow-lg"
        >
          {verDetalle && (
            <button type="button" role="menuitem" className={CLASE_ITEM}
              onClick={() => { const b = disparador.current; cerrar(false); acciones.onVerDetalle!(b!); }}>
              <ChevronRight className="h-4 w-4 shrink-0" aria-hidden /> Ver detalle
            </button>
          )}
          {editar && (
            <button type="button" role="menuitem" className={CLASE_ITEM}
              onClick={() => { cerrar(false); acciones.onEditar!(); }}>
              <Pencil className="h-4 w-4 shrink-0" aria-hidden /> Editar
            </button>
          )}
          {pedidos && (
            <button type="button" role="menuitem" className={CLASE_ITEM}
              onClick={() => { const b = disparador.current; cerrar(false); acciones.onPedidos!(b!); }}>
              <ClipboardList className="h-4 w-4 shrink-0" aria-hidden /> Pedidos del cliente
            </button>
          )}
          {plantilla && (
            <button type="button" role="menuitem" className={CLASE_ITEM}
              onClick={() => { cerrar(false); acciones.onEnviarPlantilla!(); }}>
              <Send className="h-4 w-4 shrink-0" aria-hidden /> Enviar plantilla
            </button>
          )}
          {archivar && (
            <>
              {(verDetalle || editar || pedidos || plantilla) && <div role="separator" className="my-1 border-t" />}
              <button type="button" role="menuitem" className={CLASE_ITEM}
                onClick={() => { cerrar(true); acciones.onArchivar!(); }}>
                {c.archivedAt
                  ? <ArchiveRestore className="h-4 w-4 shrink-0" aria-hidden />
                  : <Archive className="h-4 w-4 shrink-0" aria-hidden />}
                {c.archivedAt ? "Desarchivar" : "Archivar"}
              </button>
            </>
          )}
          {(exportar || eliminarDatos) && (
            <>
              <div role="separator" className="my-1 border-t" />
              {exportar && (
                <button type="button" role="menuitem" className={CLASE_ITEM}
                  onClick={() => { cerrar(false); acciones.onExportarDatos!(); }}>
                  <Download className="h-4 w-4 shrink-0" aria-hidden /> Exportar datos personales
                </button>
              )}
              {eliminarDatos && (
                <button type="button" role="menuitem"
                  className={`${CLASE_ITEM} text-danger-text`}
                  onClick={() => { cerrar(false); acciones.onEliminarDatos!(); }}>
                  <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden /> Eliminar datos personales
                </button>
              )}
            </>
          )}
        </div>,
        document.body
      )}
    </span>
  );
}
