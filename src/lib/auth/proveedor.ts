import { eq } from "drizzle-orm";
import { getAuth, runInternalSignup } from "@/lib/auth";
import { leerSesion } from "@/lib/auth/leer-sesion";
import { getDb, schema } from "@/lib/db";
import { CorreoDuplicado, DemasiadosIntentos, type PuertoIdentidad } from "@/lib/permisos/identidad";

/** 098 — Adaptador Better Auth del puerto de identidad. */
export const proveedorBetterAuth: PuertoIdentidad = {
  async identidadDe(cabeceras) {
    const sesion = await leerSesion(cabeceras);
    if (!sesion) return null;
    const { mustChangePassword } = sesion.user as { mustChangePassword?: boolean };
    return { usuarioId: sesion.user.id, ...(mustChangePassword ? { debeCambiarContrasena: true } : {}) };
  },

  // Filas tal cual: quién vale lo decide la sesión (D-4/D-5 abiertas).
  async membresiasDe(usuarioId) {
    return getDb()
      .select({
        membresiaId: schema.member.id,
        organizacionId: schema.member.organizationId,
        rolBase: schema.member.role,
      })
      .from(schema.member)
      .where(eq(schema.member.userId, usuarioId));
  },

  async crearCuenta({ nombre, correo, clave }) {
    try {
      const alta = await runInternalSignup(() =>
        getAuth().api.signUpEmail({ body: { name: nombre, email: correo, password: clave } })
      );
      return { usuarioId: alta.user.id };
    } catch (err) {
      if (err instanceof Error && /already exists/i.test(err.message)) throw new CorreoDuplicado();
      if ((err as { status?: unknown } | null)?.status === "TOO_MANY_REQUESTS") throw new DemasiadosIntentos();
      throw err;
    }
  },

  async cerrarSesiones(usuarioId) {
    await getDb().delete(schema.session).where(eq(schema.session.userId, usuarioId));
  },

  // `session` y `account` caen en cascada.
  async eliminarCuenta(usuarioId) {
    await getDb().delete(schema.user).where(eq(schema.user.id, usuarioId));
  },
};
