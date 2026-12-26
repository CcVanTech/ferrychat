import { eq } from "drizzle-orm";
import { getAuth, runInternalSignup } from "@/lib/auth";
import { leerSesion } from "@/lib/auth/leer-sesion";
import { getDb, schema } from "@/lib/db";
import { CorreoDuplicado, type PuertoIdentidad } from "@/lib/permisos/identidad";

/** 098 — Adaptador Better Auth del puerto de identidad. */
export const proveedorBetterAuth: PuertoIdentidad = {
  async identidadDe(cabeceras) {
    const sesion = await leerSesion(cabeceras);
    return sesion ? { usuarioId: sesion.user.id } : null;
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
      throw err;
    }
  },

  async cerrarSesiones(usuarioId) {
    await getDb().delete(schema.session).where(eq(schema.session.userId, usuarioId));
  },
};
