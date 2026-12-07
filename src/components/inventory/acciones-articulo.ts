/** Llamadas del cliente a `/api/inventory/[id]` que comparten el menú de fila, el lote y el diálogo. */

export type ResultadoEliminar = "eliminado" | "historial" | "error";

export async function eliminarArticulo(id: string): Promise<ResultadoEliminar> {
  const response = await fetch(`/api/inventory/${id}`, { method: "DELETE" }).catch(() => null);
  if (response?.ok) return "eliminado";
  if (response?.status === 409) return "historial";
  return "error";
}

export async function fijarActivo(id: string, active: boolean): Promise<boolean> {
  const response = await fetch(`/api/inventory/${id}`, {
    method: "PATCH", headers: { "content-type": "application/json" },
    body: JSON.stringify({ active }),
  }).catch(() => null);
  return Boolean(response?.ok);
}
