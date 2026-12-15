import type { RespuestaRapida } from "@/lib/respuestas-rapidas";
import type { StageDto, TemplateDto } from "@/lib/types";
import { cargarJson, crearCacheCliente } from "./cache-cliente";

/** Las tres listas estables que la Bandeja pedía otra vez con cada chat. */
export type RespuestaRapidaLista = { respuestas?: RespuestaRapida[]; puedeEditar?: boolean };

export const cachePlantillas = crearCacheCliente<{ templates?: TemplateDto[] }>({
  clave: "plantillas",
  cargar: () => cargarJson("/api/templates"),
});

export const cacheRespuestasRapidas = crearCacheCliente<RespuestaRapidaLista>({
  clave: "respuestas-rapidas",
  cargar: () => cargarJson("/api/quick-replies"),
});

export const cacheEtapas = crearCacheCliente<{ stages: StageDto[] }>({
  clave: "etapas",
  cargar: () => cargarJson("/api/pipeline/stages"),
});
