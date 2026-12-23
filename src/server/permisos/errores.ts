/** 098 — Errores de la gestión de perfiles y permisos, listos para la ruta. */
export class ErrorPermisos extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    /** Permiso protegido que originó una denegación (se audita con límite). */
    public readonly permisoDenegado?: string,
    /** Detalle aditivo: solo claves de permiso y motivos de catálogo cerrado. */
    public readonly detalles?: Record<string, unknown>
  ) {
    super(message);
    this.name = "ErrorPermisos";
  }
}
