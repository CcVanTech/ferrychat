import { z } from "zod";
import { PERFILES_SISTEMA } from "@/lib/permisos/perfiles";

/** 098 — Esquemas Zod de las entradas externas de Ajustes → Equipo → Permisos. */

export const concesionSchema = z.object({
  permiso: z.string().trim().min(1).max(80),
  alcance: z.string().trim().min(1).max(40),
});

export const perfilEntradaSchema = z.object({
  nombre: z.string().trim().min(1).max(80),
  concesiones: z.array(concesionSchema).max(200),
});

export const destinoPerfilSchema = z.union([
  z.object({ tipo: z.literal("sistema"), clave: z.enum(PERFILES_SISTEMA) }),
  z.object({ tipo: z.literal("personalizado"), id: z.string().trim().min(1).max(80) }),
  z.object({ tipo: z.literal("sin_asignar") }),
]);

export const asignacionEntradaSchema = z.object({ destino: destinoPerfilSchema });

export const excepcionEntradaSchema = z.object({
  permiso: z.string().trim().min(1).max(80),
  efecto: z.enum(["permitir", "denegar", "heredar"]),
});

export const auditoriaQuerySchema = z.object({
  limite: z.coerce.number().int().min(1).max(100).optional(),
  pagina: z.coerce.number().int().min(1).optional(),
});
