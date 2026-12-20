import { withAuth } from "@/lib/api";
import * as http from "@/server/http/pipeline-leads";

export const dynamic = "force-dynamic";

export const POST = withAuth(http.POST);
