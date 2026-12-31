import { withApiKey } from "@/server/api-v1/handler";
import * as h from "@/server/http/contacts";

export const dynamic = "force-dynamic";

export const GET = withApiKey("contacts.read", h.GET);
export const POST = withApiKey("contacts.create", h.POST);
