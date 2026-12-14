import { avisoRepetir, folioPedido, lineasParaRepetir } from "@/lib/pedidos-ui";
import { leerError, type ArticuloPedidoDto } from "@/components/inbox/panel-pedidos-partes";

export const TEXTO_PRUEBA = "Las conversaciones de prueba no crean pedidos.";

export type ResultadoRepetir = { ok: true; id: string; aviso: string } | { ok: false; aviso: string };

/**
 * «Repetir pedido»: crea un borrador nuevo con los artículos del pedido `id`
 * que sigan activos y con existencias. Lo comparten la Bandeja, Pedidos y
 * Contactos; `conversationId` solo viaja desde la Bandeja (las otras
 * pantallas nunca ligan el pedido a un chat).
 */
export async function repetirPedido(opc: {
  id: string;
  contactId: string;
  conversationId?: string;
  cargarCatalogo: () => Promise<ArticuloPedidoDto[] | null>;
}): Promise<ResultadoRepetir> {
  const [rd, catalogo] = await Promise.all([
    fetch(`/api/orders/${encodeURIComponent(opc.id)}`).catch(() => null),
    opc.cargarCatalogo(),
  ]);
  if (!rd?.ok || !catalogo) return { ok: false, aviso: "No se pudo repetir el pedido. Vuelve a intentar." };
  const { lines } = await rd.json() as { lines: { inventoryItemId: string; name: string; quantity: number }[] };
  const r = lineasParaRepetir(lines, catalogo.map((a) => ({ id: a.id, name: a.name, stock: a.stock, active: a.active })));
  if (r.lines.length === 0) return { ok: false, aviso: avisoRepetir(r) || "No hay artículos disponibles para repetir." };
  const rc = await fetch("/api/orders", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ contactId: opc.contactId, ...(opc.conversationId ? { conversationId: opc.conversationId } : {}), lines: r.lines }),
  }).catch(() => null);
  if (!rc?.ok) {
    const { code } = await leerError(rc);
    return { ok: false, aviso: code === "sandbox_violation" ? TEXTO_PRUEBA : "No se pudo crear el borrador. Vuelve a intentar." };
  }
  const { order } = await rc.json() as { order: { id: string } };
  const extra = avisoRepetir(r);
  return { ok: true, id: order.id, aviso: `Borrador ${folioPedido(order.id)} creado${extra ? `. ${extra}` : "."}` };
}
