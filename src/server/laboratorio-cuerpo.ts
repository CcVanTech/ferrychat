import { z } from "zod";
import { COLORES_SEGMENTO } from "@/lib/laboratorio";

export const cuerpoSegmento = z.strictObject({
  name: z.string().trim().min(1).max(40),
  description: z.string().trim().max(200).nullable().optional(),
  color: z.enum(COLORES_SEGMENTO),
});
