import { withApiKey } from "@/server/api-v1/handler";
import * as h from "@/server/http/quick-replies";

export const dynamic = "force-dynamic";

export const GET = withApiKey("quick_replies.read", h.GET);
export const POST = withApiKey("quick_replies.write", h.POST);
