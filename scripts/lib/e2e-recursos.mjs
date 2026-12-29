/**
 * Lógica pura de los límites de recursos de los E2E (`run-e2e.mjs` y
 * `e2e-aislado.mjs`): topes de tiempo y memoria, decisión de paralelismo por
 * recursos libres, bloqueo entre worktrees y RSS del árbol de procesos.
 * Sin procesos ni archivos salvo `rutaBloqueo`: se prueba en Vitest.
 */
import os from "node:os";
import path from "node:path";

/** Tope por guion: 5 min. */
export const TOPE_GUION_MS = 5 * 60_000;
/**
 * Excepciones documentadas: guiones que tardan más por diseño (esperas reales
 * de ventana, reintentos y el Laboratorio) y no por bucle ni cuelgue.
 * `despacho`: ~8 min medidos; se deja margen para el primer arranque lento.
 */
// `selftest` y `resultados` miden ~4 min 15 s (corren el Laboratorio entero): el
// general de 5 min no les deja margen en un equipo cargado.
export const TOPES_POR_GUION = {
  despacho: 12 * 60_000,
  selftest: 10 * 60_000,
  resultados: 10 * 60_000,
};
/** Tope efectivo de un guion: su excepción si existe; si no, el general. */
export function topeDeGuion(nombre, porGuion = TOPES_POR_GUION) {
  const propio = Number(porGuion?.[nombre]);
  return Number.isFinite(propio) && propio > 0 ? propio : TOPE_GUION_MS;
}
/** Tope de arranque de la app de un trabajador: 90 s. */
export const TOPE_APP_MS = 90_000;
/** Tope de RSS del árbol de una app: 3 GB. */
export const RSS_APP_MB = 3 * 1024;
/** `--max-old-space-size` de la app: 1.5 GB. */
export const HEAP_APP_MB = 1536;
/** Espera máxima si otra corrida tiene el bloqueo: 15 min. */
export const ESPERA_BLOQUEO_MS = 15 * 60_000;
/** Memoria libre mínima para permitir más de un trabajador: 4 GB. */
export const MIN_MEMORIA_MB = 4096;

/** Número positivo desde una variable de entorno; si no vale, el defecto. */
export function numeroPositivo(valor, defecto) {
  const n = Number(valor);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : defecto;
}

/** Archivo de bloqueo único de la máquina, compartido por todos los worktrees. */
export function rutaBloqueo(tmp = os.tmpdir()) {
  return path.join(tmp, "ferrychat-e2e.lock");
}

/**
 * ¿El bloqueo leído sigue vivo? Lo está si su PID existe (o es este proceso).
 * Un JSON corrupto o un PID muerto dejan el bloqueo libre.
 */
export function bloqueoActivo(
  datos,
  procesoVivo = (pid) => {
    try {
      process.kill(pid, 0);
      return true;
    } catch (error) {
      return error?.code === "EPERM";
    }
  }
) {
  if (!datos || !Number.isInteger(datos.pid) || datos.pid <= 0) return false;
  if (datos.pid === process.pid) return true;
  return procesoVivo(datos.pid);
}

/** Texto legible del bloqueo: quién lo tiene, dónde y desde cuándo. */
export function describirBloqueo(datos) {
  if (!datos || typeof datos !== "object") return "bloqueo desconocido";
  const desde = Number.isFinite(Number(datos.inicio))
    ? new Date(Number(datos.inicio)).toISOString()
    : "?";
  return `pid ${datos.pid} · ${datos.raiz ?? "worktree desconocido"} · desde ${desde}`;
}

/** `ps -axo pid=,ppid=,rss=` (rss en KB) → [{ pid, ppid, rssKB }]. */
export function parsearPs(texto) {
  const procesos = [];
  for (const linea of String(texto ?? "").split(/\r?\n/)) {
    const partes = linea.trim().split(/\s+/);
    if (partes.length < 3) continue;
    const pid = Number(partes[0]);
    const ppid = Number(partes[1]);
    const rssKB = Number(partes[2]);
    if (!Number.isInteger(pid) || !Number.isInteger(ppid) || !Number.isFinite(rssKB)) continue;
    procesos.push({ pid, ppid, rssKB });
  }
  return procesos;
}

/** Suma el RSS (KB) de `raizPid` y todos sus descendientes. */
export function sumarArbolRss(procesos, raizPid) {
  const hijos = new Map();
  for (const p of procesos) {
    if (!hijos.has(p.ppid)) hijos.set(p.ppid, []);
    hijos.get(p.ppid).push(p);
  }
  let total = 0;
  const pila = [raizPid];
  const vistos = new Set();
  for (const p of procesos) {
    if (p.pid === raizPid) total += Number(p.rssKB) || 0;
  }
  while (pila.length) {
    const pid = pila.pop();
    if (vistos.has(pid)) continue;
    vistos.add(pid);
    for (const hijo of hijos.get(pid) ?? []) {
      total += Number(hijo.rssKB) || 0;
      pila.push(hijo.pid);
    }
  }
  return total;
}

/** ¿El pico (MB) supera el tope? Un tope <= 0 lo desactiva. */
export function superaTopeMemoria(picoMB, topeMB) {
  return Number.isFinite(topeMB) && topeMB > 0 && Number.isFinite(picoMB) && picoMB > topeMB;
}

/**
 * Con recursos escasos (memoria libre baja o carga de 1 min por encima de los
 * núcleos) baja a 1 trabajador. Con `paralelo` 1 no cambia nada.
 */
export function evaluarMemoria({
  paralelo,
  memoriaLibreMB,
  carga1m,
  nucleos,
  minimoMemoriaMB = MIN_MEMORIA_MB,
  cargaMaxima = nucleos,
}) {
  const motivos = [];
  if (!(Number(memoriaLibreMB) >= minimoMemoriaMB)) {
    motivos.push(`memoria libre ${Math.round(Number(memoriaLibreMB) || 0)} MB < ${minimoMemoriaMB} MB`);
  }
  if (Number(carga1m) > Number(cargaMaxima)) {
    motivos.push(`carga ${Number(carga1m).toFixed(1)} > ${cargaMaxima} (núcleos)`);
  }
  if (Number(paralelo) > 1 && motivos.length > 0) {
    return { paralelo: 1, bajado: true, motivos };
  }
  return { paralelo: Number(paralelo) || 1, bajado: false, motivos };
}

/** Bytes → texto corto de memoria (MB o GB). */
export function formatearPico(mb) {
  if (!Number.isFinite(mb) || mb <= 0) return "0 MB";
  return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`;
}
