/**
 * Lo que la demo guarda en ESTE navegador (localStorage). No sale a ningún
 * servidor. Se valida al leer: lo que no cumple la forma se descarta entero.
 */
import { z } from "zod";
import { AUDIENCIAS_INICIALES, CAMPANA_INICIAL } from "./datos-ficticios";
import { migrarMensajes } from "./migracion";
import { audienciaSchema, campanaSchema, simulacionSchema } from "./tipos";

export const CLAVE_DEMO = "ferrychat-demo-campanas-v1";

export const estadoDemoSchema = z.object({
  audiencias: z.array(audienciaSchema),
  campanas: z.array(campanaSchema),
  historial: z.array(simulacionSchema),
});

export type EstadoDemo = z.infer<typeof estadoDemoSchema>;

export const estadoInicial = (): EstadoDemo => ({
  audiencias: AUDIENCIAS_INICIALES,
  campanas: [CAMPANA_INICIAL],
  historial: [],
});

export function leerEstado(crudo: string | null): { estado: EstadoDemo; descartado: boolean; migrado: boolean } {
  if (crudo === null) return { estado: estadoInicial(), descartado: false, migrado: false };
  try {
    // La migración va antes de validar: solo toca los textos, no la forma.
    const { datos, migrado } = migrarMensajes(JSON.parse(crudo));
    return { estado: estadoDemoSchema.parse(datos), descartado: false, migrado };
  } catch {
    return { estado: estadoInicial(), descartado: true, migrado: false };
  }
}
