/**
 * 098 — Puerto de identidad (contrato §2). El dominio habla con esto, nunca con
 * el SDK del proveedor. El adaptador no decide permisos: `rolBase` es el texto
 * crudo de la membresía y lo interpreta el dominio.
 */

export type Identidad = {
  usuarioId: string;
  /** 129 — Entró con una contraseña temporal: todavía no puede operar. */
  debeCambiarContrasena?: boolean;
};

export type Membresia = { membresiaId: string; organizacionId: string; rolBase: string };

export class CorreoDuplicado extends Error {
  constructor() {
    super("Ya existe una cuenta con ese correo");
    this.name = "CorreoDuplicado";
  }
}

export class DemasiadosIntentos extends Error {
  constructor() {
    super("Demasiados intentos; espera unos minutos");
    this.name = "DemasiadosIntentos";
  }
}

export interface PuertoIdentidad {
  /** Sin renovar la sesión (073). null = sin sesión, caducada o revocada. */
  identidadDe(cabeceras: Headers): Promise<Identidad | null>;
  /** Todas las membresías, sin elegir. */
  membresiasDe(usuarioId: string): Promise<Membresia[]>;
  /** Lanza `CorreoDuplicado`. No asigna membresía ni perfil. */
  crearCuenta(datos: { nombre: string; correo: string; clave: string }): Promise<Identidad>;
  cerrarSesiones(usuarioId: string): Promise<void>;
  /** Compensa un alta que no llegó a tener membresía: borra la cuenta y sus credenciales y sesiones. */
  eliminarCuenta(usuarioId: string): Promise<void>;
}
