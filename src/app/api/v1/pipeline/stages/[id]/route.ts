import { withApiKey } from "@/server/api-v1/handler";
import * as h from "@/server/http/pipeline-stage";

export const dynamic = "force-dynamic";

export const PATCH = withApiKey("stages.write", h.PATCH);
export const DELETE = withApiKey("stages.delete", h.DELETE);
