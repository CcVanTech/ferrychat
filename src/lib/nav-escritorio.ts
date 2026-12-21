/**
 * Navegación global de escritorio (prototipo A/B): lateral (por defecto) o
 * barra superior. La elección es personal y local (cookie), como la
 * apariencia: no viaja en `organization.metadata`, no cambia los defaults del
 * negocio y no necesita migración.
 *
 * Debajo de `lg` el menú siempre es el cajón vertical actual, se haya
 * elegido lo que se haya elegido.
 */
export const NAV_ESCRITORIO_COOKIE = "ferrychat-nav-escritorio";
export const NAV_ESCRITORIO_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export type NavegacionEscritorio = "lateral" | "superior";
export const NAV_ESCRITORIO_POR_DEFECTO: NavegacionEscritorio = "lateral";

/**
 * Cookie ausente o manipulada → lateral, el comportamiento de siempre.
 * Nunca lanza: la lee el layout de toda la app.
 */
export function normalizarNavegacionEscritorio(
  valor: string | null | undefined
): NavegacionEscritorio {
  return valor === "superior" ? "superior" : "lateral";
}
