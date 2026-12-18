"use client";

import { Ban, Check, CheckCheck, FileText, Package, Store, Truck } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import {
  ETIQUETA_ESTADO, ETIQUETA_TIPO, ETIQUETA_TIPO_CORTA, TONO_ESTADO, esEstado, minipista,
  type EstadoPedido, type TipoEntrega, type TonoEstado,
} from "@/lib/pedidos-ui";

/** Lo que el panel sabe de un pedido del contacto (`GET /api/orders?contactId`). */
export type LineaResumenDto = {
  inventoryItemId: string; name: string; quantity: number;
  imageUrl: string | null; icon: string | null; imageFit: string | null; imageBg: string | null;
};
export type PedidoPanelDto = {
  id: string; status: string; totalMinor: number; currency: string; createdAt: string;
  deliveryType?: string | null; deliveryAddress?: string | null; note?: string | null;
  lines?: LineaResumenDto[]; lineCount?: number;
};
export type ArticuloPedidoDto = {
  id: string; sku: string; name: string; stock: number; unit: string; active: boolean;
  imageUrl?: string | null; category?: { icon: string | null } | null;
  icon?: string | null; imageFit?: string | null; imageBg?: string | null;
};

/**
 * Área táctil: el control visible mide 36 px y un pseudo-elemento amplía el
 * área clicable a 48 px (44 reales con el zoom 0.93 de `data-tamano="chico"`).
 * `AREA_44` amplía en vertical (controles anchos); `AREA_44_CUADRADO`, en ambos ejes.
 */
export const AREA_44 = "relative before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-['']";
export const AREA_44_CUADRADO = "relative before:absolute before:-inset-1.5 before:content-['']";

/**
 * 082 — El `Button` compartido se levanta 1 px al pasar el cursor (`hover:-translate-y-px`,
 * `ui/button.tsx` variantes default y outline). En el cajón de pedido solo debe cambiar el color:
 * esta clase anula el desplazamiento (twMerge deja ganar a la última) sin tocar el componente.
 */
export const SIN_ELEVACION = "hover:translate-y-0";

const ICONO_ESTADO: Record<EstadoPedido, typeof Check> = {
  borrador: FileText, confirmado: Check, preparando: Package, entregado: CheckCheck, cancelado: Ban,
};

const TONO_CHIP: Record<TonoEstado, string> = {
  neutral: "border-border-strong text-text-2",
  success: "border-success-soft text-success-text",
  warning: "border-warning-soft text-warning-text",
  danger: "border-danger-soft text-danger-text",
  info: "border-info-soft text-info-text",
};

/** Estado = icono (16 px) + texto (13 px, 600) + tono; nunca solo color. Nunca se corta: si falta ancho, encoge el folio de al lado. */
export function ChipEstadoPedido({ status, className }: { status: string; className?: string }) {
  const estado = esEstado(status) ? status : null;
  const Icono = estado ? ICONO_ESTADO[estado] : FileText;
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border bg-chip px-2.5 text-[13px] font-semibold leading-none",
        TONO_CHIP[estado ? TONO_ESTADO[estado] : "neutral"], className
      )}
    >
      <Icono className="h-4 w-4 shrink-0" aria-hidden />
      <span>{estado ? ETIQUETA_ESTADO[estado] : status}</span>
    </span>
  );
}

/**
 * 082 — Estado del pedido en la cabecera del detalle: solo texto sobre un color propio de cada
 * estado (sin icono ni punto), con los tokens de estado de `globals.css`; a la derecha del folio.
 * Cada estado tiene su color: borrador neutro, confirmado info, preparando ámbar, entregado
 * verde, cancelado rojo.
 */
const COLOR_ESTADO_CABECERA: Record<EstadoPedido, string> = {
  borrador: "border-border-strong bg-subtle text-text-2",
  confirmado: "border-info-soft bg-info-tint text-info-text",
  preparando: "border-warning-soft bg-warning-tint text-warning-text",
  entregado: "border-success-soft bg-success-tint text-success-text",
  cancelado: "border-danger-soft bg-danger-tint text-danger-text",
};

export function EstadoPedidoCabecera({ status, className }: { status: string; className?: string }) {
  const estado = esEstado(status) ? status : null;
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center whitespace-nowrap rounded-full border px-2.5 text-[13px] font-semibold leading-none",
        estado ? COLOR_ESTADO_CABECERA[estado] : COLOR_ESTADO_CABECERA.borrador, className
      )}
    >
      {estado ? ETIQUETA_ESTADO[estado] : status}
    </span>
  );
}

export function IconoTipo({ tipo, className }: { tipo: TipoEntrega; className?: string }) {
  const Icono = tipo === "domicilio" ? Truck : Store;
  return <Icono aria-hidden className={cn("h-3.5 w-3.5 shrink-0 text-text-2", className)} />;
}

/**
 * Tipo de entrega: icono en una píldora de 24 px + etiqueta de 13 px en
 * `text-foreground` (≥4,5:1). Retiro, neutra; a domicilio, con el tinte de marca.
 */
export function EtiquetaTipo({ tipo, className }: { tipo: TipoEntrega; className?: string }) {
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[13px] font-medium text-foreground", className)}>
      <span
        aria-hidden
        className={cn("grid h-6 w-6 place-items-center rounded-full", tipo === "domicilio" ? "bg-brand-tint text-brand-ink" : "bg-subtle text-text-2")}
      >
        {tipo === "domicilio" ? <Truck className="h-3.5 w-3.5" /> : <Store className="h-3.5 w-3.5" />}
      </span>
      {ETIQUETA_TIPO_CORTA[tipo]}
    </span>
  );
}

/**
 * Minipista de 4 segmentos de 28×6 px con la etiqueta del paso actual al
 * lado. Decorativa (el nombre accesible de la fila dice «paso N de 4»).
 */
export function MiniPistaPedido({ status, className, conEtiqueta = false }: { status: string; className?: string; conEtiqueta?: boolean }) {
  const { encendidos, etiquetaPaso } = minipista(status);
  const cancelado = status === "cancelado";
  return (
    <span aria-hidden className={cn("flex min-w-0 items-center gap-2", className)}>
      <span className="flex shrink-0 items-center gap-1">
        {encendidos.map((on, n) => (
          <i key={n} className={cn("h-1.5 w-7 rounded-full", on ? "bg-primary" : cancelado ? "bg-danger-soft" : "bg-border-strong")} />
        ))}
      </span>
      {conEtiqueta && etiquetaPaso && <span className="truncate text-xs text-text-2">{etiquetaPaso}</span>}
    </span>
  );
}

/**
 * Control segmentado «Retiro | A domicilio» (radiogroup). Los nombres
 * accesibles y el `title` llevan el texto completo.
 */
export function ControlTipoEntrega({
  valor, onCambio, deshabilitado,
}: { valor: TipoEntrega; onCambio: (t: TipoEntrega) => void; deshabilitado?: boolean }) {
  return (
    <div role="radiogroup" aria-label="Tipo de entrega" className="inline-flex rounded-full border border-input bg-background p-0.5">
      {(["retiro", "domicilio"] as const).map((t) => {
        const marcado = valor === t;
        return (
          <button
            key={t}
            type="button"
            role="radio"
            aria-checked={marcado}
            aria-label={ETIQUETA_TIPO[t]}
            title={ETIQUETA_TIPO[t]}
            disabled={deshabilitado}
            onClick={() => { if (!marcado) onCambio(t); }}
            className={cn(
              AREA_44,
              "inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-[13px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
              marcado ? "bg-primary text-primary-foreground" : "text-text-2 hover:bg-accent"
            )}
          >
            <IconoTipo tipo={t} className={marcado ? "text-primary-foreground" : undefined} />
            {ETIQUETA_TIPO_CORTA[t]}
          </button>
        );
      })}
    </div>
  );
}

/** Mensaje de un 409/422 del servidor (con `error.details.items` si es de stock). */
export async function leerError(
  response: Response | null
): Promise<{ code: string | null; items?: { name: string; disponible: number; pedido: number }[] }> {
  const data = await response?.json().catch(() => null) as
    | { error?: { code?: string; details?: { items?: { name: string; disponible: number; pedido: number }[] } } }
    | null;
  return { code: data?.error?.code ?? null, items: data?.error?.details?.items };
}

/** Encabezado de sección con icono: mismo estilo que `SeccionPlegable`. */
export function EncabezadoSeccion({ icono, id, children }: { icono: ReactNode; id?: string; children: ReactNode }) {
  return (
    <h4 id={id} className="flex min-w-0 items-center gap-2 text-sm font-semibold text-foreground">
      <span aria-hidden className="shrink-0 text-muted-foreground">{icono}</span>
      {children}
    </h4>
  );
}
