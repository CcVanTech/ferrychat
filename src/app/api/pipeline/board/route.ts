import { withAuth } from "@/lib/api";
import * as http from "@/server/http/pipeline-board";

export const dynamic = "force-dynamic";

export const GET = withAuth(http.GET);
