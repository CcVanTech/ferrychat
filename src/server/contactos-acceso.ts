import type { SessionContext } from "@/lib/auth/session";
import { canConfigure } from "@/lib/auth/roles";
import { permite } from "@/server/permisos/politica";

/**
 * 133 — La única puerta de los datos del cliente. No basta `permite`: sin
 * política aplicada da `true` también a una llave de API o a una app OAuth.
 */
/** `credencial` la pone la API v1 (y el MCP) en la sesión. */
type Quien = Pick<SessionContext, "role" | "efectivos"> & { credencial?: unknown };

/** Correo y ciudad: a las personas. La API v1 y el MCP conservan su contrato. */
export const veDatosDeContacto = (s: Quien): boolean => !s.credencial && permite(s, "contactos.ver");

/**
 * 137 — La ciudad de la dirección principal que muestra el directorio: a las
 * personas. Por credencial viaja `null` (la llave se conserva).
 */
export const veCiudadDeDireccion = (s: Quien): boolean => !s.credencial;

/** Cédula: solo una persona que puede editar contactos. */
export const veCedula = (s: Quien): boolean => !s.credencial && permite(s, "contactos.editar");

export const puedeExportarContactos = (s: Quien): boolean =>
  !s.credencial && permite(s, "contactos.exportar", canConfigure(s.role));

export const extrasDeContacto = (s: Quien) => ({ datos: veDatosDeContacto(s), cedula: veCedula(s) });
