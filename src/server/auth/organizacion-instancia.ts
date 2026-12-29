import { getDb, schema } from "@/lib/db";
import type { Membresia } from "@/lib/permisos/identidad";

/**
 * 098 — El único sitio que responde «¿de qué organización es esto?». Una
 * instalación es un negocio; si algún día deja de serlo, se sustituye esta
 * implementación (ADR 0005). La respuesta sale siempre del servidor, nunca de
 * un parámetro del cliente, y el resto la recibe explícitamente.
 */
export interface LimiteDeOrganizacion {
  /** Para lo que no actúa como persona: bot, OAuth y llaves. */
  deLaInstancia(): Promise<string | null>;
  /** Para una persona autenticada, a partir de sus membresías. */
  deLaPersona(membresias: readonly Membresia[]): string | null;
}

export const organizacionUnica: LimiteDeOrganizacion = {
  // Con un solo negocio no hay qué elegir. Con datos anómalos de varios, ambas
  // toman la primera fila, como antes: no se decide aquí una política (D-5).
  async deLaInstancia() {
    const [fila] = await getDb().select({ id: schema.organization.id }).from(schema.organization).limit(1);
    return fila?.id ?? null;
  },
  deLaPersona(membresias) {
    return membresias[0]?.organizacionId ?? null;
  },
};
