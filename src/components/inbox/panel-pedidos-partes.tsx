"use client";

import { Ban, Check, CheckCheck, FileText, Package, Store, Truck, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Chip } from "@/components/ui/chip";
import { GrupoOpciones } from "@/components/ui/grupo-opciones";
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

const ICONO_ESTADO: Record<EstadoPedido, typeof Check> = {
  borrador: FileText, confirmado: Check, preparando: Package, entregado: CheckCheck, cancelado: Ban,
};

/** Estado → tono + icono + etiqueta, en un solo lugar (un estado desconocido sale neutro, con FileText y su texto). */
export function marcaEstadoPedido(status: string): { tono: TonoEstado; icono: LucideIcon; etiqueta: string } {
  if (!esEstado(status)) return { tono: "neutral", icono: FileText, etiqueta: status };
  return { tono: TONO_ESTADO[status], icono: ICONO_ESTADO[status], etiqueta: ETIQUETA_ESTADO[status] };
}

/** Estado = icono (16 px) + texto (13 px, 600) + tono; nunca solo color. Envoltorio de `Chip marca="icono"`. */
export function ChipEstadoPedido({ status, className }: { status: string; className?: string }) {
  const { tono, icono, etiqueta } = marcaEstadoPedido(status);
  return <Chip tono={tono} marca="icono" icono={icono} className={className}>{etiqueta}</Chip>;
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
 * Control segmentado «Retiro | A domicilio» (radiogroup con tabulación móvil:
 * Tab entra en la opción marcada y las flechas cambian). Los nombres
 * accesibles y el `title` llevan el texto completo.
 */
export function ControlTipoEntrega({
  valor, onCambio, deshabilitado,
}: { valor: TipoEntrega; onCambio: (t: TipoEntrega) => void; deshabilitado?: boolean }) {
  return (
    <GrupoOpciones
      opciones={["retiro", "domicilio"] as const} valor={valor} onCambio={(t) => { if (t !== valor) onCambio(t); }}
      etiqueta="Tipo de entrega" deshabilitado={deshabilitado} className="inline-flex rounded-full border border-input bg-background p-0.5"
      renderOpcion={(t, props, marcado) => (
        <button
          {...props}
          aria-label={ETIQUETA_TIPO[t]}
          title={ETIQUETA_TIPO[t]}
          className={cn(
            AREA_44,
            "inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-[13px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
            marcado ? "bg-primary text-primary-foreground" : "text-text-2 hover:bg-accent"
          )}
        >
          <IconoTipo tipo={t} className={marcado ? "text-primary-foreground" : undefined} />
          {ETIQUETA_TIPO_CORTA[t]}
        </button>
      )}
    />
  );
}

/** Mensaje de un 409/422 del servidor (con `error.details.items` si es de stock). */
export async function leerError(
  response: Response | null
): Promise<{
  code: string | null;
  message?: string;
  items?: { name: string; disponible: number; pedido: number }[];
}> {
  const data = await response?.json().catch(() => null) as
    | {
        error?: {
          code?: string; message?: string;
          details?: { items?: { name: string; disponible: number; pedido: number }[]; [k: string]: unknown };
        };
      }
    | null;
  return { code: data?.error?.code ?? null, message: data?.error?.message, items: data?.error?.details?.items };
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
