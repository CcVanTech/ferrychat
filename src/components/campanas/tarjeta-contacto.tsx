"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { EllipsisVertical } from "lucide-react";
import { MenuFlotante, ITEM_MENU } from "@/components/inventory/menu-flotante";
import { Badge } from "@/components/ui/badge";
import { CLASE_ESQUINA, SeleccionEnEsquina } from "@/components/ui/casilla";
import { alClicCuerpo } from "@/components/lista/clic-cuerpo";
import type { Audiencia, Contacto } from "@/lib/campanas/tipos";
import { cn } from "@/lib/utils";

export type AccionContacto = { etiqueta: string; alElegir: () => void };

/**
 * Contacto marcable. Reposo: «⋮» (solo si hay acciones) arriba a la derecha; con selección, la casilla ocupa esa
 * misma esquina. Tocar el cuerpo marca. Marcar NO cambia la campaña ni la audiencia.
 */
export function TarjetaContacto({ contacto, audiencias, marcado, enSeleccion, onAlternar, acciones, children }: {
  contacto: Contacto;
  audiencias: readonly Audiencia[];
  marcado: boolean;
  enSeleccion: boolean;
  onAlternar: () => void;
  acciones: readonly AccionContacto[];
  children?: ReactNode;
}) {
  const segmentos = audiencias.filter((a) => a.contactoIds.includes(contacto.id));
  return (
    <li
      className="tarjeta-lista relative cursor-pointer rounded-xl border p-3"
      data-seleccionada={marcado ? "" : undefined}
      onClick={(e) => alClicCuerpo(e, onAlternar)}
    >
      <SeleccionEnEsquina
        checked={marcado}
        onChange={onAlternar}
        etiqueta={`Marcar a ${contacto.nombre}`}
        visible={enSeleccion}
      />
      {!enSeleccion && acciones.length > 0 && <MenuContacto nombre={contacto.nombre} acciones={acciones} />}
      <div className="min-w-0">
        <p className="min-h-6 break-words pr-10 text-sm font-semibold">{contacto.nombre}</p>
        <p className="pr-10 text-[13px] text-text-3">
          <span className="whitespace-nowrap">{contacto.telefono}</span> · {contacto.ciudad ?? "Sin ciudad"}
        </p>
        <ul className="mt-1.5 flex flex-wrap gap-1" aria-label={`Segmentos de ${contacto.nombre}`}>
          {segmentos.map((s) => <li key={s.id}><Badge variant="secondary">{s.nombre}</Badge></li>)}
          {segmentos.length === 0 && <li><Badge variant="outline">Sin segmento</Badge></li>}
        </ul>
        {children}
      </div>
    </li>
  );
}

function MenuContacto({ nombre, acciones }: { nombre: string; acciones: readonly AccionContacto[] }) {
  const [abierto, setAbierto] = useState(false);
  const boton = useRef<HTMLButtonElement>(null);
  const primera = useRef<HTMLButtonElement>(null);
  // `MenuFlotante` enfoca antes de hacerse visible y el foco no entra: se repite en el siguiente cuadro.
  useEffect(() => {
    if (!abierto) return;
    const cuadro = requestAnimationFrame(() => primera.current?.focus());
    return () => cancelAnimationFrame(cuadro);
  }, [abierto]);
  return (
    <>
      <button
        ref={boton}
        type="button"
        aria-label={`Opciones de ${nombre}`}
        aria-haspopup="menu"
        aria-expanded={abierto}
        onClick={() => setAbierto((v) => !v)}
        className={cn(
          CLASE_ESQUINA,
          "grid h-[var(--area-seleccion)] w-[var(--area-seleccion)] place-items-center rounded-full text-text-2 hover:bg-brand-soft hover:text-brand-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          // Con la casilla enfocada, comparte esquina: se aparta sin salir del orden de Tab.
          "peer-has-[:focus-visible]:pointer-events-none peer-has-[:focus-visible]:opacity-0",
        )}
      >
        <EllipsisVertical className="h-4 w-4" aria-hidden />
      </button>
      {abierto && (
        <MenuFlotante ancla={boton.current} etiqueta={`Opciones de ${nombre}`} onCerrar={() => setAbierto(false)}>
          {acciones.map((a, i) => (
            <button
              key={a.etiqueta}
              ref={i === 0 ? primera : undefined}
              type="button"
              role="menuitem"
              className={cn(ITEM_MENU, "!min-h-11")}
              onClick={() => { setAbierto(false); boton.current?.focus(); a.alElegir(); }}
            >
              {a.etiqueta}
            </button>
          ))}
        </MenuFlotante>
      )}
    </>
  );
}
