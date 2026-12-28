"use client";

import { useEffect, useId, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";

export type OpcionCombobox = { valor: string; etiqueta: string };

/**
 * Campo con autocompletado (patrón combobox de ARIA): escribir filtra, ↑ ↓
 * mueven, Enter o clic eligen y Escape o salir del campo dejan lo elegido.
 * Escribir sin elegir nunca cambia el valor.
 */
export function Combobox({
  id,
  valor,
  texto,
  filtrar,
  onElegir,
  vacio,
}: {
  id: string;
  valor: string;
  /** Lo que muestra el campo cuando no se está escribiendo. */
  texto: string;
  filtrar: (consulta: string) => OpcionCombobox[];
  onElegir: (valor: string) => void;
  vacio: string;
}) {
  const base = useId();
  const listaId = `${base}-lista`;
  const [abierto, setAbierto] = useState(false);
  const [consulta, setConsulta] = useState<string | null>(null);
  const [activo, setActivo] = useState(0);

  const opciones = abierto ? filtrar(consulta ?? "") : [];
  const activaId = opciones[activo] ? `${base}-${activo}` : undefined;

  useEffect(() => {
    if (activaId) document.getElementById(activaId)?.scrollIntoView({ block: "nearest" });
  }, [activaId]);

  function abrir() {
    if (abierto) return;
    setActivo(Math.max(filtrar("").findIndex((o) => o.valor === valor), 0));
    setAbierto(true);
  }

  function cerrar() {
    setAbierto(false);
    setConsulta(null);
  }

  function elegir(opcion: OpcionCombobox) {
    onElegir(opcion.valor);
    cerrar();
  }

  function teclas(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!abierto) return abrir();
      const paso = e.key === "ArrowDown" ? 1 : -1;
      setActivo((i) => Math.min(Math.max(i + paso, 0), Math.max(opciones.length - 1, 0)));
    } else if (e.key === "Enter" && abierto) {
      e.preventDefault();
      const opcion = opciones[activo];
      if (opcion) elegir(opcion);
    } else if (e.key === "Escape" && abierto) {
      e.preventDefault();
      cerrar();
    }
  }

  return (
    <div className="relative">
      <Input
        id={id}
        role="combobox"
        aria-expanded={abierto}
        aria-controls={listaId}
        aria-autocomplete="list"
        aria-activedescendant={activaId}
        autoComplete="off"
        spellCheck={false}
        className="truncate pr-9 max-sm:h-11"
        value={consulta ?? texto}
        onChange={(e) => {
          setConsulta(e.target.value);
          setActivo(0);
          setAbierto(true);
        }}
        onFocus={(e) => e.target.select()}
        onClick={(e) => {
          if (!abierto) e.currentTarget.select();
          abrir();
        }}
        onBlur={cerrar}
        onKeyDown={teclas}
      />
      <ChevronDown
        aria-hidden
        strokeWidth={1.8}
        className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-3"
      />
      <div
        hidden={!abierto}
        // Sin esto, pulsar en la lista o en su barra quita el foco y la cierra.
        onMouseDown={(e) => e.preventDefault()}
        className="absolute inset-x-0 top-full z-30 mt-1 rounded-md border bg-popover text-popover-foreground shadow-pop"
      >
        <ul id={listaId} role="listbox" className="max-h-[min(20rem,45dvh)] overflow-y-auto p-1">
          {opciones.map((opcion, i) => (
            <li
              key={opcion.valor}
              id={`${base}-${i}`}
              role="option"
              aria-selected={i === activo}
              onMouseMove={() => setActivo(i)}
              onClick={() => elegir(opcion)}
              className={cn(
                "flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-2 text-sm",
                i === activo ? "bg-accent text-foreground" : "text-text-2"
              )}
            >
              <span className="min-w-0 break-words">{opcion.etiqueta}</span>
              {opcion.valor === valor && <Check aria-label="Elegida" className="h-4 w-4 shrink-0" />}
            </li>
          ))}
        </ul>
        {abierto && opciones.length === 0 && <p className="px-3 py-4 text-center text-sm text-text-3">{vacio}</p>}
      </div>
      <p role="status" className="sr-only">
        {!abierto || consulta === null ? "" : opciones.length === 0 ? vacio : `Resultados: ${opciones.length}`}
      </p>
    </div>
  );
}
