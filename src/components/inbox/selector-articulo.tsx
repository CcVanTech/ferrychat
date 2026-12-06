"use client";

import { useEffect, useId, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronRight, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";

export type ArticuloElegible = {
  id: string;
  sku: string;
  name: string;
  stock: number;
  unit: string;
  active: boolean;
};

/** Sin tildes y en minúsculas: buscar «lamina» encuentra «Lámina». */
function normalizar(texto: string) {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

/**
 * Elegir un artículo del catálogo sin el menú nativo.
 *
 * El `<select>` del sidebar no sirve para esto: el sistema dibuja su menú
 * fuera del panel (se sale y queda cortado), no se puede buscar y con un
 * catálogo largo obliga a recorrerlo entero. Aquí hay búsqueda por nombre o
 * SKU, existencia a la vista y teclado completo (↑ ↓, Inicio/Fin, Enter, Esc).
 *
 * Se monta solo cuando hace falta, así que cada apertura empieza limpia.
 *
 * Los artículos que otro renglón ya usa no se repiten en la lista (un pedido
 * no necesita el mismo SKU dos veces: la cantidad vive en el renglón). Quedan
 * en un resumen plegable, para poder verlos sin que estorben.
 */
export function SelectorArticulo({
  items,
  bloqueados,
  onCancel,
  onPick,
}: {
  items: ArticuloElegible[];
  /** Artículos usados por OTROS renglones: id → número de renglón (1-based). */
  bloqueados?: Map<string, number>;
  onCancel: () => void;
  onPick: (item: ArticuloElegible) => void;
}) {
  const [busqueda, setBusqueda] = useState("");
  const [activo, setActivo] = useState(0);
  const [verUsados, setVerUsados] = useState(false);
  const id = useId();
  const listaId = `${id}-lista`;
  const tituloId = `${id}-titulo`;
  const usadosId = `${id}-usados`;

  const usados = bloqueados ?? new Map<string, number>();
  const q = normalizar(busqueda.trim());
  const coincide = (item: ArticuloElegible) =>
    !q || normalizar(`${item.name} ${item.sku}`).includes(q);

  // El del renglón que se está editando no viene en `bloqueados`: su valor
  // actual tiene que seguir a la vista.
  const disponibles = items.filter((item) => !usados.has(item.id));
  const visibles = disponibles.filter(coincide);
  const yaEnPedido = items.filter((item) => usados.has(item.id));
  const usadosVisibles = yaEnPedido.filter(coincide);

  const elegido = visibles[activo];
  const activoId = elegido ? `${id}-${elegido.id}` : undefined;

  // La fila activa siempre a la vista al moverse con ↑ y ↓.
  useEffect(() => {
    document
      .getElementById(`${id}-${visibles[activo]?.id ?? ""}`)
      ?.scrollIntoView({ block: "nearest" });
  }, [activo, visibles, id]);

  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      onCancel();
    };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [onCancel]);

  function teclas(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActivo((i) => Math.min(i + 1, Math.max(visibles.length - 1, 0)));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActivo((i) => Math.max(i - 1, 0));
    } else if (event.key === "Home") {
      event.preventDefault();
      setActivo(0);
    } else if (event.key === "End") {
      event.preventDefault();
      setActivo(Math.max(visibles.length - 1, 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      const item = visibles[activo];
      if (item) onPick(item);
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={tituloId}
      onClick={onCancel}
    >
      <div
        className="flex max-h-[85dvh] w-full max-w-md flex-col rounded-lg border bg-popover text-popover-foreground shadow-pop"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-center justify-between border-b px-4 py-3">
          <h3 id={tituloId} className="text-[16px] font-bold">
            Agregar artículo
          </h3>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cerrar"
            className="-mr-1.5 grid h-8 w-8 place-items-center rounded-md text-text-3 transition-colors hover:bg-accent hover:text-foreground"
          >
            <X className="h-4 w-4" strokeWidth={1.9} />
          </button>
        </header>

        <div className="border-b p-3">
          <div className="relative">
            <Search
              aria-hidden
              className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-3"
            />
            <Input
              autoFocus
              className="pl-8"
              placeholder="Buscar por nombre o SKU"
              value={busqueda}
              onChange={(e) => {
                setBusqueda(e.target.value);
                setActivo(0);
              }}
              onKeyDown={teclas}
              role="combobox"
              aria-expanded
              aria-controls={listaId}
              aria-activedescendant={activoId}
              aria-autocomplete="list"
              aria-label="Buscar artículo"
            />
          </div>
        </div>

        {yaEnPedido.length > 0 && (
          <>
            <button
              type="button"
              onClick={() => setVerUsados((v) => !v)}
              aria-expanded={verUsados}
              aria-controls={verUsados ? usadosId : undefined}
              className="flex w-full items-center gap-1.5 border-b px-4 py-2 text-left text-[12px] font-medium text-text-3 transition-colors hover:bg-accent hover:text-foreground"
            >
              <ChevronRight
                aria-hidden
                strokeWidth={2}
                className={cn("h-3.5 w-3.5 transition-transform", verUsados && "rotate-90")}
              />
              {yaEnPedido.length} ya en el pedido
            </button>
            {verUsados && (
              <ul
                id={usadosId}
                aria-label="Artículos ya en el pedido"
                className="max-h-40 overflow-y-auto border-b p-1.5"
              >
                {usadosVisibles.length === 0 ? (
                  <li className="px-2.5 py-2 text-xs text-text-3">
                    Ninguno coincide con la búsqueda.
                  </li>
                ) : (
                  usadosVisibles.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center gap-2 rounded-md px-2.5 py-1.5 text-sm text-text-3"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">{item.name}</span>
                        <span className="block truncate font-mono text-[11px] text-text-4">
                          {item.sku}
                        </span>
                      </span>
                      <span className="shrink-0 text-[11px]">renglón {usados.get(item.id)}</span>
                    </li>
                  ))
                )}
              </ul>
            )}
          </>
        )}

        <ul
          id={listaId}
          role="listbox"
          aria-label="Artículos"
          className="min-h-0 flex-1 overflow-y-auto p-1.5"
        >
          {visibles.length === 0 ? (
            <li className="px-3 py-6 text-center text-sm text-text-3">
              {!q && disponibles.length === 0 && yaEnPedido.length > 0
                ? "Ya está todo el catálogo en el pedido."
                : "No hay artículos que coincidan."}
            </li>
          ) : (
            visibles.map((item, index) => (
              <li
                key={item.id}
                id={`${id}-${item.id}`}
                role="option"
                aria-selected={index === activo}
                data-indice={index}
                onMouseEnter={() => setActivo(index)}
                onClick={() => onPick(item)}
                className={cn(
                  "flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-sm",
                  index === activo ? "bg-accent text-foreground" : "text-text-2"
                )}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-foreground">{item.name}</span>
                  <span className="block truncate font-mono text-[11px] text-text-3">{item.sku}</span>
                </span>
                <span
                  className={cn(
                    "shrink-0 text-[11px] tabular-nums",
                    item.stock > 0 ? "text-text-3" : "text-warning-text"
                  )}
                >
                  {item.stock > 0 ? `${item.stock} ${item.unit}` : "sin existencia"}
                </span>
              </li>
            ))
          )}
        </ul>

        <p className="border-t px-4 py-2 text-[11px] text-text-3">
          ↑ ↓ para moverte · Enter para agregar · Esc para cerrar
        </p>
      </div>
    </div>,
    document.body
  );
}
