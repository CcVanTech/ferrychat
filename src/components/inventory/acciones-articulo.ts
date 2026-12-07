/** Llamadas del cliente a `/api/inventory/[id]` que comparten el menú de fila, el lote y el diálogo. */

export type ResultadoEliminar = "eliminado" | "historial" | "prohibido" | "error";

export async function eliminarArticulo(id: string): Promise<ResultadoEliminar> {
  const response = await fetch(`/api/inventory/${id}`, { method: "DELETE" }).catch(() => null);
  if (response?.ok) return "eliminado";
  if (response?.status === 409) return "historial";
  if (response?.status === 403) return "prohibido";
  return "error";
}

export async function fijarActivo(id: string, active: boolean): Promise<boolean> {
  return (await fijarActivoDetallado(id, active)).ok;
}

/** Como `fijarActivo`, pero distingue el 403 (rol sin permiso) del resto de fallos. */
export async function fijarActivoDetallado(id: string, active: boolean): Promise<{ ok: boolean; prohibido: boolean }> {
  const response = await fetch(`/api/inventory/${id}`, {
    method: "PATCH", headers: { "content-type": "application/json" },
    body: JSON.stringify({ active }),
  }).catch(() => null);
  return { ok: Boolean(response?.ok), prohibido: response?.status === 403 };
}
