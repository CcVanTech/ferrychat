/** Tipos de la simulación de Campañas (spec 100). Sin base de datos ni red. */
import { z } from "zod";

export const audienciaSchema = z.object({
  id: z.string().min(1),
  nombre: z.string().trim().min(1).max(60),
  descripcion: z.string().max(160),
  contactoIds: z.array(z.string()),
});

export const campanaSchema = z.object({
  id: z.string().min(1),
  nombre: z.string().max(80),
  mensaje: z.string().max(1024),
  audienciaIds: z.array(z.string()),
  /** Selección manual por encima de las audiencias. */
  agregadosIds: z.array(z.string()),
  /** Contactos de una audiencia que se desmarcaron a mano. */
  quitadosIds: z.array(z.string()),
  plantillaId: z.string(),
  fueraDeVentana: z.enum(["plantilla", "omitir"]),
  /** Máximo de campañas promocionales por contacto en 30 días (política, no límite de Meta). */
  topeMensual: z.number().int().min(1).max(10),
});

export const motivoSchema = z.enum(["sin_consentimiento", "baja", "frecuencia", "fuera_de_ventana", "dato_faltante"]);

export const resultadoSchema = z.object({
  contactoId: z.string(),
  nombre: z.string(),
  estado: z.enum(["texto_libre", "plantilla", "excluido"]),
  motivo: motivoSchema.nullable(),
  /** El texto exacto que se habría enviado; null si se excluyó. */
  texto: z.string().nullable(),
});

export const simulacionSchema = z.object({
  id: z.string(),
  campanaId: z.string(),
  nombreCampana: z.string(),
  fecha: z.string(),
  resultados: z.array(resultadoSchema),
});

export type Audiencia = z.infer<typeof audienciaSchema>;
export type Campana = z.infer<typeof campanaSchema>;
export type Motivo = z.infer<typeof motivoSchema>;
export type Resultado = z.infer<typeof resultadoSchema>;
export type Simulacion = z.infer<typeof simulacionSchema>;

export type Contacto = {
  id: string;
  nombre: string;
  /** Ficticio: código de operadora 00, no asignable. */
  telefono: string;
  ciudad: string | null;
  consentimiento: { fecha: string; origen: string } | null;
  baja: boolean;
  campanasUltimos30Dias: number;
  ultimoEntranteEn: string | null;
};

export type Plantilla = { id: string; nombre: string; cuerpo: string };
