import { log } from "@/lib/log-seguro";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { mediaDirStatus } from "@/server/media-dir";
import { leerConfigDespacho } from "@/server/brains/config";
import { iniciarWorker, tanda } from "@/server/dispatch/worker";
import { iniciarRedDeSeguridad } from "@/server/dispatch/red-de-seguridad";
import { cortarDespachosSinModulo } from "@/server/agent/corte";
import { cifrarSecretosEnClaro } from "@/server/zernio/secreto-guardado";
import { barrido, iniciarBarrido } from "@/server/webhooks/worker";
import { hayOrganizacion } from "@/server/auth/registration";
import { secretosLegibles } from "@/server/secretos";

/** Dice al arrancar qué variable falta o está mal; no tumba el proceso. */
export function checkEnv(): void {
  try {
    getEnv();
  } catch (err) {
    log.error("boot", "configuración inválida", undefined, err);
  }
}

/**
 * Avisos de una instalación expuesta: quién puede quedar como propietario y si
 * los avisos de Meta llegan sin verificar. Nunca tumba el arranque.
 */
export async function checkExposicion(): Promise<void> {
  if (process.env.NODE_ENV !== "production") return;
  if (!process.env.META_APP_SECRET) {
    log.aviso(
      "boot", "META_APP_SECRET no está definida: la firma de los avisos de WhatsApp NO se verifica. Defínela antes de conectar la línea real (salvo que la app de Meta sea de un proveedor)."
    );
  }
  if (process.env.CODIGO_INSTALACION?.trim()) return;
  try {
    if (!(await hayOrganizacion())) {
      log.aviso(
        "boot", "Instancia sin propietario y sin CODIGO_INSTALACION: el primero que se registre queda como dueño. Regístrate ya o define la variable."
      );
    }
  } catch (err) {
    log.error("boot", "no se pudo comprobar si la instancia tiene propietario", undefined, err);
  }
}

/** Dice al arrancar si la ENCRYPTION_KEY no abre lo guardado. Solo avisa. */
export async function checkSecretos(): Promise<void> {
  if ((await secretosLegibles()) !== false) return;
  log.error(
    "boot", "ENCRYPTION_KEY no corresponde a los secretos guardados: no se podrá enviar ni usar integraciones. Restaura la clave original (recomendado) o vuelve a guardar cada token en Ajustes. No se ha borrado nada."
  );
}

/**
 * 008 — Aviso al arranque si MEDIA_DIR no es escribible. Sin esto, el primer
 * síntoma era un 500 al subir el logo o el icono, o adjuntos entrantes "no
 * disponibles" (se reintentan al abrirlos, pero solo mientras Meta los
 * conserve), con el EACCES enterrado en el log de un request. Se prueba
 * escribiendo de verdad (lo mismo que hará saveMediaFile) y nunca tumba el
 * arranque: el resto del CRM funciona sin adjuntos.
 *
 * El sondeo vive en `server/media-dir.ts` y es el mismo que `/api/health`
 * expone como `mediaWritable` (#82): este resultado queda cacheado y el
 * healthcheck lo reutiliza en vez de volver a escribir.
 */
export async function checkMediaDir(): Promise<void> {
  const media = await mediaDirStatus();
  // Sin entorno válido no hay nada que sondear: lo reporta, con detalle, el
  // primer getEnv() de la app.
  if (!media || media.writable) return;
  if (media.store === "bucket") {
    // 037 — Sin decir el endpoint completo ni las llaves: solo el host.
    log.error(
      "boot", "MEDIA_STORE=bucket pero el bucket ({directorio}) no acepta escrituras ({codigo}): los adjuntos, el logo y el icono se guardan en disco mientras tanto. Revisa MEDIA_BUCKET_ENDPOINT, MEDIA_BUCKET_NAME, MEDIA_BUCKET_KEY_ID y MEDIA_BUCKET_SECRET, y que el bucket exista.", { directorio: media.dir, codigo: media.code }
    );
    return;
  }
  log.error(
    "boot", "MEDIA_DIR={directorio} no es escribible ({codigo}): los adjuntos entrantes, el logo y el icono NO se van a poder guardar. En Docker: monta un volumen persistente en /data (la imagen ya usa /data/media) y arranca el contenedor como root —el default—, que el entrypoint le da el volumen al usuario de la app. Fuera de Docker: apunta MEDIA_DIR a un directorio escribible.", { directorio: media.dir, codigo: media.code }
  );
}

/**
 * Limpieza al arranque (FR-034): corridas del Laboratorio que quedaron
 * "running" tras un reinicio → fallidas. Solo corre en el runtime Node.
 */
export async function cleanupOrphanRuns(): Promise<void> {
  try {
    const db = getDb();
    const updated = await db
      .update(schema.agentTestRun)
      .set({
        status: "failed",
        error: "Interrumpida por un reinicio del servidor",
        finishedAt: new Date(),
      })
      .where(eq(schema.agentTestRun.status, "running"))
      .returning({ id: schema.agentTestRun.id });
    if (updated.length > 0) {
      log.info(
        "boot", "corrida(s) del Laboratorio huérfana(s) marcada(s) como fallida(s)", { total: updated.length }
      );
    }
  } catch (err) {
    // La BD puede no estar lista aún (migraciones corren antes del server).
    log.error("boot", "limpieza de corridas huérfanas falló", undefined, err);
  }
}

/**
 * 030 — Cifra los secretos de firma de Zernio que una versión anterior guardó
 * en claro. Va aquí y no en `migrate.mjs` porque cifrar necesita la
 * `ENCRYPTION_KEY` validada y el mismo `encryptSecret` que el token, y porque
 * así corre también con `next dev` (spec 030, D3). Nunca tumba el arranque:
 * mientras una fila no esté cifrada, su secreto se sigue leyendo (D5).
 */
export async function encryptLegacySecrets(): Promise<void> {
  try {
    const cifrados = await cifrarSecretosEnClaro();
    if (cifrados > 0) {
      log.info("boot", "secreto(s) de firma de Zernio cifrado(s) en reposo", { total: cifrados });
    }
  } catch (err) {
    log.error(
      "boot", "no se pudieron cifrar los secretos de firma de Zernio guardados en claro; se reintenta en el próximo arranque", undefined, err
    );
  }
}

/**
 * 021 — Reanuda el despacho al arrancar. Sin esto, un turno que quedó
 * pendiente o a medio reintentar cuando el contenedor se reinició esperaría a
 * que llegara OTRO mensaje para que alguien encendiera el worker.
 *
 * Solo con el despacho activo: una instancia sin cerebro no barre nada. Y lo
 * mal configurado se dice aquí una vez, además de en la tarjeta «Quién
 * responde»: es el log que alguien mira cuando el agente no contesta.
 */
export async function resumeDispatch(): Promise<void> {
  // 2.2 — Al arrancar se cortan los despachos de organizaciones sin módulo
  // activado: pendientes/envuelo se descartan y lo entregado se marca revisado
  // para que no se relance al volver. No se borra ningún mensaje.
  try {
    const corte = await cortarDespachosSinModulo();
    if (corte.descartados > 0) {
      log.info(
        "boot", "módulo de agente de IA no activado: despacho(s) pendiente(s) descartado(s)", { descartados: corte.descartados, organizaciones: corte.organizaciones }
      );
    }
  } catch (err) {
    log.error("boot", "no se pudieron cortar los despachos sin módulo", undefined, err);
  }

  const config = leerConfigDespacho();
  if (config.active) {
    iniciarWorker();
    // 075: lo que el cerebro recibió y nunca contestó se relanza, y al final
    // pasa a una persona.
    iniciarRedDeSeguridad();
    void tanda();
    log.info("boot", "despacho al cerebro activo → {host}", { host: config.host });
    return;
  }
  if (config.problem === "url") {
    log.error(
      "boot", "BRAIN_DISPATCH_URL no es una URL http:// o https:// válida (sin usuario:clave): el despacho al cerebro queda INACTIVO."
    );
  } else if (config.problem === "sin_llave") {
    log.error(
      "boot", "BRAIN_DISPATCH_URL está definida pero falta BOT_API_KEY (mínimo 16 caracteres): el despacho al cerebro queda INACTIVO."
    );
  }
}

/**
 * 047 — Arranca el barrido de los eventos de webhook. Siempre: la ingesta es
 * del núcleo. La primera pasada retoma lo que el reinicio dejó a medias (un
 * evento en proceso cuya reserva venció, o uno pendiente de reintento).
 */
export function resumeWebhooks(): void {
  iniciarBarrido();
  void barrido();
}
