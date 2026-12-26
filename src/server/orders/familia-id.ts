import { z } from "zod";

export const idFamiliaSchema = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/, "ID de familia inválido");
