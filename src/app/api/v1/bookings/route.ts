import { withApiKey } from "@/server/api-v1/handler";
import * as h from "@/server/http/bookings";

export const dynamic = "force-dynamic";

export const GET = withApiKey("bookings.read", h.GET);
export const POST = withApiKey("bookings.create", h.POST);
