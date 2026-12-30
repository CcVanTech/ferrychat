import { withApiKey } from "@/server/api-v1/handler";
import * as h from "@/server/http/conversation-messages";

export const dynamic = "force-dynamic";

export const GET = withApiKey("conversations.read", h.GET);
export const POST = withApiKey("messages.send", h.POST);
