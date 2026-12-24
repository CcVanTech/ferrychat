import { getAuth } from "@/lib/auth";

export const dynamic = "force-dynamic";

async function responder(req: Request) {
  const ruta = new URL(req.url).pathname;
  if (/^\/api\/auth\/organization(?:\/|$)/i.test(ruta)) return new Response(null, { status: 404 });
  return getAuth().handler(req);
}

export const GET = responder;
export const POST = responder;
