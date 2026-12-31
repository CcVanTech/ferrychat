import { withApiKey } from "@/server/api-v1/handler";
import * as h from "@/server/http/contact";

export const dynamic = "force-dynamic";

export const GET = withApiKey("contacts.read", h.GET);
export const PATCH = withApiKey("contacts.update", h.PATCH);
