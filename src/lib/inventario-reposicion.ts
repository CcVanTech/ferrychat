import { z } from "zod";

export const MAX_CANTIDAD_REPOSICION = 2_000_000_000;

export const fechaReposicionSchema = z.iso.date({ error: "Ingresa una fecha de reposición válida." })
  .refine((fecha) => !fecha.startsWith("0000"), "Ingresa una fecha de reposición válida.");

export const reposicionSchema = z.discriminatedUnion("modo", [
  z.strictObject({ modo: z.literal("planificar"), fecha: fechaReposicionSchema }),
  z.strictObject({
    modo: z.literal("llegada"),
    fecha: fechaReposicionSchema,
    cantidad: z.number()
      .int("Ingresa una cantidad entera.")
      .min(1, "La cantidad debe ser mayor que cero.")
      .max(MAX_CANTIDAD_REPOSICION, "La cantidad excede el máximo permitido."),
    idempotencyKey: z.string().min(8).max(120),
  }),
]);

export type Reposicion = z.infer<typeof reposicionSchema>;

/** No convierte a Date: una fecha de calendario no cambia con la zona horaria. */
export function fechaReposicionCorta(fecha: string): string {
  return `${fecha.slice(8, 10)}/${fecha.slice(5, 7)}`;
}
