import { getAuth } from "@/lib/auth";
import { conTurnoDeContrasena } from "@/lib/auth/turno-de-contrasena";

export const dynamic = "force-dynamic";

/** Los POST que no escriben una contraseña ya existente. */
const SIN_TURNO = /\/(sign-in\/email|sign-up\/email|sign-out)$/;

async function responder(req: Request) {
  const ruta = new URL(req.url).pathname;
  if (/^\/api\/auth\/organization(?:\/|$)/i.test(ruta)) return new Response(null, { status: 404 });
  if (req.method !== "POST" || SIN_TURNO.test(ruta)) return getAuth().handler(req);
  // El cuerpo se recibe antes: un envío lento no retiene el turno.
  await req.clone().arrayBuffer();
  return conTurnoDeContrasena(() => getAuth().handler(req));
}

export const GET = responder;
export const POST = responder;
