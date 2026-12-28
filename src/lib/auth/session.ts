import { headers } from "next/headers";
import { proveedorBetterAuth } from "@/lib/auth/proveedor";
import { organizacionUnica } from "@/server/auth/organizacion-instancia";
import { rolDeCompatibilidad } from "@/lib/permisos/membresia";
import { cargarPolitica, type Autorizacion } from "@/server/permisos/politica";

export type SessionContext = {
  userId: string;
  organizationId: string;
  role: string;
} & Autorizacion;

export class UnauthorizedError extends Error {
  constructor(message = "No autenticado") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

/** 129 — Hay sesión, pero con contraseña temporal: solo puede cambiarla o salir. */
export class CambioDeContrasenaPendiente extends UnauthorizedError {
  constructor() {
    super("Cambia tu contraseña temporal para continuar");
    this.name = "CambioDeContrasenaPendiente";
  }
}

/**
 * Sesión + organización activa para route handlers y server components.
 * Lanza UnauthorizedError si no hay sesión u organización.
 */
export async function requireSession(): Promise<SessionContext> {
  const cabeceras = await headers();
  const sesion = await sesionDeCabeceras(cabeceras);
  if (sesion) return sesion;
  if (await cambioDeContrasenaPendiente(cabeceras)) throw new CambioDeContrasenaPendiente();
  throw new UnauthorizedError();
}

export async function cambioDeContrasenaPendiente(cabeceras: Headers): Promise<boolean> {
  return (await proveedorBetterAuth.identidadDe(cabeceras))?.debeCambiarContrasena === true;
}

/** También la usa SSE con las mismas cabeceras, fuera del contexto de React. */
export async function sesionDeCabeceras(cabeceras: Headers): Promise<SessionContext | null> {
  const identidad = await proveedorBetterAuth.identidadDe(cabeceras);
  // 129 — Con cambio pendiente no hay sesión para nada de la aplicación.
  if (!identidad || identidad.debeCambiarContrasena) return null;
  const userId = identidad.usuarioId;
  const filas = await proveedorBetterAuth.membresiasDe(userId);
  const organizationId = organizacionUnica.deLaPersona(filas);
  if (!organizationId) return null;
  const efectivos = await cargarPolitica(organizationId, userId);
  if (efectivos) {
    if (efectivos.perfil === "sin_membresia") return null;
    return { userId, organizationId, role: efectivos.rolBase ?? "", efectivos };
  }
  // Sin la política aplicada, el rol de siempre.
  return { userId, organizationId, role: rolDeCompatibilidad(filas, organizationId) ?? "" };
}

/** Igual que requireSession pero devuelve null en vez de lanzar. */
export async function getSessionOrNull(): Promise<SessionContext | null> {
  try {
    return await requireSession();
  } catch {
    return null;
  }
}
