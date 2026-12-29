import { useEffect, useRef, type RefObject } from "react";

/**
 * Escape con selección y SIN foco en ningún control (tocar una tarjeta deja el foco en `body`): limpia la selección y
 * no deja que el cajón que la contiene se cierre. Con el foco dentro de la pantalla manda su propio `onKeyDown`.
 * Si hay un diálogo que no contiene a `raiz`, Escape es de ese diálogo.
 */
export function useEscapeSinFoco(activo: boolean, limpiar: () => void, raiz: RefObject<HTMLElement | null>) {
  const alLimpiar = useRef(limpiar);
  alLimpiar.current = limpiar;
  useEffect(() => {
    if (!activo) return;
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || e.target !== document.body) return;
      const dialogos = Array.from(document.querySelectorAll('[aria-modal="true"]'));
      if (dialogos.some((d) => !d.contains(raiz.current))) return;
      e.preventDefault();
      e.stopPropagation();
      alLimpiar.current();
    };
    window.addEventListener("keydown", alTeclear, true);
    return () => window.removeEventListener("keydown", alTeclear, true);
  }, [activo, raiz]);
}
