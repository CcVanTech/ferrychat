"use client";

import { useCallback, useEffect, useState } from "react";
import { useSaldos } from "@/components/use-saldos";
import { cn } from "@/lib/utils";
import { Compras, Ventas } from "./compras";
import { Directorio } from "./directorio";
import { Ficha } from "./ficha";

export type Cliente = {
  id: string; name: string; phone: string | null; notes: string | null; origin: string | null;
  taxId: string | null; email: string | null; city: string | null; company: string | null;
  archivedAt: string | null; createdAt: string; stageName: string | null; orders: number; hasChat: boolean;
};
export type Compra = {
  id: string; contactId: string; contactName: string; taxId: string | null; origin: string | null;
  status: string; deliveryType: string; totalMinor: number; paidMinor: number; currency: string;
  createdAt: string; productos: string;
};

const PESTANAS = [
  ["directorio", "Directorio de clientes"], ["compras", "Historial de compras"], ["ventas", "Histórico de ventas"],
] as const;
type Pestana = (typeof PESTANAS)[number][0];

const leer = async <T,>(url: string): Promise<T | null> => {
  const r = await fetch(url).catch(() => null);
  return r?.ok ? ((await r.json()) as T) : null;
};

/** Contactos como la maqueta: directorio con ficha al lado, compras y ventas. */
export function Contactos({ pedidos, ventas = true }: { pedidos: boolean; ventas?: boolean }) {
  const [pestana, setPestana] = useState<Pestana>("directorio");
  const [clientes, setClientes] = useState<Cliente[] | null>(null);
  const [compras, setCompras] = useState<Compra[]>([]);
  const [error, setError] = useState("");
  /** Id del cliente con la ficha abierta, `"nuevo"` o `null`. */
  const [ficha, setFicha] = useState<string | null>(null);
  const saldos = useSaldos(pedidos);

  const cargar = useCallback(async () => {
    const [d, c] = await Promise.all([
      leer<{ contacts: Cliente[] }>("/api/contacts/directory"),
      pedidos && ventas ? leer<{ orders: Compra[] }>("/api/contacts/purchases") : Promise.resolve({ orders: [] }),
    ]);
    if (!d || !c) { setError("No se pudieron cargar los contactos. Recarga la página."); return; }
    setError("");
    setClientes(d.contacts);
    setCompras(c.orders);
  }, [pedidos, ventas]);
  useEffect(() => { void cargar(); }, [cargar]);

  const abierto = ficha && ficha !== "nuevo" ? clientes?.find((c) => c.id === ficha) ?? null : null;
  const secciones = PESTANAS.filter(([id]) => (pedidos && ventas) || id === "directorio");

  return (
    <div className="flex h-full min-h-0 bg-background">
      <div className="flex min-w-0 flex-1 flex-col">
        <div role="tablist" aria-label="Secciones de contactos" className="flex shrink-0 border-b">
          {secciones.map(([id, etiqueta]) => (
            <button
              key={id} type="button" role="tab" aria-selected={pestana === id} onClick={() => { setPestana(id); setFicha(null); }}
              className={cn(
                "h-12 flex-1 border-b-[3px] text-sm font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                pestana === id ? "border-brand text-brand-ink" : "border-transparent text-text-2 hover:text-foreground"
              )}
            >
              {etiqueta}
            </button>
          ))}
        </div>
        <div role="tabpanel" className="min-h-0 flex-1 overflow-auto p-4">
          {error && <p role="alert" className="text-sm text-danger-text">{error}</p>}
          {!clientes && !error && <p role="status" className="text-sm text-text-3">Cargando contactos…</p>}
          {clientes && pestana === "directorio" && (
            <Directorio clientes={clientes} saldos={saldos} abierto={ficha} onAbrir={setFicha} onCambio={() => void cargar()} />
          )}
          {clientes && pestana === "compras" && <Compras compras={compras} />}
          {clientes && pestana === "ventas" && <Ventas compras={compras} />}
        </div>
      </div>
      {ficha && (ficha === "nuevo" || abierto) && (
        <Ficha
          key={ficha} cliente={abierto} saldos={saldos}
          onCerrar={() => setFicha(null)}
          onCambio={async (id) => { await cargar(); if (id) setFicha(id); }}
        />
      )}
    </div>
  );
}
