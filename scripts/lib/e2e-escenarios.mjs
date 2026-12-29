/**
 * Escenarios parciales de los guiones E2E (`--solo=<escenario>`). Lógica pura,
 * común al ejecutor y a la entrada directa (`node scripts/e2e-<guion>.mjs`):
 * un nombre o una opción mal escritos fallan, nunca acaban en un éxito vacío.
 */

/** Guiones que admiten `--solo`. Estos guiones no aceptan ningún otro argumento. */
export const ESCENARIOS = {
  pedidos: ["cajones", "seleccion", "barra"],
  envios: ["filtros"],
};

/** Nombres históricos equivalentes a `--solo=<escenario>`. */
const ALIAS_SOLO = { pedidos: { "--solo-cajones": "cajones" } };

const pideEscenario = (arg) => /^--solo($|[=-])/.test(arg);
const esVerdadero = (valor) => /^(1|true|si|sí|yes)$/i.test(String(valor ?? "").trim());

/**
 * Argumentos propios de un guion con escenarios.
 *
 * @param {string} guion
 * @param {string[]} [args]
 * @param {{ sinUi?: string | boolean }} [opciones] `sinUi`: valor de `E2E_SIN_UI`.
 * @returns {{ solo: string | null, error: string | null }}
 */
export function analizarEscenario(guion, args = [], { sinUi } = {}) {
  const validos = ESCENARIOS[guion] ?? [];
  const alias = ALIAS_SOLO[guion] ?? {};
  const opciones = `Opciones de ${guion}: ${validos.map((e) => `--solo=${e}`).join(", ")}.`;
  const fallo = (error) => ({ solo: null, error });
  let solo = null;
  for (const arg of args) {
    const nombre = alias[arg] ?? (arg.startsWith("--solo=") ? arg.slice("--solo=".length) : null);
    if (nombre === null || !validos.includes(nombre)) return fallo(`Argumento no válido: «${arg}». ${opciones}`);
    if (solo && solo !== nombre) return fallo(`Solo se admite un escenario por corrida. ${opciones}`);
    solo = nombre;
  }
  if (solo && esVerdadero(sinUi)) {
    return fallo(`--solo=${solo} necesita navegador y no admite --sin-ui ni E2E_SIN_UI=1.`);
  }
  return { solo, error: null };
}

/**
 * Comprobación previa del ejecutor, antes de tomar el bloqueo y lanzar nada.
 *
 * @param {{ lista: string[], args: string[], todos?: boolean, fallidos?: boolean, sinUi?: string | boolean }} corrida
 * @returns {string | null} mensaje de error, o `null` si se puede correr.
 */
export function validarEscenarioDeCorrida({ lista, args, todos = false, fallidos = false, sinUi }) {
  const conSolo = args.some(pideEscenario);
  if (conSolo) {
    if (todos || fallidos) return "--solo no se combina con --all ni con --fallidos.";
    if (lista.length !== 1) return "--solo se usa con un único guion.";
    if (!ESCENARIOS[lista[0]]) return `El guion ${lista[0]} no tiene escenarios --solo.`;
  }
  const guion = lista.find((nombre) => ESCENARIOS[nombre]);
  if (!guion || !args.length) return null;
  // Sin `--solo`, `E2E_SIN_UI` sigue significando lo de siempre.
  return analizarEscenario(guion, args, { sinUi: conSolo ? sinUi : false }).error;
}
