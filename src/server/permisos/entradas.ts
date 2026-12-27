import { z } from "zod";
import { PERMISOS } from "@/lib/permisos/catalogo";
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

/** La edición puede decir de qué versión partió (123); sin `base`, como siempre. */
export const perfilEdicionSchema = perfilEntradaSchema.extend({
  base: z.object({
    nombre: z.string().trim().min(1).max(80),
    permisos: z.array(z.string().trim().min(1).max(80)).max(200),
  }).optional(),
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

const efectoGuardado = z.object({
  permiso: z.string().trim().min(1).max(80),
  efecto: z.string().trim().min(1).max(20),
});

const sinRepetidos = (l: { permiso: string }[]) => new Set(l.map((e) => e.permiso)).size === l.length;

export const loteExcepcionesSchema = z.object({
  cambios: z.array(excepcionEntradaSchema).min(1).max(PERMISOS.length)
    .refine(sinRepetidos, "Hay permisos repetidos"),
  base: z.object({
    version: z.number().int().min(0),
    excepciones: z.array(efectoGuardado).max(200),
  }),
});

export const auditoriaQuerySchema = z.object({
  limite: z.coerce.number().int().min(1).max(100).optional(),
  pagina: z.coerce.number().int().min(1).optional(),
});

/** Alta de cuenta de equipo: correo, contraseña temporal y perfil. Mensajes completos: se enseñan tal cual. */
export const altaPersonaSchema = z.object({
  name: z.string({ error: "Escribe el nombre" }).trim().min(1, "Escribe el nombre").max(120, "El nombre es demasiado largo"),
  email: z.string({ error: "Escribe un correo válido" }).trim().email("Escribe un correo válido"),
  password: z.string({ error: "La contraseña debe tener entre 8 y 128 caracteres" })
    .min(8, "La contraseña debe tener entre 8 y 128 caracteres")
    .max(128, "La contraseña debe tener entre 8 y 128 caracteres"),
  perfil: destinoPerfilSchema.options[0].or(destinoPerfilSchema.options[1]).optional(),
});
