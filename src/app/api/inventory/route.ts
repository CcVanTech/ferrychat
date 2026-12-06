import { withAuth } from "@/lib/api";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { asc } from "drizzle-orm";
import { apiError, parseBody } from "@/lib/api";
import { z } from "zod";
import { createInventoryItem } from "@/server/orders/service";

export const dynamic = "force-dynamic";

export const GET = withAuth(async (session) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const rows = await getDb().select().from(schema.inventoryItem)
    .where(scoped(schema.inventoryItem.organizationId, session.organizationId))
    .orderBy(asc(schema.inventoryItem.name));
  return Response.json({ items: rows });
});

const itemSchema = z.object({
  sku: z.string().trim().min(1).max(80),
  name: z.string().trim().min(1).max(160),
  unit: z.string().trim().min(1).max(32),
  priceMinor: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  taxRateBps: z.number().int().min(0).max(10_000).nullable().default(null),
  stock: z.number().int().min(0).max(2_000_000_000).default(0),
  minimumStock: z.number().int().min(0).max(2_000_000_000).default(0),
}).strict();

export const POST = withAuth(async (session, request: Request) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const parsed = await parseBody(request, itemSchema);
  if (!parsed.ok) return parsed.response;
  const item = await createInventoryItem({ ...parsed.data, organizationId: session.organizationId });
  if (!item) return apiError(409, "sku_exists", "Ya existe un artículo con ese SKU");
  return Response.json({ item }, { status: 201 });
});
