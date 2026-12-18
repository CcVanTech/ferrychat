import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { leerPermisos, type PermisosMiembro } from "@/lib/permisos";

export type AjustesNegocio = {
  taxId: string | null; phone: string | null; city: string | null; address: string | null;
  defaultTaxBps: number; paymentMethods: string[]; transferInfo: string | null; reminderDays: number | null;
  labelFormat: "a4" | "termica"; labelPerSheet: number; labelShowPhone: boolean; labelShowBalance: boolean;
  memberPerms: PermisosMiembro;
};

const METODOS = ["efectivo", "transferencia", "tarjeta"];
const t = schema.businessSetting;

const DEFECTO: AjustesNegocio = {
  taxId: null, phone: null, city: null, address: null, defaultTaxBps: 1500, paymentMethods: METODOS,
  transferInfo: null, reminderDays: null, labelFormat: "a4", labelPerSheet: 8, labelShowPhone: true,
  labelShowBalance: true, memberPerms: leerPermisos(null),
};

export async function leerAjustesNegocio(organizationId: string): Promise<AjustesNegocio> {
  const [f] = await getDb().select().from(t).where(eq(t.organizationId, organizationId)).limit(1);
  if (!f) return DEFECTO;
  const metodos = f.paymentMethods.split(",").filter((m) => METODOS.includes(m));
  return {
    taxId: f.taxId, phone: f.phone, city: f.city, address: f.address, defaultTaxBps: f.defaultTaxBps,
    paymentMethods: metodos.length ? metodos : METODOS, transferInfo: f.transferInfo, reminderDays: f.reminderDays,
    labelFormat: f.labelFormat === "termica" ? "termica" : "a4", labelPerSheet: f.labelPerSheet,
    labelShowPhone: f.labelShowPhone, labelShowBalance: f.labelShowBalance, memberPerms: leerPermisos(f.memberPerms),
  };
}

/** Cambia solo lo que llega y deja lo demás como estaba. */
export async function guardarAjustesNegocio(organizationId: string, cambios: Partial<AjustesNegocio>) {
  const set = {
    ...(cambios.taxId !== undefined && { taxId: cambios.taxId || null }),
    ...(cambios.phone !== undefined && { phone: cambios.phone || null }),
    ...(cambios.city !== undefined && { city: cambios.city || null }),
    ...(cambios.address !== undefined && { address: cambios.address || null }),
    ...(cambios.defaultTaxBps !== undefined && { defaultTaxBps: cambios.defaultTaxBps }),
    ...(cambios.paymentMethods !== undefined && { paymentMethods: cambios.paymentMethods.join(",") }),
    ...(cambios.transferInfo !== undefined && { transferInfo: cambios.transferInfo || null }),
    ...(cambios.reminderDays !== undefined && { reminderDays: cambios.reminderDays }),
    ...(cambios.labelFormat !== undefined && { labelFormat: cambios.labelFormat }),
    ...(cambios.labelPerSheet !== undefined && { labelPerSheet: cambios.labelPerSheet }),
    ...(cambios.labelShowPhone !== undefined && { labelShowPhone: cambios.labelShowPhone }),
    ...(cambios.labelShowBalance !== undefined && { labelShowBalance: cambios.labelShowBalance }),
    ...(cambios.memberPerms !== undefined && { memberPerms: cambios.memberPerms }),
    updatedAt: new Date(),
  };
  await getDb().insert(t).values({ organizationId, ...set }).onConflictDoUpdate({ target: t.organizationId, set });
}

/** ¿Este usuario puede hacer `clave`? Mira el rol y lo que el propietario encendió. */
export async function sesionPuede(session: { organizationId: string; role: string }, clave: import("@/lib/permisos").ClavePermiso) {
  const { puede } = await import("@/lib/permisos");
  if (puede(session.role, leerPermisos(null), clave)) return true;
  return puede(session.role, (await leerAjustesNegocio(session.organizationId)).memberPerms, clave);
}
