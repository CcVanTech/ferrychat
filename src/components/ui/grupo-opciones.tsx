"use client";

import { useRef, type ReactNode } from "react";

/**
 * `radiogroup` genérico con tabulación móvil: solo la opción marcada entra en
 * el orden de Tab; las flechas, Inicio y Fin mueven y eligen. Quien lo usa
 * dibuja cada opción (`renderOpcion`) y le da su nombre accesible.
 */
export function GrupoOpciones<Valor extends string>({
  opciones, valor, onCambio, etiqueta, deshabilitado, className, renderOpcion,
}: {
  opciones: ReadonlyArray<Valor>;
  /** null = nada elegido: la primera opción es la parada de Tab. */
  valor: Valor | null;
  onCambio: (valor: Valor) => void;
  etiqueta: string;
  deshabilitado?: boolean;
  className?: string;
  renderOpcion: (
    opcion: Valor,
    props: {
      ref: (el: HTMLButtonElement | null) => void;
      role: "radio";
      type: "button";
      "aria-checked": boolean;
      tabIndex: number;
      disabled: boolean | undefined;
      onClick: () => void;
      onKeyDown: (e: React.KeyboardEvent) => void;
    },
    marcada: boolean
  ) => ReactNode;
}) {
  const refs = useRef(new Map<Valor, HTMLButtonElement>());

  function alTeclear(e: React.KeyboardEvent, actual: Valor) {
    if (deshabilitado) return;
    const i = opciones.indexOf(actual);
    const j =
      e.key === "ArrowRight" || e.key === "ArrowDown" ? (i + 1) % opciones.length
      : e.key === "ArrowLeft" || e.key === "ArrowUp" ? (i - 1 + opciones.length) % opciones.length
      : e.key === "Home" ? 0
      : e.key === "End" ? opciones.length - 1
      : -1;
    if (j < 0) return;
    e.preventDefault();
    const siguiente = opciones[j]!;
    onCambio(siguiente);
    refs.current.get(siguiente)?.focus();
  }

  return (
    <div role="radiogroup" aria-label={etiqueta} className={className}>
      {opciones.map((opcion) => {
        const marcada = opcion === valor;
        return (
          <span key={opcion} className="contents">
            {renderOpcion(opcion, {
              ref: (el) => { if (el) refs.current.set(opcion, el); else refs.current.delete(opcion); },
              role: "radio",
              type: "button",
              "aria-checked": marcada,
              tabIndex: marcada || (valor === null && opcion === opciones[0]) ? 0 : -1,
              disabled: deshabilitado,
              onClick: () => onCambio(opcion),
              onKeyDown: (e) => alTeclear(e, opcion),
            }, marcada)}
          </span>
        );
      })}
    </div>
  );
}
