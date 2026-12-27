import type { SessionContext } from "@/lib/auth/session";
import type { TIPOS_DE_DATOS } from "@/lib/permisos/auditoria";
import { getDb } from "@/lib/db";
import { anotar, constancia } from "./constancia";

/** Registros de un CSV sin contar la cabecera; un salto dentro de comillas no cuenta. */
export function registrosCsv(csv: string): number {
  const fuera = csv.replace(/"(?:[^"]|"")*"/g, "").trim();
  return fuera ? fuera.split("\n").length - 1 : 0;
}

/** 124 — Si no se puede anotar la exportación, el archivo no sale. */
export async function anotarExportacion(session: SessionContext, tipoDatos: (typeof TIPOS_DE_DATOS)[number], csv: string) {
  await getDb().transaction((tx) =>
    anotar(tx, constancia(session, "datos.exportados", { despues: { tipoDatos, cantidad: registrosCsv(csv) } }))
  );
}
