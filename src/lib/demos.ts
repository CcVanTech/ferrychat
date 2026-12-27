import { z } from "zod";

/**
 * Demos que la bandeja vacía ofrece cargar. Módulo puro (sin servidor): lo
 * comparten el botón de la bandeja y la ruta `POST /api/seed/demo`. Una prueba
 * exige que las claves coincidan con las de `DEMOS` en `src/server/seed/demo.ts`.
 */
/** La demo es para desarrollo y evaluación: en producción no existe (ni ruta ni botón). */
export const demoDisponible = (): boolean => process.env.NODE_ENV !== "production";

export const DEMO_CLAVES = ["ferreteria", "ferreteria-ec", "agencia"] as const;
export type DemoOpcionClave = (typeof DEMO_CLAVES)[number];

export const DEMO_POR_DEFECTO: DemoOpcionClave = "ferreteria";

export const DEMO_OPCIONES: ReadonlyArray<{
  clave: DemoOpcionClave;
  etiqueta: string;
  descripcion: string;
}> = [
  { clave: "ferreteria", etiqueta: "Ferretería (México, MXN)", descripcion: "Ferretería de Toluca con precios en pesos" },
  { clave: "ferreteria-ec", etiqueta: "Ferretería (Guayaquil, USD)", descripcion: "Ferretería de Guayaquil con precios en dólares" },
  { clave: "agencia", etiqueta: "Agencia de viajes (Ecuador, USD)", descripcion: "Agencia de viajes con paquetes, seguros y traslados" },
];

/** Body de `POST /api/seed/demo`: opcional; sin `cliente` se carga la ferretería. */
export const seedDemoBodySchema = z
  .object({ cliente: z.enum(DEMO_CLAVES).default(DEMO_POR_DEFECTO) })
  .strict();
export type SeedDemoBody = z.infer<typeof seedDemoBodySchema>;

/** Lee el body crudo de la petición; vacío o ausente equivale a `{}`. */
export function leerBodySeedDemo(texto: string):
  | { ok: true; data: SeedDemoBody }
  | { ok: false; error: z.ZodError | "json_invalido" } {
  let valor: unknown = {};
  if (texto.trim() !== "") {
    try {
      valor = JSON.parse(texto);
    } catch {
      return { ok: false, error: "json_invalido" };
    }
  }
  const parsed = seedDemoBodySchema.safeParse(valor ?? {});
  return parsed.success ? { ok: true, data: parsed.data } : { ok: false, error: parsed.error };
}
