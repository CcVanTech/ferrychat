import { withApiKey } from "@/server/api-v1/handler";
import * as h from "@/server/http/quick-reply";

export const dynamic = "force-dynamic";

export const PATCH = withApiKey("quick_replies.write", h.PATCH);
export const DELETE = withApiKey("quick_replies.delete", h.DELETE);
