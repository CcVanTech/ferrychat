/**
 * Lanzamiento común del navegador para los guiones E2E.
 *
 *  - `E2E_VER=1` (`pnpm e2e … --ver`) abre Chromium con ventana y más despacio
 *    (`headless: false`, `slowMo`; `E2E_SLOWMO_MS` ajusta la pausa, 120 ms por
 *    defecto). El ejecutor solo lo permite con `--paralelo=1`.
 *  - Si Chromium de Playwright no está descargado, prueba el Chrome del sistema.
 *  - Al fallar y con `E2E_CAPTURA_FALLO_DIR`, guarda una captura de cada página
 *    abierta en esa carpeta temporal antes de cerrar el navegador. El ejecutor
 *    la enseña en la tabla final; nada se escribe en el repositorio.
 *  - Si el guion revienta antes de su `try/finally`, una red de seguridad en
 *    `uncaughtException`/`unhandledRejection` captura y cierra lo que quede.
 */
import { mkdirSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

export function modoVer(valor = process.env.E2E_VER) {
  return /^(1|true|si|sí|yes)$/i.test(String(valor ?? "").trim());
}

/** Opciones puras de `chromium.launch` según el modo. */
export function opcionesNavegador({ ver = modoVer(), slowMo = process.env.E2E_SLOWMO_MS } = {}) {
  if (!ver) return {};
  const ms = Number.parseInt(String(slowMo ?? ""), 10);
  return { headless: false, slowMo: Number.isFinite(ms) && ms >= 0 ? ms : 120 };
}

const navegadoresAbiertos = new Set();

function nombreGuion() {
  return process.env.E2E_GUION_NOMBRE?.trim() || "e2e";
}

/**
 * Captura cada página de los contextos abiertos en `E2E_CAPTURA_FALLO_DIR`.
 * Devuelve las rutas escritas (vacío si no hay carpeta o no se pudo).
 */
export async function capturarFallo(browser, nombre = nombreGuion()) {
  const dir = process.env.E2E_CAPTURA_FALLO_DIR;
  if (!dir || !browser) return [];
  const rutas = [];
  try {
    mkdirSync(dir, { recursive: true });
    let n = 0;
    for (const contexto of browser.contexts()) {
      for (const pagina of contexto.pages()) {
        n++;
        const archivo = n === 1 ? `${nombre}.png` : `${nombre}-${n}.png`;
        const ruta = path.join(dir, archivo);
        try {
          await pagina.screenshot({ path: ruta, timeout: 5000 });
          rutas.push(ruta);
        } catch {
          // la página pudo cerrarse o estar colgada: se intenta con las demás
        }
      }
    }
  } catch {
    // sin captura no se tapa el error original
  }
  return rutas;
}

/** Lanza Chromium (o Chrome del sistema si falta la revisión de Playwright). */
export async function lanzarNavegador() {
  instalarRedDeSeguridad();
  const opciones = opcionesNavegador();
  let browser;
  try {
    browser = await chromium.launch(opciones);
  } catch (error) {
    try {
      browser = await chromium.launch({ channel: "chrome", ...opciones });
    } catch {
      throw error;
    }
  }
  navegadoresAbiertos.add(browser);
  browser.on("disconnected", () => navegadoresAbiertos.delete(browser));
  return browser;
}

/** Cierra el navegador y, si el guion falló, deja la captura en la carpeta temporal. */
export async function cerrarNavegador(browser, { fallo = false, nombre = nombreGuion() } = {}) {
  if (!browser) return;
  try {
    if (fallo) await capturarFallo(browser, nombre);
  } finally {
    navegadoresAbiertos.delete(browser);
    await browser.close().catch(() => {});
  }
}

let redInstalada = false;
function instalarRedDeSeguridad() {
  if (redInstalada) return;
  redInstalada = true;
  const manejar = async (error) => {
    for (const browser of [...navegadoresAbiertos]) {
      await capturarFallo(browser, nombreGuion());
      navegadoresAbiertos.delete(browser);
      await browser.close().catch(() => {});
    }
    console.error(error);
    process.exit(1);
  };
  process.on("uncaughtException", manejar);
  process.on("unhandledRejection", manejar);
}
