/**
 * Lógica pura de `scripts/run-e2e.mjs`: análisis de argumentos, selección de
 * guiones, exclusividad de los que comparten ajustes globales, duración y
 * tabla final. Sin proceso, sin archivos ni consola: se prueba en Vitest.
 */
import { createHash } from "node:crypto";
import os from "node:os";
import path from "node:path";

/** Alias históricos → nombre real del archivo (sin `e2e-` ni `.mjs`). */
export const ALIAS_DEFECTO = {
  lista: "lista-compartida",
  fijar: "fijar-chats",
  "no-se-pierda": "que-no-se-pierda-nada",
};

/**
 * Grupos de guiones que NO pueden correr a la vez entre sí. El ejecutor en
 * paralelo los serializa dentro de su grupo y deja correr a los demás.
 *
 * `whatsapp`: todos estos guiones hacen `PUT /api/settings/whatsapp`, que
 * sobrescribe la única fila de credenciales de la organización
 * (`meta_credentials` tiene una fila por organización). El guion que escribe
 * después deja al anterior con un `phoneNumberId` que ya no existe, y el
 * wa-mock (`POST /api/dev/wa-mock/inbound`) enruta por ese id: los entrantes
 * del primero se descartan o no crean su conversación. Además, `envios`
 * cambia Ajustes › Empresa e Impresión, y `pedidos` toca Ajustes › Instagram.
 *
 * Los demás guiones de la tanda (`familias`, `familias-iconos`,
 * `inventario-reposicion`) solo usan datos con sufijo propio de su corrida en
 * Inventario/Familias y no escriben ajustes globales, así que pueden coincidir
 * con los anteriores y entre ellos.
 */
export const GRUPOS_EXCLUSIVOS = {
  whatsapp: ["cobro", "entrega", "envios", "pedidos", "seguimiento-cobro", "url-bandeja"],
};

/**
 * @param {string} nombre
 * @param {Record<string, string>} [alias]
 * @param {string[]} [disponibles]
 * @returns {string | null}
 */
export function resolverNombre(nombre, alias = ALIAS_DEFECTO, disponibles = []) {
  const real = alias[nombre] ?? nombre;
  return disponibles.includes(real) ? real : null;
}

function dividirLista(valor) {
  return String(valor ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function parsearParalelo(texto, resultado) {
  if (!/^\d+$/.test(String(texto ?? "").trim())) {
    resultado.errores.push(`--paralelo necesita un entero positivo (recibí «${texto}»).`);
    return;
  }
  const n = Number.parseInt(String(texto).trim(), 10);
  if (!Number.isInteger(n) || n < 1) {
    resultado.errores.push(`--paralelo necesita un entero mayor o igual a 1 (recibí «${texto}»).`);
    return;
  }
  resultado.paralelo = n;
}

/**
 * @typedef {Object} ResultadoArgumentos
 * @property {boolean} ayuda
 * @property {boolean} listar
 * @property {boolean} todos
 * @property {boolean} yes
 * @property {boolean} sinUi
 * @property {boolean} fallidos
 * @property {number} paralelo
 * @property {string[]} excluir
 * @property {string[]} nombres
 * @property {string[]} args
 * @property {string[]} errores
 * @property {string | null} desconocido
 */

/**
 * Analiza `argv` sin tocar el entorno:
 *  - `--help|-h`, `--list`, `--all`, `--yes`, `--sin-ui`
 *  - `--excluir=a,b`, `--paralelo=N` (o `--paralelo N`), `--fallidos`
 *  - varios nombres: los posicionales conocidos se acumulan en `nombres`
 *  - el primer posicional desconocido es error (como hasta ahora); los
 *    siguientes desconocidos y los que empiezan por `-` viajan en `args`
 *
 * @param {string[]} [argv]
 * @param {{ alias?: Record<string, string>, disponibles?: string[] }} [opciones]
 * @returns {ResultadoArgumentos}
 */
export function analizarArgumentos(argv = [], { alias = ALIAS_DEFECTO, disponibles = [] } = {}) {
  const resultado = {
    ayuda: false,
    listar: false,
    todos: false,
    yes: false,
    sinUi: false,
    fallidos: false,
    paralelo: 1,
    excluir: [],
    nombres: [],
    args: [],
    errores: [],
    desconocido: null,
  };
  let primerPosicional = false;
  for (let i = 0; i < argv.length; i++) {
    const a = String(argv[i]);
    if (a === "--help" || a === "-h") resultado.ayuda = true;
    else if (a === "--list") resultado.listar = true;
    else if (a === "--all") resultado.todos = true;
    else if (a === "--yes") resultado.yes = true;
    else if (a === "--sin-ui") resultado.sinUi = true;
    else if (a === "--fallidos") resultado.fallidos = true;
    else if (a.startsWith("--excluir=")) {
      resultado.excluir.push(...dividirLista(a.slice("--excluir=".length)));
    } else if (a === "--paralelo") {
      const siguiente = argv[i + 1];
      if (siguiente === undefined) resultado.errores.push("--paralelo necesita un valor (--paralelo=N).");
      else {
        parsearParalelo(siguiente, resultado);
        i++;
      }
    } else if (a.startsWith("--paralelo=")) {
      parsearParalelo(a.slice("--paralelo=".length), resultado);
    } else if (a.startsWith("-")) {
      resultado.args.push(a);
    } else {
      const real = resolverNombre(a, alias, disponibles);
      if (!primerPosicional) {
        primerPosicional = true;
        if (real) resultado.nombres.push(real);
        else resultado.desconocido = a;
      } else if (real) {
        resultado.nombres.push(real);
      } else {
        resultado.args.push(a);
      }
    }
  }
  if (resultado.todos && resultado.fallidos) {
    resultado.errores.push("--all y --fallidos no se usan juntos.");
  }
  if (resultado.fallidos && resultado.nombres.length > 0) {
    resultado.errores.push("--fallidos no se combina con nombres explícitos.");
  }
  return resultado;
}

/**
 * Lista final de guiones a correr (nombres reales, sin duplicados y sin excluidos).
 *
 * @param {{ todos?: boolean, fallidos?: boolean, nombres?: string[], disponibles?: string[], alias?: Record<string, string>, excluir?: string[], fallidosUltimos?: string[] }} [opciones]
 * @returns {string[]}
 */
export function seleccionarGuiones({
  todos = false,
  fallidos = false,
  nombres = [],
  disponibles = [],
  alias = ALIAS_DEFECTO,
  excluir = [],
  fallidosUltimos = [],
} = {}) {
  const fuera = new Set(excluir.map((e) => resolverNombre(e, alias, disponibles) ?? e));
  const pedidos = todos
    ? [...disponibles]
    : fallidos
      ? fallidosUltimos.map((n) => resolverNombre(n, alias, disponibles) ?? n).filter((n) => disponibles.includes(n))
      : [...nombres];
  const vistos = new Set();
  return pedidos.filter((n) => {
    if (fuera.has(n) || vistos.has(n)) return false;
    vistos.add(n);
    return true;
  });
}

/** Grupo de exclusividad al que pertenece un guion (o `null`). */
/**
 * @param {string} nombre
 * @param {Record<string, string[]>} [grupos]
 * @returns {string | null}
 */
export function grupoExclusivo(nombre, grupos = GRUPOS_EXCLUSIVOS) {
  for (const [grupo, miembros] of Object.entries(grupos)) {
    if (miembros.includes(nombre)) return grupo;
  }
  return null;
}

/**
 * @param {string} a
 * @param {string} b
 * @param {Record<string, string[]>} [grupos]
 * @returns {boolean}
 */
export function puedenCorrerJuntos(a, b, grupos = GRUPOS_EXCLUSIVOS) {
  if (a === b) return false;
  const ga = grupoExclusivo(a, grupos);
  const gb = grupoExclusivo(b, grupos);
  return !(ga !== null && ga === gb);
}

/**
 * Primer guion de `pendientes` que no choca con ninguno de `enCurso`, o `null`
 * si todos esperan a que termine alguien del mismo grupo exclusivo.
 *
 * @param {string[]} pendientes
 * @param {Iterable<string>} enCurso
 * @param {Record<string, string[]>} [grupos]
 * @returns {string | null}
 */
export function elegirSiguiente(pendientes, enCurso, grupos = GRUPOS_EXCLUSIVOS) {
  // Se materializa una sola vez: `enCurso` puede ser un iterador de un solo uso
  // (`Map.keys()`), y consumirlo por candidato dejaría a los siguientes libres.
  const activos = [...enCurso];
  for (const nombre of pendientes) {
    if (activos.every((otro) => puedenCorrerJuntos(nombre, otro, grupos))) return nombre;
  }
  return null;
}

/**
 * @param {number} ms
 * @returns {string}
 */
export function formatearDuracion(ms) {
  const total = Math.max(0, Number(ms) || 0);
  if (total < 60000) return `${(total / 1000).toFixed(1)} s`;
  const minutos = Math.floor(total / 60000);
  const segundos = ((total % 60000) / 1000).toFixed(1).padStart(4, "0");
  return `${minutos}m ${segundos} s`;
}

/**
 * Tabla final con ✓/✗, duración por guion, código si falló y log si lo hay.
 * Conserva la línea «N/M en verde».
 *
 * @param {{ nombre: string, codigo: number, ms: number, log?: string }[]} [resultados]
 * @param {{ totalMs?: number }} [opciones]
 * @returns {string}
 */
export function formatearTabla(resultados = [], { totalMs } = {}) {
  const ancho = Math.max(1, ...resultados.map((r) => String(r.nombre).length));
  const lineas = ["", "=== Resumen ==="];
  for (const r of resultados) {
    const marca = r.codigo === 0 ? "✓" : "✗";
    const estado = r.codigo === 0 ? "" : `  (código ${r.codigo})`;
    const log = r.log ? `  log: ${r.log}` : "";
    lineas.push(
      `${marca} ${String(r.nombre).padEnd(ancho)}  ${formatearDuracion(r.ms).padStart(8)}${estado}${log}`
    );
  }
  const fallidos = resultados.filter((r) => r.codigo !== 0).length;
  const total = totalMs === undefined ? "" : ` · total ${formatearDuracion(totalMs)}`;
  lineas.push(`\n${resultados.length - fallidos}/${resultados.length} en verde${total}`);
  return lineas.join("\n");
}

/** Ruta del archivo con los fallidos de la última corrida (por raíz del repo). */
export function rutaFallidos(raiz, tmp = os.tmpdir()) {
  const huella = createHash("sha256").update(String(raiz)).digest("hex").slice(0, 12);
  return path.join(tmp, `ferrychat-e2e-fallidos-${huella}.json`);
}
