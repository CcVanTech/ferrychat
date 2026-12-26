import { z } from "zod";
import { modalidadDeCobroSchema } from "@/lib/modalidades-cobro";
import { fechaEntregaSchema } from "@/server/orders/entrega";

const linea = z.object({
  inventoryItemId: z.string().min(1),
  quantity: z.number().int().positive().max(100_000),
}).strict();

/** Cuerpo de `PATCH /api/orders/[id]`: al menos una llave; lo que permite cada estado lo decide el servicio. */
export const patchPedidoSchema = z.object({
  deliveryType: z.enum(["retiro", "domicilio"]).optional(),
  deliveryAddress: z.string().trim().max(1000).nullable().optional(),
  /** 087 — Fecha de entrega (o de retiro) `AAAA-MM-DD`; null la quita. */
  deliveryDate: fechaEntregaSchema.nullable().optional(),
  /** 087 — Dirección guardada elegida: su texto se COPIA a `deliveryAddress`. */
  deliveryAddressId: z.string().min(1).max(100).nullable().optional(),
  note: z.string().trim().max(500).nullable().optional(),
  /** 111 — modalidad de cobro del pedido; solo editable antes del despacho. */
  modalidad: modalidadDeCobroSchema.optional(),
  lines: z.array(linea).min(1).max(100).optional(),
}).strict().refine((v) => Object.values(v).some((x) => x !== undefined), {
  message: "Indica al menos un campo a editar",
});
