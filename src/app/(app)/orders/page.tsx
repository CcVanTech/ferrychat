import { notFound } from "next/navigation";
import { OrdersClient } from "@/components/orders/orders-client";
import { sesionParaPagina } from "@/server/permisos/paginas";
import { permite } from "@/server/permisos/politica";
import { EnviosTab } from "@/components/orders/envios-tab";
import { pedidosEnabled } from "@/server/orders/flag";

export const dynamic = "force-dynamic";

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ conSaldo?: string | string[] }> }) {
  if (!pedidosEnabled()) notFound();
  const sesion = await sesionParaPagina("/orders");
  if (!permite(sesion, "pedidos.ver")) {
    return (
      <section className="flex h-full min-h-0 flex-col">
        <h1 className="border-b px-4 py-3 text-xl font-semibold">Envíos</h1>
        <EnviosTab version={0} soloLogistica />
      </section>
    );
  }
  const conSaldoInicial = (await searchParams).conSaldo === "true";
  return <OrdersClient key={conSaldoInicial ? "con-saldo" : "todos"}
    conSaldoInicial={conSaldoInicial}
    puedeCrearPedido={permite(sesion, "pedidos.operar")} puedeVerEnvios={permite(sesion, "envios.operar")} />;
}
