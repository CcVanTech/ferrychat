import { pedidosEnabled } from "@/server/orders/flag";
import { agenteAnunciable } from "./publico";

/** La frase de metadatos y manifest, sin prometer lo que está apagado. */
export async function descripcionDelProducto(producto: string): Promise<string> {
  if (await agenteAnunciable()) return `${producto} con agente de IA y Laboratorio de auto-evaluación`;
  return pedidosEnabled() ? `${producto} con pedidos e inventario` : producto;
}
