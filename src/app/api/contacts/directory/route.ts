import { withAuth } from "@/lib/api";
import { directorio } from "@/server/contacts-directorio";

export const dynamic = "force-dynamic";

export const GET = withAuth(async (session) => Response.json({ contacts: await directorio(session.organizationId) }));
