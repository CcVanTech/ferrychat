import { z } from "zod";
import { ZONA_POR_DEFECTO, formatearFecha } from "@/lib/fechas";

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

/** «29 feb» o «29 feb, 2028»: fecha civil, sin convertir a Date ni a otra zona. */
export function fechaReposicionCorta(
  fecha: string,
  opts: { zona?: string; hoy?: Date | string } = {}
): string {
  return formatearFecha(fecha, { zona: opts.zona ?? ZONA_POR_DEFECTO, hoy: opts.hoy });
}
