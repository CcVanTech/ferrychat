import { withAuth } from "@/lib/api";
import { BUSCAR } from "@/server/http/contacts";

export const dynamic = "force-dynamic";

export const POST = withAuth(BUSCAR);
