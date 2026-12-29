import { registrarDeTercero } from "@/lib/log-seguro";
import { AsyncLocalStorage } from "node:async_hooks";
import { betterAuth } from "better-auth";
import { eq } from "drizzle-orm";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { organization } from "better-auth/plugins";
import { getDb, schema } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { AUTH_RATE_LIMIT, checkRateLimit, clientIp } from "@/lib/rate-limit";
import {
  onUserCreated,
  resolveActiveOrganizationId,
  resolveMembership,
} from "@/server/auth/on-signup";
import {
  CABECERA_CODIGO,
  codigoCoincide,
  codigoDeInstalacionExigido,
  isPublicSignupAllowed,
} from "@/server/auth/registration";
import { mismaContrasena } from "@/lib/auth/cambio-de-contrasena";
import { anotarCambioDeContrasena } from "@/server/auth/cambio-de-contrasena";

/**
 * Contexto interno del proceso: permite que el alta de cuentas de equipo
 * (owner → API) atraviese el gate de registro cerrado. No es alcanzable
 * desde fuera: solo envuelve llamadas server-side.
 */
const globalForSignup = globalThis as unknown as {
  __ferrychatInternalSignup?: AsyncLocalStorage<boolean>;
};

// En globalThis: los módulos pueden evaluarse más de una vez (una por ruta en
// dev) y todas las copias deben compartir el mismo contexto.
function internalSignupContext(): AsyncLocalStorage<boolean> {
  if (!globalForSignup.__ferrychatInternalSignup) {
    globalForSignup.__ferrychatInternalSignup = new AsyncLocalStorage<boolean>();
  }
  return globalForSignup.__ferrychatInternalSignup;
}

export function runInternalSignup<T>(fn: () => Promise<T>): Promise<T> {
  return internalSignupContext().run(true, fn);
}

function isInternalSignup(): boolean {
  return internalSignupContext().getStore() === true;
}

/** La pantalla la manda codificada como URL; a mano también vale en claro. */
function descifrarCabecera(valor: string | null | undefined): string {
  try {
    return decodeURIComponent(valor ?? "");
  } catch {
    return valor ?? "";
  }
}

const REGISTRO_CERRADO = "El registro está cerrado: esta instancia ya tiene su organización";

const RATE_LIMITED_PATHS = new Set(["/sign-in/email", "/sign-up/email", "/change-password"]);

/**
 * 129 — Lo único que la app usa de Better Auth. El resto (`/update-user`,
 * `/list-sessions`, `/change-email`…) no existe: cambiaría cuentas sin pasar
 * por las reglas de FerryChat ni dejar constancia.
 */
const RUTAS_EXPUESTAS = new Set([
  "/sign-in/email", "/sign-up/email", "/sign-out", "/get-session", "/change-password",
]);

function createAuth() {
  const env = getEnv();
  return betterAuth({
    // Su logger anota correos («User not found», { email }): pasa por el registro seguro.
    logger: {
      log: (nivel, mensaje, ...args) =>
        registrarDeTercero("auth", nivel, mensaje, args.find((a) => a instanceof Error)),
    },
    baseURL: env.APP_BASE_URL,
    // APP_BASE_URL ya es de confianza por baseURL; aquí solo los extra.
    trustedOrigins: env.AUTH_TRUSTED_ORIGINS,
    secret: env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(getDb(), {
      provider: "pg",
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification,
        organization: schema.organization,
        member: schema.member,
        invitation: schema.invitation,
      },
    }),
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: false,
      minPasswordLength: 8,
    },
    user: {
      additionalFields: {
        // `input: false`: nadie se lo quita con `/update-user`.
        mustChangePassword: { type: "boolean", defaultValue: false, input: false },
      },
    },
    plugins: [organization({ creatorRole: "owner", allowUserToCreateOrganization: false })],
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (!RUTAS_EXPUESTAS.has(ctx.path)) {
          throw new APIError("NOT_FOUND");
        }
        // Rate limit por IP en login/registro (FR-062): 10 / 10 min → 429.
        if (RATE_LIMITED_PATHS.has(ctx.path)) {
          const ip = clientIp(ctx.headers);
          const result = checkRateLimit(`${ctx.path}:${ip}`, AUTH_RATE_LIMIT);
          if (!result.allowed) {
            throw new APIError("TOO_MANY_REQUESTS", {
              message: "Demasiados intentos; espera unos minutos",
            });
          }
        }
        // Registro público cerrado tras la primera organización (FR-060).
        if (ctx.path === "/sign-up/email") {
          const codigo = isInternalSignup() ? null : await codigoDeInstalacionExigido();
          if (codigo && !codigoCoincide(descifrarCabecera(ctx.headers?.get(CABECERA_CODIGO)), codigo)) {
            throw new APIError("FORBIDDEN", {
              code: "CODIGO_INSTALACION",
              message: "El código de instalación no es correcto",
            });
          }
          if (!isInternalSignup() && !(await isPublicSignupAllowed())) {
            throw new APIError("FORBIDDEN", { message: REGISTRO_CERRADO });
          }
        }
        // 129 — La nueva no puede ser la actual, y las otras sesiones se cierran siempre.
        if (ctx.path === "/change-password") {
          const cuerpo = (ctx.body ?? {}) as { currentPassword?: unknown; newPassword?: unknown };
          if (typeof cuerpo.currentPassword !== "string" || typeof cuerpo.newPassword !== "string") {
            throw new APIError("BAD_REQUEST", { code: "INVALID_BODY", message: "Faltan las contraseñas" });
          }
          // Una sesión sin membresía (un inicio en vuelo al quitar a alguien) solo mira y sale.
          const sesion = ctx.headers ? await getSessionFromCtx(ctx, { disableRefresh: true }) : null;
          if (sesion && !(await resolveMembership(sesion.user.id))) throw new APIError("FORBIDDEN");
          if (mismaContrasena(cuerpo.newPassword, cuerpo.currentPassword)) {
            throw new APIError("BAD_REQUEST", {
              code: "PASSWORD_UNCHANGED",
              message: "La contraseña nueva debe ser distinta de la actual",
            });
          }
          return { context: { body: { ...cuerpo, revokeOtherSessions: true } } };
        }
      }),
      after: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== "/change-password" || ctx.context.returned instanceof APIError) return;
        const userId = ctx.context.newSession?.user.id ?? ctx.context.session?.user.id;
        if (userId) await anotarCambioDeContrasena(userId);
      }),
    },
    databaseHooks: {
      user: {
        create: {
          after: async (user, ctx) => {
            const esPropietario = await onUserCreated(user.id, user.name, ctx?.headers?.get("x-zona-horaria"));
            // Dos registros a la vez pasan la puerta, pero solo uno queda como
            // dueño: la otra cuenta se borra en vez de quedar sin negocio.
            if (!esPropietario && !isInternalSignup() && !(await isPublicSignupAllowed())) {
              await getDb().delete(schema.user).where(eq(schema.user.id, user.id));
              throw new APIError("FORBIDDEN", { message: REGISTRO_CERRADO });
            }
          },
        },
      },
      session: {
        create: {
          before: async (session) => {
            const organizationId = await resolveActiveOrganizationId(
              session.userId
            );
            return {
              data: { ...session, activeOrganizationId: organizationId },
            };
          },
        },
      },
    },
  });
}

type Auth = ReturnType<typeof createAuth>;

const globalForAuth = globalThis as unknown as { __ferrychatAuth?: Auth };

export function getAuth(): Auth {
  if (!globalForAuth.__ferrychatAuth) globalForAuth.__ferrychatAuth = createAuth();
  return globalForAuth.__ferrychatAuth;
}
