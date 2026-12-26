import type { MouseEvent as ReactMouseEvent } from "react";

/**
 * Lo que es un control propio (o su etiqueta) no alterna la tarjeta: su clic ya hace lo suyo.
 * La casilla va dentro de un `<label>`, así que su área táctil también cae aquí.
 */
const SELECTOR_CONTROL = "a, button, input, label, select, textarea, [role=button], [role=group], [role=menu], [role=menuitem], [role=dialog], [role=listbox], [role=option]";

/** Clic en el cuerpo = elegir, salvo sobre un control propio o con texto seleccionado (un arrastre para copiar). */
export function alClicCuerpo(ev: ReactMouseEvent<HTMLElement>, elegir: () => void) {
  const origen = ev.target instanceof Element ? ev.target : null;
  // Un menú en portal burbujea por el árbol de React sin estar dentro de la tarjeta: no la alterna.
  if (origen && !ev.currentTarget.contains(origen)) return;
  // Solo cuentan los controles de dentro del elemento, no un ancestro que sea control.
  const control = origen?.closest(SELECTOR_CONTROL);
  if (control && ev.currentTarget.contains(control)) return;
  if (window.getSelection()?.toString()) return;
  elegir();
}
