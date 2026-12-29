"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { CalendarDays } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatearFecha } from "@/lib/fechas";
import {
  borrarEnFecha,
  formatearMascaraFecha,
  posicionTrasDigitos,
  revisarFecha,
} from "@/lib/campo-fecha";
import { useZonaNegocio } from "@/components/zona-negocio";

/**
 * 097 — Campo de fecha único del CRM.
 *
 * La entrada es texto `AAAA-MM-DD` con máscara (el orden no depende del idioma
 * del navegador), valida fechas reales y respeta `min`/`max`. El botón del
 * calendario abre el selector nativo con `showPicker()` desde un `<input
 * type="date">` oculto: este archivo es el ÚNICO lugar del código donde puede
 * existir `type="date"`. Si el navegador no trae `showPicker()`, el botón no
 * se pinta y el campo de texto sigue funcionando igual.
 */
export type CampoFechaProps = {
  /** Fecha civil ISO (`AAAA-MM-DD`) o vacío. */
  value: string | null | undefined;
  /** Recibe la fecha ISO válida o `""` si el texto está vacío/incompleto/inválido. */
  onChange: (iso: string) => void;
  min?: string;
  max?: string;
  id?: string;
  name?: string;
  required?: boolean;
  disabled?: boolean;
  autoFocus?: boolean;
  "aria-label"?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean | "true" | "false";
  className?: string;
};

export function CampoFecha({
  value,
  onChange,
  min,
  max,
  id,
  name,
  required = false,
  disabled = false,
  autoFocus = false,
  "aria-label": ariaLabel,
  "aria-describedby": ariaDescribedBy,
  "aria-invalid": ariaInvalidExterno,
  className,
}: CampoFechaProps) {
  const autoId = useId();
  const campoId = id ?? `${autoId}-fecha`;
  const errorId = `${campoId}-error`;
  const zona = useZonaNegocio();
  const [texto, setTexto] = useState(() => formatearMascaraFecha(value ?? ""));
  const [tocado, setTocado] = useState(false);
  const [soportaPicker, setSoportaPicker] = useState(false);
  const textoRef = useRef<HTMLInputElement>(null);
  const pickerRef = useRef<HTMLInputElement>(null);
  const ultimoEmitido = useRef(value ?? "");
  const cursorPendiente = useRef<number | null>(null);

  const revision = revisarFecha(texto, { min, max });
  const iso = revision.estado === "valida" ? revision.iso : "";

  useEffect(() => {
    setSoportaPicker(
      typeof HTMLInputElement !== "undefined" &&
        typeof (HTMLInputElement.prototype as HTMLInputElement & { showPicker?: unknown }).showPicker === "function"
    );
  }, []);

  // Un cambio de `value` venido de fuera (carga asíncrona, limpiar desde el
  // padre…) actualiza el texto. Lo que acaba de emitir el campo no se pisa:
  // así un borrador parcial o inválido sigue viéndose mientras se teclea.
  useEffect(() => {
    const externo = value ?? "";
    if (externo === ultimoEmitido.current) return;
    ultimoEmitido.current = externo;
    setTexto(formatearMascaraFecha(externo));
  }, [value]);

  const mensajeError =
    revision.estado === "invalida"
      ? "Fecha inválida."
      : revision.estado === "antes-de-min" && min
        ? `La fecha mínima es ${formatearFecha(min, { zona })}.`
        : revision.estado === "despues-de-max" && max
          ? `La fecha máxima es ${formatearFecha(max, { zona })}.`
          : revision.estado === "incompleta" && tocado
            ? "Completa la fecha (AAAA-MM-DD)."
            : null;

  // `required`/submit nativos: un texto incompleto o inválido no puede pasar
  // el formulario como si tuviera fecha.
  useEffect(() => {
    textoRef.current?.setCustomValidity(mensajeError ?? "");
  }, [mensajeError]);

  useLayoutEffect(() => {
    const pendiente = cursorPendiente.current;
    if (pendiente === null) return;
    cursorPendiente.current = null;
    const el = textoRef.current;
    if (!el) return;
    const pos = Math.min(pendiente, el.value.length);
    el.setSelectionRange(pos, pos);
  }, [texto]);

  function emitir(siguiente: string) {
    if (ultimoEmitido.current === siguiente) return;
    ultimoEmitido.current = siguiente;
    onChange(siguiente);
  }

  function alEscribir(e: React.ChangeEvent<HTMLInputElement>) {
    const crudo = e.target.value;
    const pos = e.target.selectionStart ?? crudo.length;
    const digitosAntes = crudo.slice(0, pos).replace(/\D/g, "").length;
    const rev = revisarFecha(crudo, { min, max });
    const cursor = posicionTrasDigitos(Math.min(digitosAntes, rev.texto.replace(/\D/g, "").length));
    e.target.value = rev.texto;
    setTexto(rev.texto);
    emitir(rev.estado === "valida" ? rev.iso : "");
    if (rev.texto === texto) {
      e.target.setSelectionRange(cursor, cursor);
    } else {
      cursorPendiente.current = cursor;
    }
  }

  function alTeclear(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Backspace" && e.key !== "Delete") return;
    const el = e.currentTarget;
    const cambio = borrarEnFecha(
      texto,
      el.selectionStart ?? 0,
      el.selectionEnd ?? 0,
      e.key
    );
    if (!cambio) return;
    e.preventDefault();
    const rev = revisarFecha(cambio.texto, { min, max });
    setTexto(cambio.texto);
    emitir(rev.estado === "valida" ? rev.iso : "");
    cursorPendiente.current = cambio.cursor;
    if (cambio.texto === texto) el.setSelectionRange(cambio.cursor, cambio.cursor);
  }

  function abrirSelector() {
    const el = pickerRef.current;
    if (!el) return;
    try {
      el.showPicker();
    } catch {
      textoRef.current?.focus();
    }
  }

  function alElegirEnCalendario(e: React.ChangeEvent<HTMLInputElement>) {
    const rev = revisarFecha(e.target.value, { min, max });
    const siguiente = rev.estado === "valida" ? rev.iso : "";
    setTexto(siguiente);
    emitir(siguiente);
    setTocado(true);
  }

  const mostrandoError = Boolean(mensajeError);
  const ariaInvalid = mostrandoError || ariaInvalidExterno === true || ariaInvalidExterno === "true";
  const describedBy = cn(ariaDescribedBy ?? "", mostrandoError ? errorId : "").trim() || undefined;

  return (
    <div className={cn("min-w-0", className)}>
      <div className="relative flex w-full min-w-0 items-stretch gap-1">
        <input
          ref={textoRef}
          id={campoId}
          name={name}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          placeholder="AAAA-MM-DD"
          maxLength={10}
          min={min}
          max={max}
          autoFocus={autoFocus}
          required={required}
          disabled={disabled}
          value={texto}
          aria-label={ariaLabel}
          aria-invalid={ariaInvalid || undefined}
          aria-describedby={describedBy}
          onChange={alEscribir}
          onKeyDown={alTeclear}
          onBlur={() => setTocado(true)}
          className={cn(
            "h-11 w-full min-w-0 flex-1 rounded-md border bg-background px-2.5 text-sm text-foreground shadow-sm transition-[border-color,box-shadow] placeholder:text-text-3 focus-visible:border-brand focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-brand-soft disabled:cursor-not-allowed disabled:opacity-50",
            mostrandoError ? "border-danger-text" : "border-input"
          )}
        />
        {soportaPicker && (
          <>
            <button
              type="button"
              onClick={abrirSelector}
              disabled={disabled}
              aria-label="Elegir fecha en el calendario"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-input bg-background text-text-2 shadow-sm transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
            >
              <CalendarDays className="h-4 w-4" aria-hidden />
            </button>
            <input
              ref={pickerRef}
              type="date"
              tabIndex={-1}
              aria-hidden="true"
              disabled={disabled}
              value={iso}
              min={min}
              max={max}
              onChange={alElegirEnCalendario}
              className="pointer-events-none absolute bottom-0 left-0 h-px w-px opacity-0"
            />
          </>
        )}
      </div>
      {mensajeError && (
        <p id={errorId} role="alert" className="mt-1 text-[11px] leading-snug text-danger-text">
          {mensajeError}
        </p>
      )}
    </div>
  );
}
