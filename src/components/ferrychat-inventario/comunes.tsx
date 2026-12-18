"use client";

import { estadoDeStock } from "@/lib/inventario";
import { cn } from "@/lib/utils";
import type { Articulo } from "@/components/inventory/tipos-articulo";

export type Producto = Articulo & {
  familyId: string | null;
  description: string | null;
  restockDate: string | null;
};

export const chip = (marcado: boolean) =>
  cn(
    "h-8 rounded-full border px-3 text-[13px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
    marcado ? "border-brand bg-brand-tint text-brand-ink" : "text-text-2 hover:bg-accent"
  );

export const SELECT =
  "h-9 rounded-md border border-border-strong bg-background px-2 text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60";

export const TH = "border-b border-border-strong px-2 py-2 text-left text-xs font-bold text-text-2";
export const TD = "border-b px-2 py-2 align-top text-[13px]";

const ESTADO = {
  normal: ["Disponible", "border-success-soft bg-success-tint text-success-text"],
  bajo: ["Stock bajo", "border-warning-soft bg-warning-tint text-warning-text"],
  agotado: ["Agotado", "border-danger-soft bg-danger-tint text-danger-text"],
} as const;

export function EstadoStock({ item }: { item: { stock: number; minimumStock: number; active: boolean } }) {
  const [texto, clase] = item.active ? ESTADO[estadoDeStock(item)] : (["Inactivo", "border-border-strong text-text-2"] as const);
  return <span className={cn("inline-flex h-6 items-center whitespace-nowrap rounded-full border px-2.5 text-xs font-semibold", clase)}>{texto}</span>;
}

export const pvp = (priceMinor: number, taxRateBps: number | null) =>
  priceMinor + Math.round((priceMinor * (taxRateBps ?? 0)) / 10_000);

export const fechaCorta = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString("es-EC", { day: "numeric", month: "short" }).replace(/\./g, "");

/** `fetch` con JSON; devuelve el mensaje de error o `null`. */
export async function enviar(url: string, method: string, body?: unknown): Promise<string | null> {
  const r = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch(() => null);
  if (r?.ok) return null;
  const d = (await r?.json().catch(() => null)) as { error?: { message?: string } } | null;
  return d?.error?.message ?? "No se pudo guardar. Vuelve a intentar.";
}
