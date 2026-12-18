import { withAuth } from "@/lib/api";
import { cargarLaboratorio } from "@/server/laboratorio";

export const dynamic = "force-dynamic";

export const GET = withAuth(async (session) => Response.json(await cargarLaboratorio(session.organizationId)));
