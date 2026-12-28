import { getAuth } from "@/lib/auth";
import { conTurnoDeContrasena, TurnoOcupado } from "@/lib/auth/turno-de-contrasena";

export const dynamic = "force-dynamic";

async function responder(req: Request) {
  const ruta = new URL(req.url).pathname;
  if (/^\/api\/auth\/organization(?:\/|$)/i.test(ruta)) return new Response(null, { status: 404 });
  // Con holgura (barras finales, mayúsculas): de más no estorba, de menos se salta el turno.
  if (req.method !== "POST" || !/\/change-password\/*$/i.test(ruta)) return getAuth().handler(req);
  // El cuerpo se recibe antes: un envío lento no retiene el turno.
  await req.clone().arrayBuffer();
  try {
    return await conTurnoDeContrasena(() => getAuth().handler(req));
  } catch (err) {
    if (!(err instanceof TurnoOcupado)) throw err;
    return Response.json(
      { code: "PASSWORD_BUSY", message: err.message },
      { status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "5" } }
    );
  }
}

export const GET = responder;
export const POST = responder;
