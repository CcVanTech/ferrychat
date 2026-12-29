/**
 * Hook de arranque de Next. El trabajo real vive en instrumentation-node.ts
 * (import dinámico condicionado al runtime para que el bundler edge no
 * intente resolver dependencias de Node como `postgres`).
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    // Antes que nada: ni Next ni una librería imprimen errores con sus datos.
    const { protegerConsola } = await import("./lib/log-seguro");
    protegerConsola();
    const {
      checkEnv,
      checkExposicion,
      checkMediaDir,
      checkSecretos,
      cleanupOrphanRuns,
      encryptLegacySecrets,
      resumeDispatch,
      resumeWebhooks,
    } = await import("./instrumentation-node");
    checkEnv();
    await checkExposicion();
    await checkMediaDir();
    await checkSecretos();
    await cleanupOrphanRuns();
    await encryptLegacySecrets();
    await resumeDispatch();
    resumeWebhooks();
  }
}

/** Error no capturado en una petición: dice dónde pasó (Next lo imprime sin la ruta). */
export async function onRequestError(err: unknown, request: { path: string; method: string }): Promise<void> {
  const { log, nivelDeError } = await import("./lib/log-seguro");
  log[nivelDeError(err)]("next", "error no capturado en una petición", { metodo: request.method, ruta: request.path }, err);
}
