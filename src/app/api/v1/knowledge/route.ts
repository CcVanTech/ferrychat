import { withApiKey } from "@/server/api-v1/handler";
import * as h from "@/server/http/kb";

export const dynamic = "force-dynamic";

export const GET = withApiKey("agent.read", h.GET);
export const POST = withApiKey("knowledge.write", h.POST);
