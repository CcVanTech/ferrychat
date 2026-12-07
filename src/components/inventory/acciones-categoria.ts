import { codigoDeError, type CategoriaDto } from "@/lib/inventario-categorias-ui";

/** 081 — Llamadas a `/api/inventory/categories/**`. Nunca lanzan: devuelven el resultado. */

export type ResultadoCategoria = { ok: true } | { ok: false; status: number | null; code: string | null };

async function enviar(url: string, init: RequestInit): Promise<ResultadoCategoria> {
  const response = await fetch(url, init).catch(() => null);
  if (response?.ok) return { ok: true };
  return { ok: false, status: response?.status ?? null, code: await codigoDeError(response) };
}

const JSON_HEADERS = { "content-type": "application/json" };

export function crearCategoria(datos: { name: string; icon: string | null }) {
  return enviar("/api/inventory/categories", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(datos) });
}

export function actualizarCategoria(id: string, cambios: { name?: string; icon?: string | null; active?: boolean }) {
  return enviar(`/api/inventory/categories/${encodeURIComponent(id)}`, {
    method: "PATCH", headers: JSON_HEADERS, body: JSON.stringify(cambios),
  });
}

export function eliminarCategoria(id: string, moveTo: string | undefined) {
  const query = moveTo ? `?moveTo=${encodeURIComponent(moveTo)}` : "";
  return enviar(`/api/inventory/categories/${encodeURIComponent(id)}${query}`, { method: "DELETE" });
}

export function ordenarCategorias(ids: readonly string[]) {
  return enviar("/api/inventory/categories/order", { method: "PUT", headers: JSON_HEADERS, body: JSON.stringify({ ids }) });
}

export type CargaCategorias = { categories: CategoriaDto[]; uncategorized: number };

/** `null` si no se pudo cargar (la pantalla sigue sin la sección). */
export async function cargarCategoriasApi(): Promise<CargaCategorias | null> {
  const response = await fetch("/api/inventory/categories").catch(() => null);
  if (!response?.ok) return null;
  try {
    const datos = (await response.json()) as Partial<CargaCategorias>;
    if (!Array.isArray(datos.categories)) return null;
    return { categories: datos.categories, uncategorized: Number(datos.uncategorized ?? 0) };
  } catch {
    return null;
  }
}
