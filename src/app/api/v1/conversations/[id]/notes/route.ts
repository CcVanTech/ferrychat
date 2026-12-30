import { withApiKey } from "@/server/api-v1/handler";
import * as h from "@/server/http/conversation-notes";

export const dynamic = "force-dynamic";

export const GET = withApiKey("conversations.read", h.GET);
export const POST = withApiKey("notes.create", h.POST);
