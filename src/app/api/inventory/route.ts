import { withAuth } from "@/lib/api";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { apiError, parseBody } from "@/lib/api";
import { z } from "zod";
import { urlDeImagenDeArticulo } from "@/lib/inventario-imagen";
import { MENSAJES_APARIENCIA_INVALIDA, aparienciaInvalida } from "@/lib/inventario-apariencia";
import { esFkDeCategoria, validarCategoriaDeArticulo } from "@/server/orders/categorias";
import { createInventoryItem } from "@/server/orders/service";
import { descripcionArticuloSchema } from "@/lib/inventario-ficha";
import { FamiliaInvalidaError } from "@/server/orders/familias";
import { idFamiliaSchema } from "@/server/orders/familia-id";
import { getBranding } from "@/server/branding";
import { getDb } from "@/lib/db";
import { promosPorArticulo } from "@/server/promos";
import {
  crearReferencia, huellaDeConsulta, leerReferencia,
} from "@/lib/pedidos-paginacion";
import { corteDeConsulta } from "@/server/orders/listado";
import {
  listarInventarioCompleto, listarInventarioPagina, type FilaInventario,
} from "@/server/orders/inventario-listado";
import {
  DISPONIBILIDADES_VALIDAS, ESTADOS_VALIDOS, INVENTARIO_LIMITE_MAXIMO,
  INVENTARIO_TARJETAS_POR_PAGINA, IVAS_VALIDOS, ORDENES_DE_INVENTARIO,
  type FiltrosInventarioServidor, type OrdenDeInventario,
} from "@/lib/inventario-listado";
import type { Direccion } from "@/lib/orden-listado";
import { esFechaValida } from "@/lib/pedidos-entrega";
import { inventarioSinPrecios, puedeAutorizarBajoCosto, veCostos, vePrecios } from "@/server/permisos/datos";
import { estadosAutorizacionPrecio, type EstadoAutorizacionPrecio } from "@/server/orders/autorizacion-precio";
import { permite } from "@/server/permisos/politica";

export const dynamic = "force-dynamic";

const consultaInventarioSchema = z.object({
  pagina: z.coerce.number().int().min(1).max(1_000_000).optional(),
  limit: z.coerce.number().int().min(1).max(INVENTARIO_LIMITE_MAXIMO).optional(),
  ref: z.string().min(1).max(2000).optional(),
  q: z.string().trim().min(1).max(120).optional(),
  disponibilidad: z.string().max(120).optional(),
  estado: z.enum(ESTADOS_VALIDOS as unknown as [string, ...string[]]).optional(),
  iva: z.string().max(40).optional(),
  precioMin: z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
  precioMax: z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
  desde: z.coerce.date().optional(),
  hasta: z.coerce.date().optional(),
  reposicion: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  categorias: z.string().max(4000).optional(),
  sinCategoria: z.enum(["true", "false", "1", "0"]).optional(),
  familia: z.string().min(1).max(64).optional(),
  perdida: z.enum(["true", "false", "1", "0"]).optional(),
  orden: z.enum(ORDENES_DE_INVENTARIO as unknown as [string, ...string[]]).optional(),
  dir: z.enum(["asc", "desc"]).optional(),
}).strict();

function esVerdadero(valor: string | undefined): boolean {
  return valor === "true" || valor === "1";
}

function listaValida<T extends string>(valor: string | undefined, validos: readonly T[]): T[] | null {
  if (!valor) return [];
  const partes = valor.split(",").map((v) => v.trim()).filter(Boolean);
  if (partes.some((v) => !(validos as readonly string[]).includes(v))) return null;
  return [...new Set(partes)] as T[];
}

function listaCategorias(valor: string | undefined): string[] | null {
  if (!valor) return [];
  const partes = valor.split(",").map((v) => v.trim()).filter(Boolean);
  if (partes.length > 50 || partes.some((v) => !/^[A-Za-z0-9_-]{1,64}$/.test(v))) return null;
  return [...new Set(partes)];
}

/** Estado expuesto solo a quien puede autorizar; sin permiso de costos, neutro (sin motivo ni importes). */
function autorizacionVisible(
  estado: EstadoAutorizacionPrecio | undefined,
  conCostos: boolean,
) {
  if (!estado) return undefined;
  return conCostos ? estado : {
    requerida: estado.requerida, vigente: estado.vigente, referencia: estado.referencia,
  };
}

function filasAItems(
  filas: FilaInventario[],
  promos: Map<string, string[]>,
  conPrecios: boolean,
  conCostos: boolean,
  autorizaciones: Map<string, EstadoAutorizacionPrecio> | null,
) {
  return filas.map(({ item: { periodosFiscales: _, costMinor, ...fila }, categoria }) => ({
    ...(conPrecios ? fila : inventarioSinPrecios(fila)),
    ...(conCostos ? { costMinor } : {}),
    ...(autorizaciones ? { priceAuthorization: autorizacionVisible(autorizaciones.get(fila.id), conCostos) } : {}),
    category: categoria,
    imageUrl: urlDeImagenDeArticulo(fila.imageAssetId),
    promoCodes: promos.get(fila.id) ?? [],
  }));
}

async function estadosDePagina(
  organizationId: string,
  filas: FilaInventario[],
  puedeAutorizar: boolean,
) {
  if (!puedeAutorizar) return null;
  return estadosAutorizacionPrecio(getDb(), organizationId, filas.map(({ item }) => ({
    id: item.id, priceMinor: item.priceMinor, costMinor: item.costMinor,
  })));
}

export const GET = withAuth(async (session, request: Request) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const parsed = consultaInventarioSchema.safeParse(params);
  if (!parsed.success) {
    return apiError(422, "invalid_query", parsed.error.issues
      .map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  }
  const datos = parsed.data;
  const conPrecios = vePrecios(session);
  const conCostos = veCostos(session, session.role);
  const conPromos = permite(session, "promociones.aplicar");
  const conAutorizacion = puedeAutorizarBajoCosto(session, session.role);
  const soloPerdida = esVerdadero(datos.perdida);
  if ((!conPrecios && (datos.iva !== undefined || datos.precioMin !== undefined || datos.precioMax !== undefined ||
    ["precio", "precioConIva", "iva"].some((o) => o === datos.orden))) || (!conPromos && datos.orden === "promo") ||
    (soloPerdida && !conCostos)) {
    return apiError(403, "forbidden", "No tienes permiso para usar este filtro u orden");
  }
  const disponibilidad = listaValida(datos.disponibilidad, DISPONIBILIDADES_VALIDAS);
  const iva = listaValida(datos.iva, IVAS_VALIDOS);
  const categorias = listaCategorias(datos.categorias);
  if (!disponibilidad || !iva || !categorias) {
    return apiError(422, "invalid_query", "Hay filtros de inventario inválidos");
  }
  if (datos.desde && datos.hasta && datos.desde.getTime() >= datos.hasta.getTime()) {
    return apiError(422, "invalid_query", "El rango de fechas debe empezar antes de terminar");
  }
  if (datos.reposicion && !esFechaValida(datos.reposicion)) {
    return apiError(422, "invalid_query", "La fecha de reposición no es válida");
  }
  const filtros: FiltrosInventarioServidor = {
    q: datos.q,
    disponibilidad: disponibilidad.length > 0 ? disponibilidad : undefined,
    estado: (datos.estado as FiltrosInventarioServidor["estado"]) ?? "todos",
    iva: iva.length > 0 ? iva : undefined,
    precioMin: datos.precioMin,
    precioMax: datos.precioMax,
    desde: datos.desde,
    hasta: datos.hasta,
    reposicion: datos.reposicion,
    categorias: categorias.length > 0 ? categorias : undefined,
    sinCategoria: esVerdadero(datos.sinCategoria),
    familia: datos.familia,
    perdida: soloPerdida || undefined,
  };
  const orden = (datos.orden as OrdenDeInventario | undefined) ?? "nombre";
  const dir: Direccion = (datos.dir as Direccion | undefined) ?? "asc";
  const paginado = datos.pagina !== undefined || datos.limit !== undefined || datos.ref !== undefined;
  const { currency } = await getBranding(session.organizationId);

  if (!paginado) {
    const filas = await listarInventarioCompleto({
      organizationId: session.organizationId, filtros, orden, dir, currency,
    });
    const promos = conPromos ? await promosPorArticulo(
      session.organizationId,
      filas.map(({ item: fila }) => ({ id: fila.id, familyId: fila.familyId })),
      currency,
      new Date(),
    ) : new Map<string, string[]>();
    const autorizaciones = await estadosDePagina(session.organizationId, filas, conAutorizacion);
    return Response.json({ items: filasAItems(filas, promos, conPrecios, conCostos, autorizaciones) });
  }

  const limite = datos.limit ?? INVENTARIO_TARJETAS_POR_PAGINA;
  const consulta = huellaDeConsulta([
    ["pantalla", "inventario"],
    ["q", datos.q],
    ["disponibilidad", [...disponibilidad].sort().join(",")],
    ["estado", filtros.estado],
    ["iva", [...iva].sort().join(",")],
    ["precioMin", datos.precioMin],
    ["precioMax", datos.precioMax],
    ["desde", datos.desde?.toISOString()],
    ["hasta", datos.hasta?.toISOString()],
    ["reposicion", datos.reposicion],
    ["categorias", [...categorias].sort().join(",")],
    ["sinCategoria", filtros.sinCategoria],
    ["familia", datos.familia],
    ["perdida", soloPerdida],
    ["orden", orden],
    ["dir", dir],
    ["limit", limite],
  ]);
  let corte: string;
  let referencia: string;
  if (datos.ref) {
    const leida = leerReferencia(datos.ref, { consulta });
    if (!leida.ok) {
      return leida.motivo === "expirada"
        ? apiError(410, "referencia_vencida", "La consulta quedó vencida. Vuelve a la página 1.")
        : apiError(422, "invalid_ref", "La referencia no corresponde a esta consulta. Vuelve a la página 1.");
    }
    corte = leida.corte;
    referencia = datos.ref;
  } else {
    corte = await corteDeConsulta();
    referencia = crearReferencia({ consulta, corte });
  }
  const resultado = await listarInventarioPagina({
    organizationId: session.organizationId,
    limite,
    pagina: datos.pagina ?? 1,
    filtros,
    corte,
    orden,
    dir,
    currency,
  });
  const promos = conPromos ? await promosPorArticulo(
    session.organizationId,
    resultado.filas.map(({ item: fila }) => ({ id: fila.id, familyId: fila.familyId })),
    currency,
    new Date(),
  ) : new Map<string, string[]>();
  const { iva: facetaIva, ...facetasSinIva } = resultado.facetas;
  const autorizaciones = await estadosDePagina(session.organizationId, resultado.filas, conAutorizacion);
  return Response.json({
    items: filasAItems(resultado.filas, promos, conPrecios, conCostos, autorizaciones),
    total: resultado.total,
    totalGeneral: resultado.totalGeneral,
    pagina: resultado.pagina,
    paginas: resultado.paginas,
    desde: resultado.desde,
    hasta: resultado.hasta,
    ref: referencia,
    facetas: conPrecios ? { ...facetasSinIva, iva: facetaIva } : facetasSinIva,
  });
});

const itemSchema = z.object({
  sku: z.string().trim().min(1).max(80),
  name: z.string().trim().min(1).max(160),
  description: descripcionArticuloSchema.optional(),
  unit: z.string().trim().min(1).max(32),
  priceMinor: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  costMinor: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).nullable().optional(),
  taxRateBps: z.number().int().min(0).max(10_000).nullable().default(null),
  stock: z.number().int().min(0).max(2_000_000_000).default(0),
  minimumStock: z.number().int().min(0).max(2_000_000_000).default(0),
  categoryId: z.string().min(1).max(64).nullable().optional(),
  familyId: idFamiliaSchema.nullable().optional(),
  // 081 (F3b) — apariencia opcional; la lista cerrada la valida `aparienciaInvalida`.
  icon: z.string().min(1).max(40).nullable().optional(),
  imageFit: z.string().min(1).max(20).optional(),
  imageBg: z.string().min(1).max(20).optional(),
}).strict();

export const POST = withAuth(async (session, request: Request) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const parsed = await parseBody(request, itemSchema);
  if (!parsed.ok) return parsed.response;
  if (parsed.data.stock > 0 && !permite(session, "inventario.existencias")) {
    return apiError(403, "forbidden", "No puedes cargar existencia inicial");
  }
  if (parsed.data.costMinor !== undefined && !veCostos(session, session.role)) {
    return apiError(403, "forbidden", "No tienes permiso para registrar costos");
  }
  const apariencia = aparienciaInvalida(parsed.data);
  if (apariencia) return apiError(422, apariencia, MENSAJES_APARIENCIA_INVALIDA[apariencia]);
  const categoria = await validarCategoriaDeArticulo({
    organizationId: session.organizationId, categoryId: parsed.data.categoryId,
  });
  if (categoria === "categoria_invalida") return apiError(422, "categoria_invalida", "La categoría no existe");
  if (categoria === "categoria_inactiva") return apiError(422, "categoria_inactiva", "La categoría está desactivada");
  let item;
  try {
    item = await createInventoryItem({ ...parsed.data, organizationId: session.organizationId }, session.userId);
  } catch (error) {
    if (error instanceof FamiliaInvalidaError) return apiError(422, "familia_invalida", error.message);
    // La categoría se borró entre la validación y el alta: la FK es la defensa final.
    if (esFkDeCategoria(error)) return apiError(422, "categoria_invalida", "La categoría no existe");
    throw error;
  }
  if (!item) return apiError(409, "sku_exists", "Ya existe un artículo con ese SKU");
  return Response.json({ item }, { status: 201 });
});
