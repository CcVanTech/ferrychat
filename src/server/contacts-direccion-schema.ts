import { z } from "zod";

const corto = z.string().trim().max(120).optional();

export const camposDireccionSchema = z.strictObject({
  label: z.string().trim().min(1).max(60),
  street: z.string().trim().min(1).max(200),
  crossStreet: corto,
  houseNumber: corto,
  sector: corto,
  city: z.string().trim().min(1).max(120),
  province: corto,
  reference: z.string().trim().max(300).optional(),
  isPrimary: z.boolean().optional(),
});
