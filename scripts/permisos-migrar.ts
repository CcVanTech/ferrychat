/**
 * 098 — Migración de perfiles a usuarios existentes (2.1.4).
 *
 * Por defecto es DIAGNÓSTICO: solo lee y dice qué haría, sin escribir nada.
 * Para aplicar hay que pasar `--aplicar` de forma explícita; la escritura va
 * en una transacción con bloqueo y auditoría atómica.
 *
 *   pnpm run-ts scripts/permisos-migrar.ts [--aplicar] [--json]
 *
 * No elige organización con varias, no asigna sin propietario ni toca roles
 * ilegibles (D-4/D-5); imprime solo IDs opacos y motivos, nunca datos de
 * personas.
 */
import { getSql } from "@/lib/db";
import type { AccionMigracion } from "@/lib/permisos/migracion";
import { ejecutarMigracion, type ResultadoMigracion } from "@/server/permisos/migracion";

const args = new Set(process.argv.slice(2));
if (args.has("-h") || args.has("--help")) {
  console.log(`Uso: pnpm run-ts scripts/permisos-migrar.ts [--aplicar] [--json]

Sin --aplicar solo diagnostica (modo por defecto, no escribe).
Con --aplicar asigna perfiles a usuarios existentes en una transacción.
D-4/D-5: roles ilegibles, varias organizaciones o sin propietario no se asignan.`);
  process.exit(0);
}

const aplicar = args.has("--aplicar");
const json = args.has("--json");
const desconocidas = [...args].filter((a) => a !== "--aplicar" && a !== "--json");
if (desconocidas.length > 0) {
  console.error(`Opción desconocida: ${desconocidas[0]}. Usa --help.`);
  process.exit(2);
}

function lineaEntrada(e: AccionMigracion): string {
  switch (e.accion) {
    case "conservar_propietario":
      return `  ${e.membresiaId}: propietario (conservado)`;
    case "sin_cambios":
      return `  ${e.membresiaId}: sin cambios (${e.estado})`;
    case "asignar_sistema":
      return `  ${e.membresiaId}: asignar perfil ${e.clave}`;
    case "asignar_migracion":
      return `  ${e.membresiaId}: asignar Equipo (transitorio)`;
    case "bloquear":
      return `  ${e.membresiaId}: bloqueda (${e.motivo})`;
  }
}

function imprimir(r: ResultadoMigracion): void {
  console.log(`Permisos 098 — ${r.aplicado ? "aplicado" : r.modo === "diagnostico" ? "diagnóstico (sin escribir)" : "no aplicado"}`);
  console.log(`Organización: ${r.organizacionId ?? "(ninguna: revisión manual)"}`);
  if (r.precondiciones.length > 0) console.log(`Precondiciones: ${r.precondiciones.join(", ")}`);
  if (r.conflictos.length > 0) console.log(`Conflictos: ${r.conflictos.join(", ")}`);
  if (r.avisos.length > 0) console.log(`Avisos: ${r.avisos.join(", ")}`);
  if (r.entradas.length > 0) {
    console.log("Membresías:");
    for (const e of r.entradas) console.log(lineaEntrada(e));
  }
  console.log(
    `Resumen: ${r.resumen.asignacionesCreadas} asignaciones, ${r.resumen.bloqueosRegistrados} bloqueos, ` +
      `${r.resumen.perfilesCreados} perfil(es), ${r.resumen.revisionCreada ? "aviso de revisión creado" : "sin aviso nuevo"}, ` +
      `${r.resumen.sinCambios} sin cambios`
  );
  if (!r.aplicado) {
    console.log(
      r.modo === "diagnostico"
        ? "No se escribió nada. Para aplicar: añade --aplicar."
        : "No se aplicó ningún cambio; corrige las precondiciones o conflictos y vuelve a intentar."
    );
  }
}

try {
  const resultado = await ejecutarMigracion({ aplicar });
  if (json) console.log(JSON.stringify(resultado, null, 2));
  else imprimir(resultado);
  await getSql().end({ timeout: 1 }).catch(() => {});
  process.exit(resultado.precondiciones.length > 0 || resultado.conflictos.length > 0 || (aplicar && !resultado.aplicado) ? 1 : 0);
} catch (err) {
  console.error("No se pudo ejecutar la migración de permisos.");
  const msg = err instanceof Error ? err.message : "";
  // Sin trazas ni datos de la base; solo un motivo corto si es seguro.
  if (/DATABASE_URL|APP_BASE_URL|BETTER_AUTH_SECRET|ENCRYPTION_KEY|META_WEBHOOK_VERIFY_TOKEN/.test(msg)) {
    console.error("Falta o es inválida una variable de entorno obligatoria.");
  }
  process.exit(1);
}
