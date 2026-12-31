import { mockGuard } from "@/lib/dev-guard";
import { destinosSimulados } from "@/server/dev/destinos";

export const dynamic = "force-dynamic";

/**
 * 137 — Para el preflight de los arneses: ¿esta instancia mandaría Meta e IA a
 * los mocks de `?base=`? Solo con los mocks encendidos y fuera de producción
 * (404 si no), y solo contesta sí o no: ni URLs ni llaves.
 */
export async function GET(req: Request) {
  const bloqueo = mockGuard();
  if (bloqueo) return bloqueo;
  return Response.json(await destinosSimulados(new URL(req.url).searchParams.get("base") ?? ""), {
    headers: { "Cache-Control": "no-store" },
  });
}
