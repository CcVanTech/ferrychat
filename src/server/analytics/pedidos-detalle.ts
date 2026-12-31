import type { DeudoresDto, PedidosMonedaDto } from "@/lib/analytics";
import { pagosSchema, type AjustesDePagos } from "@/lib/negocio-ajustes";

const METODOS_PREDETERMINADOS = pagosSchema.parse({}).methods;
const MAX_FORMAS = 4;
export const MAX_PRODUCTOS = 5;
/** Cuántos candidatos del ranking viajan a la pantalla (opción «10»). */
export const MAX_RANKING = 10;
export const MAX_DEUDORES = 5;

type Parte = PedidosMonedaDto["productos"][number];
type FilaImporte = { key: string; totalMinor: number };
export type FilaDeudor = {
  contactId: string | null;
  name: string | null;
  saldoMinor: number;
  ultimoPedidoAt: string;
  totalMinor: number;
  totalClientes: number;
  pedidosConSaldo: number;
};

export function ticketPromedio(vendidoMinor: number, pedidosNetos: number): number | null {
  if (vendidoMinor < 0 || pedidosNetos <= 0) return null;
  return Math.round(vendidoMinor / pedidosNetos);
}

function ordenar(a: FilaImporte, b: FilaImporte) {
  return b.totalMinor - a.totalMinor || a.key.localeCompare(b.key);
}

export function armarFormasDePago(
  filas: readonly FilaImporte[],
  metodos: AjustesDePagos["methods"]
): Parte[] {
  const importes = new Map<string, number>();
  for (const { key, totalMinor } of filas) {
    importes.set(key, (importes.get(key) ?? 0) + totalMinor);
  }
  const ordenadas = [...importes].map(([key, totalMinor]) => ({ key, totalMinor })).sort(ordenar);
  const etiquetas = new Map([...METODOS_PREDETERMINADOS, ...metodos].map((m) => [m.key, m.label]));
  const primeras: Parte[] = ordenadas.slice(0, MAX_FORMAS).map((f) => ({
    ...f,
    label: etiquetas.get(f.key) ?? (f.key.replace(/_+/g, " ").trim().replace(/^./, (c) => c.toUpperCase()) || "Sin identificar"),
  }));
  const otras = ordenadas.slice(MAX_FORMAS);
  if (otras.length > 0) primeras.push({
    key: null, label: "Otras", totalMinor: otras.reduce((s, f) => s + f.totalMinor, 0),
  });
  return primeras;
}

export function armarProductos(
  filas: readonly (FilaImporte & { label: string })[],
  vendidoMinor: number
): Parte[] {
  const primeros: Parte[] = filas.filter((f) => f.totalMinor > 0).sort(ordenar).slice(0, MAX_PRODUCTOS)
    .map(({ key, label, totalMinor }) => ({ key, label, totalMinor }));
  const otros = vendidoMinor - primeros.reduce((s, f) => s + f.totalMinor, 0);
  if (otros !== 0) primeros.push({ key: null, label: "Otros", totalMinor: otros });
  return primeros;
}

/** Las filas ya están ordenadas y traen metadatos calculados ANTES del límite. */
export function armarDeudores(filas: readonly FilaDeudor[]): DeudoresDto {
  const clientes = filas.flatMap(({ contactId, name, saldoMinor, ultimoPedidoAt }) =>
    contactId === null ? [] : [{ contactId, name: name ?? "Sin nombre", saldoMinor, ultimoPedidoAt }]
  ).slice(0, MAX_DEUDORES);
  return {
    totalClientes: filas[0]?.totalClientes ?? 0,
    otrosMinor: (filas[0]?.totalMinor ?? 0) - clientes.reduce((s, f) => s + f.saldoMinor, 0),
    clientes,
  };
}
