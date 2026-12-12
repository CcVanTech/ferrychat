"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CircleAlert, Lock, Mail } from "lucide-react";
import { signIn } from "@/lib/auth/client";
import { vaciarCachesCliente } from "@/lib/cache-cliente";
import { primerCampoInvalido, validarLogin, type ErroresLogin } from "@/lib/auth/validar-login";
import { siguienteSeguro } from "@/lib/oauth-next";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Label } from "@/components/ui/label";

const ERROR_ID = "login-error";
const EMAIL_ERROR_ID = "login-email-error";
const PASSWORD_ERROR_ID = "login-password-error";

/**
 * Icono dentro del campo: a la izquierda, sin robarle el clic al input. `z-10`
 * porque el campo de contraseña trae su propio contenedor posicionado, que se
 * pintaría encima del icono si va antes en el DOM.
 */
const ICONO_CAMPO =
  "pointer-events-none absolute left-3.5 top-1/2 z-10 h-[18px] w-[18px] -translate-y-1/2 text-text-3";
/** Campo de 48 px con sitio para el icono (y, en contraseña, para el ojo). */
const CAMPO = "h-12 rounded-xl pl-11 text-base";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [erroresCampo, setErroresCampo] = useState<ErroresLogin>({});
  const [loading, setLoading] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  // Llegar al login (p. ej. con la sesión caducada sin pulsar «Cerrar sesión»):
  // nada cacheado de la persona anterior debe asomarse a la siguiente.
  useEffect(() => {
    vaciarCachesCliente();
  }, []);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const errores = validarLogin({ email, password });
    setErroresCampo(errores);
    const campo = primerCampoInvalido(errores);
    if (campo) {
      // Foco en el primer campo que falla: quien usa teclado o lector de
      // pantalla sabe dónde está el problema sin buscarlo.
      (campo === "email" ? emailRef : passwordRef).current?.focus();
      return;
    }
    setLoading(true);
    const { error: err } = await signIn.email({ email, password });
    setLoading(false);
    if (err) {
      setError(
        err.status === 429
          ? "Demasiados intentos. Espera unos minutos."
          : "Correo o contraseña incorrectos."
      );
      return;
    }
    // Otra vez, ya con la sesión nueva: una carga en vuelo al montar pudo
    // dejar datos de la sesión anterior.
    vaciarCachesCliente();
    // 069 — Si el login lo pidió el OAuth del MCP, se vuelve a su pantalla de
    // consentimiento (solo rutas propias de `/oauth/`: no es un redireccionador).
    const next = siguienteSeguro(new URLSearchParams(window.location.search).get("next") ?? undefined);
    if (next) {
      window.location.assign(next);
      return;
    }
    // A la raíz, no a la Bandeja: ahí se decide si toca la guía de inicio
    // (#86) o la Bandeja de siempre.
    router.push("/");
    router.refresh();
  }

  return (
    // `tarjeta` (no solo Card): es lo que pinta --contorno-tarjeta (Alto contraste).
    // `tarjeta-login` quita el borde propio de Card solo en Alto contraste (globals.css).
    // Las clases de Card que chocan con el radio y la sombra de `tarjeta` se
    // sustituyen aquí (cn las resuelve a la última).
    <Card className="tarjeta tarjeta-login rounded-[var(--radio-tarjeta)] border-border shadow-[var(--sombra-tarjeta)]">
      <div className="px-6 pb-7 pt-8 sm:px-8 sm:pb-9 sm:pt-10">
        <h2 className="mb-6 text-[24px] font-bold leading-tight tracking-[-0.02em]">
          Iniciar sesión
        </h2>
        <form onSubmit={onSubmit} noValidate className="grid gap-5">
          <div className="grid gap-1.5">
            <Label htmlFor="email" className="text-sm font-semibold">
              Correo
            </Label>
            <div className="relative">
              <Mail className={ICONO_CAMPO} strokeWidth={2} aria-hidden="true" />
              <Input
                ref={emailRef}
                id="email"
                type="email"
                autoComplete="email"
                required
                placeholder="tu@negocio.com"
                value={email}
                className={`${CAMPO} aria-[invalid=true]:border-destructive`}
                aria-invalid={erroresCampo.email || error ? true : undefined}
                aria-describedby={
                  erroresCampo.email ? EMAIL_ERROR_ID : error ? ERROR_ID : undefined
                }
                onChange={(e) => {
                  setEmail(e.target.value);
                  setErroresCampo((prev) => ({ ...prev, email: undefined }));
                }}
              />
            </div>
            {erroresCampo.email && (
              <p id={EMAIL_ERROR_ID} className="text-sm text-destructive">
                {erroresCampo.email}
              </p>
            )}
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="password" className="text-sm font-semibold">
              Contraseña
            </Label>
            <div className="relative">
              <Lock className={ICONO_CAMPO} strokeWidth={2} aria-hidden="true" />
              <PasswordInput
                ref={passwordRef}
                id="password"
                autoComplete="current-password"
                required
                value={password}
                className={`${CAMPO} aria-[invalid=true]:border-destructive`}
                aria-invalid={erroresCampo.password || error ? true : undefined}
                aria-describedby={
                  erroresCampo.password ? PASSWORD_ERROR_ID : error ? ERROR_ID : undefined
                }
                onChange={(e) => {
                  setPassword(e.target.value);
                  setErroresCampo((prev) => ({ ...prev, password: undefined }));
                }}
              />
            </div>
            {erroresCampo.password && (
              <p id={PASSWORD_ERROR_ID} className="text-sm text-destructive">
                {erroresCampo.password}
              </p>
            )}
          </div>
          {error && (
            <p
              id={ERROR_ID}
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-danger-soft bg-danger-tint px-3.5 py-3 text-sm font-semibold leading-snug text-danger-text"
            >
              <CircleAlert className="mt-px h-[18px] w-[18px] shrink-0" strokeWidth={2} aria-hidden="true" />
              <span>{error}</span>
            </p>
          )}
          <Button type="submit" className="h-12 w-full rounded-xl text-base font-bold" disabled={loading}>
            {loading ? "Entrando…" : "Entrar"}
          </Button>
          <div className="flex items-center gap-3 text-sm font-medium leading-none text-text-3" aria-hidden="true">
            <span className="h-px flex-1 bg-border" />
            <span>o</span>
            <span className="h-px flex-1 bg-border" />
          </div>
          <p className="m-0 text-center text-sm text-text-2">
            ¿Primera vez aquí?{" "}
            <Link
              href="/register"
              className="inline-flex min-h-11 items-center rounded-lg px-1.5 font-bold text-brand-text hover:underline"
            >
              Crear la cuenta inicial
            </Link>
          </p>
        </form>
      </div>
    </Card>
  );
}
