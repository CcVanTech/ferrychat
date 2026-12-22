import { Check, CircleCheck, CircleX, Clock, House, Package, Pencil, Wallet, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { TonoChip } from "@/components/ui/chip";
import type { EstadoDeCobro } from "@/lib/cobro";
import type { EstadoPedido } from "@/lib/pedidos-ui";

/**
 * Chip compacto con icono y texto de las tarjetas de Envíos y las filas de Pedidos.
 * Más pequeño que `Chip marca="icono"` (que mide 24 px): icono de 13 px y texto de 11.5 px.
 * El texto nunca se corta: la fila que lo contiene envuelve (`flex-wrap`).
 */
const TONOS: Record<TonoChip, string> = {
  neutral: "border-border-strong text-text-2",
  success: "border-success-soft text-success-text",
  warning: "border-warning-soft text-warning-text",
  danger: "border-danger-soft text-danger-text",
  info: "border-info-soft text-info-text",
};

export function ChipConIcono({ icono: Icono, tono = "neutral", rotulo, className, children }: {
  icono: LucideIcon;
  tono?: TonoChip;
  /** Prefijo solo para lector de pantalla («Pedido», «Cobro», «Envío»); sin `title` nativo, que tapa la interfaz. */
  rotulo?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center gap-1 whitespace-nowrap rounded-full border bg-chip px-1.5 py-px text-[11.5px] font-bold leading-[1.5]",
        TONOS[tono], className,
      )}
    >
      <Icono className="h-[13px] w-[13px] shrink-0" strokeWidth={2} aria-hidden />
      {rotulo && <span className="sr-only">{rotulo}: </span>}
      <span>{children}</span>
    </span>
  );
}

/** Icono del estado del pedido y del estado de cobro (los mismos en Envíos y en la lista de Pedidos). */
export const ICONO_ESTADO: Record<EstadoPedido, LucideIcon> = {
  borrador: Pencil, confirmado: CircleCheck, preparando: Package, entregado: House, cancelado: CircleX,
};
export const ICONO_COBRO: Record<EstadoDeCobro, LucideIcon> = { pendiente: Clock, abonado: Wallet, pagado: Check };
export const TONO_COBRO: Record<EstadoDeCobro, TonoChip> = { pendiente: "warning", abonado: "info", pagado: "success" };
