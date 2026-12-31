/**
 * Proceso aparte para `mcp-confirmacion-almacen-postgres`: conecta con su propio
 * pool, avisa que está listo y, a la señal, intenta gastar la aprobación.
 */
import { getSql } from "@/lib/db";
import { resolverConfirmacion, type Entrada } from "@/server/mcp/confirmacion";

const entrada = JSON.parse(process.argv[2]!) as Entrada;
entrada.llamada.handler = async () => new Response();

await getSql()`select 1`;
process.once("message", async (veces) => {
  const veredictos = await Promise.all(Array.from({ length: veces as number }, () => resolverConfirmacion(entrada)));
  process.send!(veredictos.map((v) => ({ estado: v.estado, ...("id" in v ? { id: v.id } : {}) })), async () => {
    await getSql().end();
    process.disconnect();
  });
});
process.send!("listo");
