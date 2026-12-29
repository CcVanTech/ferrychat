import { withAuth } from "@/lib/api";
import { estado } from "@/server/http/agent-modulo";

export const dynamic = "force-dynamic";

export const GET = withAuth(estado);
