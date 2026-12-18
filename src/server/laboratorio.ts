import { and, desc, eq, inArray, isNull, max, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import { dentroDeVentana, modoDeEnvio, personalizar, type ColorSegmento } from "@/lib/laboratorio";

const { contactSegment: seg, contact: ct, conversation: cv, bulkMessage: bm, bulkMessageRecipient: br, template: tp } = schema;

export type SegmentoDto = { id: string; name: string; description: string | null; color: string; count: number };
export type ClienteLab = { id: string; name: string; phone: string | null; city: string | null; segmentId: string | null; dentro: boolean };

export async function cargarLaboratorio(organizationId: string, ahora = new Date()) {
  const db = getDb();
  const [segs, contactos, entrantes, plantillas, historial] = await Promise.all([
    db.select().from(seg).where(scoped(seg.organizationId, organizationId)).orderBy(seg.position, seg.name),
    db.select({ id: ct.id, name: ct.name, phone: ct.phone, city: ct.city, segmentId: ct.segmentId })
      .from(ct).where(scoped(ct.organizationId, organizationId, isNull(ct.archivedAt))).orderBy(ct.name),
    db.select({ contactId: cv.contactId, last: max(cv.lastInboundAt) })
      .from(cv).where(scoped(cv.organizationId, organizationId, eq(cv.channel, "whatsapp"))).groupBy(cv.contactId),
    db.select({ id: tp.id, name: tp.name, body: tp.body }).from(tp)
      .where(scoped(tp.organizationId, organizationId, eq(tp.status, "approved"))).orderBy(tp.name),
    db.select({ id: bm.id, title: bm.title, createdAt: bm.createdAt, segmentName: seg.name,
      total: sql<number>`(select count(*)::int from ${br} where ${br.bulkMessageId} = ${bm.id})` })
      .from(bm).leftJoin(seg, eq(seg.id, bm.segmentId))
      .where(scoped(bm.organizationId, organizationId)).orderBy(desc(bm.createdAt)).limit(10),
  ]);
  const ultimo = new Map(entrantes.map((e) => [e.contactId, e.last]));
  const clientes: ClienteLab[] = contactos.map((c) => ({ ...c, dentro: dentroDeVentana(ultimo.get(c.id) ?? null, ahora) }));
  const segmentos: SegmentoDto[] = segs.map((s) => ({
    id: s.id, name: s.name, description: s.description, color: s.color,
    count: clientes.filter((c) => c.segmentId === s.id).length,
  }));
  return { segmentos, clientes, plantillas, historial };
}

export type ResultadoSegmento = "ok" | "existe" | "no_existe";

export async function crearSegmento(organizationId: string, d: { name: string; description?: string | null; color: ColorSegmento }): Promise<ResultadoSegmento> {
  const db = getDb();
  const lista = await db.select({ name: seg.name }).from(seg).where(scoped(seg.organizationId, organizationId));
  if (lista.some((s) => s.name.toLowerCase() === d.name.trim().toLowerCase())) return "existe";
  await db.insert(seg).values({
    id: newId("contactSegment"), organizationId, name: d.name.trim(),
    description: d.description?.trim() || null, color: d.color, position: lista.length,
  });
  return "ok";
}

export async function editarSegmento(organizationId: string, id: string, d: { name: string; description?: string | null; color: ColorSegmento }): Promise<ResultadoSegmento> {
  const db = getDb();
  const lista = await db.select({ id: seg.id, name: seg.name }).from(seg).where(scoped(seg.organizationId, organizationId));
  if (!lista.some((s) => s.id === id)) return "no_existe";
  if (lista.some((s) => s.id !== id && s.name.toLowerCase() === d.name.trim().toLowerCase())) return "existe";
  await db.update(seg).set({ name: d.name.trim(), description: d.description?.trim() || null, color: d.color })
    .where(scoped(seg.organizationId, organizationId, eq(seg.id, id)));
  return "ok";
}

/** Los clientes del segmento quedan sin segmento (FK `set null`); no se borra ningún cliente. */
export async function borrarSegmento(organizationId: string, id: string): Promise<ResultadoSegmento> {
  const r = await getDb().delete(seg).where(scoped(seg.organizationId, organizationId, eq(seg.id, id))).returning({ id: seg.id });
  return r.length ? "ok" : "no_existe";
}

export async function asignarSegmento(organizationId: string, contactId: string, segmentId: string | null): Promise<ResultadoSegmento> {
  const db = getDb();
  if (segmentId) {
    const [s] = await db.select({ id: seg.id }).from(seg).where(scoped(seg.organizationId, organizationId, eq(seg.id, segmentId)));
    if (!s) return "no_existe";
  }
  const r = await db.update(ct).set({ segmentId }).where(scoped(ct.organizationId, organizationId, eq(ct.id, contactId))).returning({ id: ct.id });
  return r.length ? "ok" : "no_existe";
}

export type EnvioSimulado = { segmentId: string | null; title: string; body: string; templateId: string | null; contactIds: string[] };

/**
 * Registra el mensaje masivo SIN enviarlo: nunca llama a Meta. Guarda, por cliente, el texto ya
 * personalizado y cómo habría salido (texto libre dentro de 24 h; plantilla fuera; omitido si no hay plantilla).
 */
export async function enviarSimulado(organizationId: string, userId: string, e: EnvioSimulado, ahora = new Date()) {
  const db = getDb();
  const { clientes, segmentos, plantillas } = await cargarLaboratorio(organizationId, ahora);
  const segmento = segmentos.find((s) => s.id === e.segmentId);
  const hayPlantilla = Boolean(e.templateId && plantillas.some((p) => p.id === e.templateId));
  const elegidos = clientes.filter((c) => e.contactIds.includes(c.id));
  const id = newId("bulkMessage");
  await db.insert(bm).values({
    id, organizationId, segmentId: segmento?.id ?? null, title: e.title.trim(), body: e.body,
    templateId: hayPlantilla ? e.templateId : null, simulated: true, createdByUserId: userId,
  });
  if (elegidos.length) {
    await db.insert(br).values(elegidos.map((c) => ({
      id: newId("bulkMessageRecipient"), organizationId, bulkMessageId: id, contactId: c.id, contactName: c.name,
      mode: modoDeEnvio(c.dentro, hayPlantilla),
      renderedText: personalizar(e.body, c, segmento?.name ?? ""),
    })));
  }
  const modos = await db.select({ mode: br.mode }).from(br).where(and(eq(br.bulkMessageId, id), inArray(br.mode, ["texto_libre", "plantilla", "omitido"])));
  const cuenta = (m: string) => modos.filter((x) => x.mode === m).length;
  return { id, total: modos.length, textoLibre: cuenta("texto_libre"), plantilla: cuenta("plantilla"), omitidos: cuenta("omitido") };
}
