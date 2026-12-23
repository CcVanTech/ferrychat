import { withAuth } from "@/lib/api";
import { activar } from "@/server/http/agent-modulo";

export const dynamic = "force-dynamic";

export const POST = withAuth(activar);
