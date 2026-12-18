import type { ClienteLab, SegmentoDto } from "@/server/laboratorio";

export type { ClienteLab, SegmentoDto };
export type PlantillaLab = { id: string; name: string; body: string };
export type EnvioPrevio = { id: string; title: string; createdAt: string; segmentName: string | null; total: number };
export type DatosLab = { segmentos: SegmentoDto[]; clientes: ClienteLab[]; plantillas: PlantillaLab[]; historial: EnvioPrevio[] };

export const COLOR_HEX: Record<string, string> = {
  emerald: "#10b981", sky: "#0ea5e9", indigo: "#6366f1", purple: "#a855f7",
  amber: "#f59e0b", rose: "#f43f5e", teal: "#14b8a6", slate: "#64748b",
};

export async function llamar(url: string, method: string, body?: unknown): Promise<string | null> {
  const r = await fetch(url, {
    method, headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch(() => null);
  if (r?.ok) return null;
  const d = (await r?.json().catch(() => null)) as { error?: { message?: string } } | null;
  return d?.error?.message ?? "No se pudo guardar. Vuelve a intentar.";
}
