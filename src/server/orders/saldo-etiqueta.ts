import { eq } from "drizzle-orm";
import { resumenDeCobro } from "@/lib/cobro";
import { schema, type getDb } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { esEnvioElegible } from "@/lib/envios";
import { totalAbonado } from "@/server/orders/pagos";

type Transaccion = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];
type IdentidadDeFoto = { organizationId: string; orderId: string };

/** Solo para comparar estados en servidor; nunca es el DTO de etiqueta ni autoriza imprimir. */
type FotoInternaDeSaldo = Readonly<IdentidadDeFoto & { moneda: string; saldoMinor: number }>;
const { customerOrder: pedido } = schema;

/** Invocar con READ COMMITTED: el segundo SELECT debe ver abonos que finalizaron mientras esperaba el bloqueo. */
export async function fotoInternaDeSaldoParaEtiqueta(
  tx: Transaccion,
  { organizationId, orderId }: IdentidadDeFoto,
): Promise<FotoInternaDeSaldo | null> {
  const [actual] = await tx.select({
    status: pedido.status, deliveryType: pedido.deliveryType, totalMinor: pedido.totalMinor, moneda: pedido.currency,
  }).from(pedido).where(scoped(
    pedido.organizationId, organizationId, eq(pedido.id, orderId),
  )).limit(1).for("no key update"); // mismo bloqueo que registrar/anular abono
  if (!actual || !esEnvioElegible(actual)) return null;
  const abonado = await totalAbonado(tx, organizationId, orderId);
  const { saldoMinor } = resumenDeCobro(actual.totalMinor, [{ amountMinor: abonado }]);
  return { organizationId, orderId, moneda: actual.moneda, saldoMinor };
}

export async function revalidarSaldoParaEtiqueta(
  tx: Transaccion,
  destino: IdentidadDeFoto,
  previa: FotoInternaDeSaldo,
): Promise<"vigente" | "vista_previa_desactualizada" | "sin_saldo" | "no_disponible"> {
  if (previa.organizationId !== destino.organizationId || previa.orderId !== destino.orderId) return "no_disponible";
  const vigente = await fotoInternaDeSaldoParaEtiqueta(tx, destino);
  if (!vigente) return "no_disponible";
  if (vigente.saldoMinor !== previa.saldoMinor || vigente.moneda !== previa.moneda) return "vista_previa_desactualizada";
  return vigente.saldoMinor > 0 ? "vigente" : "sin_saldo";
}
