"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent } from "react";
import { createPortal } from "react-dom";
import { ChevronRight, EllipsisVertical, Hourglass, Package, Truck } from "lucide-react";
import { Tooltip } from "@/components/ui/tooltip";
import { ETIQUETA_COBRO, pagoEnLista, type ResumenDeCobro } from "@/lib/cobro";
import { ETIQUETA_DE_ENVIO, enlacesDeContacto, type EstadoDeEnvio } from "@/lib/envios";
import { ETIQUETA_ESTADO, TONO_ESTADO, esEstado } from "@/lib/pedidos-ui";
import { cn } from "@/lib/utils";
import { CLASE_BOTON_PUNTOS } from "@/components/ui/boton-puntos";
import { ChipConIcono, ICONO_COBRO, ICONO_ESTADO, TONO_COBRO } from "./chip-con-icono";

/** Un envío tal como lo devuelve `GET /api/orders/shipments`. */
export type Envio = {
  id: string; contactName: string; contactPhone?: string | null; status: string; deliveryAddress: string | null;
  deliveryDate: string | null; shipDate: string | null; shipmentState: EstadoDeEnvio;
  currency?: string; totalMinor?: number; cobro?: ResumenDeCobro;
  articulos?: { sku: string; name: string; unit: string; quantity: number }[];
};

/** Saldo pendiente (> 0) de un envío con cobro; `null` si no hay nada que cobrar. */
export function saldoDeEnvio(e: Pick<Envio, "status" | "cobro">): number | null {
  const pago = e.cobro ? pagoEnLista(e.status, e.cobro) : null;
  return pago?.tipo === "cobro" && pago.cobro.saldoMinor > 0 ? pago.cobro.saldoMinor : null;
}

/** Dirección en una línea (los saltos pasan a coma) o `null` si falta. */
export function direccionDeEnvio(e: Pick<Envio, "deliveryAddress">): string | null {
  return e.deliveryAddress?.trim() ? e.deliveryAddress.replace(/\n+/g, ", ") : null;
}

/** Pedido · Cobro (si autorizado) · Envío con icono y texto; envuelven, nunca se cortan. */
export function ChipsDeEnvio({ envio: e, className, soloLogistica = false }: {
  envio: Envio; className?: string; soloLogistica?: boolean;
}) {
  const pago = !soloLogistica && e.cobro ? pagoEnLista(e.status, e.cobro) : null;
  const cobro = pago?.tipo === "cobro" ? pago.cobro : null;
  const estado = esEstado(e.status) ? e.status : null;
  const enCamino = e.shipmentState === "en_camino";
  return (
    <div className={cn("flex flex-wrap items-center gap-1", className)}>
      {estado
        ? <ChipConIcono icono={ICONO_ESTADO[estado]} tono={TONO_ESTADO[estado]} rotulo="Pedido">{ETIQUETA_ESTADO[estado]}</ChipConIcono>
        : <ChipConIcono icono={Package} rotulo="Pedido">{e.status}</ChipConIcono>}
      {cobro && <ChipConIcono icono={ICONO_COBRO[cobro.estado]} tono={TONO_COBRO[cobro.estado]} rotulo="Cobro">{cobro.estado === "pendiente" ? "Por cobrar" : ETIQUETA_COBRO[cobro.estado]}</ChipConIcono>}
      <ChipConIcono icono={enCamino ? Truck : Hourglass} tono={enCamino ? "info" : "neutral"} rotulo="Envío">{ETIQUETA_DE_ENVIO[e.shipmentState]}</ChipConIcono>
    </div>
  );
}

/** Elemento del menú: 44 px de alto; el foco sigue al puntero y solo el ítem enfocado se rellena (un solo resaltado a la vez). */
const CLASE_ITEM = "flex min-h-11 w-full items-center gap-2 rounded-[8px] px-2.5 text-left text-sm font-semibold text-foreground focus:bg-subtle focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring group-data-[puntero=true]:focus-visible:ring-0 disabled:opacity-60";
const ALTO_ITEM = 46;

/**
 * Botón «⋮» (solo icono, 32 px con área de 44, tooltip «Acciones») y su menú de la tarjeta o la fila:
 * Ver detalle, Marcar En camino / Volver a Por enviar, Llamar y WhatsApp (o «Sin teléfono»).
 *
 * El menú va en un portal con posición fija: no lo recorta el desplazamiento de la lista y, si no cabe
 * debajo (la última tarjeta), se abre hacia arriba. El foco entra al primer ítem; con el ratón el foco sigue
 * al puntero (un solo ítem resaltado y sin anillo); con teclado, ↑↓ Inicio Fin mueven el foco y se ve el
 * anillo (`:focus-visible` real). Escape cierra y devuelve el foco al botón.
 */
export function MenuAcciones({ envio: e, folio, ocupado, onAbrir, onCambiarEnvio }: {
  envio: Envio; folio: string; ocupado: boolean;
  onAbrir?: (id: string, origen?: HTMLElement | null) => void;
  onCambiarEnvio: (id: string, estado: EstadoDeEnvio) => void;
}) {
  const idMenu = useId();
  const contacto = enlacesDeContacto(e.contactPhone);
  const enCamino = e.shipmentState === "en_camino";
  const [pos, setPos] = useState<{ top?: number; bottom?: number; right: number } | null>(null);
  const [puntero, setPuntero] = useState(false);
  const disparador = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const abierto = pos !== null;

  const items = () => Array.from(menu.current?.querySelectorAll<HTMLElement>("[role=menuitem]:not([aria-disabled=true])") ?? []);
  function abrir(porRaton: boolean) {
    const r = disparador.current?.getBoundingClientRect();
    if (!r) return;
    const alto = ALTO_ITEM * (contacto ? 4 : 3) + 14;
    const caeAbajo = window.innerHeight - r.bottom >= alto + 8 || r.top < alto + 8;
    setPuntero(porRaton);
    setPos({ right: Math.max(8, window.innerWidth - r.right), ...(caeAbajo ? { top: r.bottom + 6 } : { bottom: window.innerHeight - r.top + 6 }) });
  }
  function cerrar(devolverFoco: boolean) {
    setPos(null);
    if (devolverFoco) disparador.current?.focus({ preventScroll: true });
  }

  useEffect(() => {
    if (!abierto) return;
    items()[0]?.focus({ preventScroll: true });
    const fuera = (ev: PointerEvent) => {
      const t = ev.target as Node;
      if (!menu.current?.contains(t) && !disparador.current?.contains(t)) setPos(null);
    };
    const alDesplazar = (ev: Event) => { if (!menu.current?.contains(ev.target as Node)) setPos(null); };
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
    const lista = items();
    const i = lista.indexOf(document.activeElement as HTMLElement);
    const destino = ev.key === "ArrowDown" ? lista[(i + 1) % lista.length]
      : ev.key === "ArrowUp" ? lista[(i - 1 + lista.length) % lista.length]
      : ev.key === "Home" ? lista[0] : ev.key === "End" ? lista[lista.length - 1] : undefined;
    if (!destino) return;
    ev.preventDefault();
    setPuntero(false);
    destino.focus({ preventScroll: true });
  }
  // El foco sigue al puntero: así solo hay un ítem resaltado, sin anillo, mientras se usa el ratón.
  function alMoverPuntero(ev: ReactMouseEvent<HTMLDivElement>) {
    const item = (ev.target as Element).closest<HTMLElement>("[role=menuitem]:not([aria-disabled=true])");
    setPuntero(true);
    if (item && document.activeElement !== item) item.focus({ preventScroll: true });
  }

  return (
    <span className="relative inline-flex">
      <Tooltip texto="Acciones" oculto={abierto}>
        {(descrito) => (
          <button ref={disparador} type="button" aria-haspopup="menu" aria-expanded={abierto} aria-controls={abierto ? idMenu : undefined}
            aria-label={`Acciones de ${folio}, ${e.contactName}`} aria-describedby={descrito}
            onClick={(ev) => { if (abierto) cerrar(false); else abrir(ev.detail > 0); }}
            onKeyDown={(ev) => { if (ev.key === "ArrowDown" && !abierto) { ev.preventDefault(); abrir(false); } }}
            data-puntos className={CLASE_BOTON_PUNTOS}>
            <EllipsisVertical className="h-[18px] w-[18px]" strokeWidth={2.2} aria-hidden />
          </button>
        )}
      </Tooltip>
      {abierto && typeof document !== "undefined" && createPortal(
        <div ref={menu} id={idMenu} role="menu" aria-label={`Acciones de ${folio}`} data-puntero={puntero}
          onKeyDown={teclas} onMouseMove={alMoverPuntero} onClick={(ev) => ev.stopPropagation()}
          style={{ top: pos.top, bottom: pos.bottom, right: pos.right }}
          className="group fixed z-[80] grid min-w-[210px] gap-0.5 rounded-xl border border-border-strong bg-popover p-1 shadow-lg">
          {onAbrir && <button type="button" role="menuitem" className={CLASE_ITEM}
            onClick={() => { cerrar(false); onAbrir(e.id, disparador.current); }}>
            <ChevronRight className="h-4 w-4 shrink-0" aria-hidden /> Ver detalle
          </button>}
          <button type="button" role="menuitem" className={CLASE_ITEM} disabled={ocupado}
            onClick={() => { cerrar(true); onCambiarEnvio(e.id, enCamino ? "pendiente" : "en_camino"); }}>
            {enCamino ? "Volver a Por enviar" : "Marcar En camino"}
          </button>
          {contacto ? (
            <>
              <a role="menuitem" href={contacto.tel} aria-label={`Llamar a ${e.contactName}`} className={CLASE_ITEM} onClick={() => cerrar(false)}>
                Llamar
              </a>
              <a role="menuitem" href={contacto.whatsapp} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp a ${e.contactName}`}
                className={CLASE_ITEM} onClick={() => cerrar(false)}>
                WhatsApp
              </a>
            </>
          ) : (
            <span role="menuitem" aria-disabled="true" className="flex min-h-11 items-center px-2.5 text-sm text-text-3">Sin teléfono</span>
          )}
        </div>,
        document.body,
      )}
    </span>
  );
}
