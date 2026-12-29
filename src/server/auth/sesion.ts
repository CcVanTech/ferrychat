import type { PuertoIdentidad } from "@/lib/permisos/identidad";
import { resolverMembresia } from "@/lib/permisos/membresia";
import { organizacionUnica, type LimiteDeOrganizacion } from "@/server/auth/organizacion-instancia";

/** Identidad + membresía en el negocio, sobre cualquier proveedor. */
export async function sesionDe(
  proveedor: PuertoIdentidad,
  cabeceras: Headers,
  limite: LimiteDeOrganizacion = organizacionUnica
): Promise<{ userId: string; organizationId: string; role: string } | { falta: "sesion" | "organizacion" }> {
  const identidad = await proveedor.identidadDe(cabeceras);
  if (!identidad) return { falta: "sesion" };
  const membresias = await proveedor.membresiasDe(identidad.usuarioId);
  const organizationId = limite.deLaPersona(membresias);
  const membresia = organizationId ? resolverMembresia(membresias, organizationId) : null;
  if (!membresia) return { falta: "organizacion" };
  return { userId: identidad.usuarioId, organizationId: membresia.organizacionId, role: membresia.rolBase };
}
