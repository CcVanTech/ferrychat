import { Columns3, Inbox, Package, Sparkles } from "lucide-react";
import { agenteAnunciable } from "@/server/agent/publico";
import { pedidosEnabled } from "@/server/orders/flag";
import { isVoceroName } from "@/lib/brand";
import { DEFAULT_BRANDING } from "@/lib/branding";
import { getBranding } from "@/server/branding";
import { BrandLogo } from "@/components/brand-mark";
import { ThemeToggle } from "@/components/theme-toggle";
import { aparienciaActual } from "@/server/apariencia";
import { APARIENCIA_POR_DEFECTO } from "@/lib/temas";
import {
  columnaDeAcceso,
  titularDeAcceso,
  type IconoBeneficio,
} from "@/lib/auth/copy-acceso";

const ICONO_BENEFICIO: Record<IconoBeneficio, typeof Inbox> = {
  bandeja: Inbox,
  pipeline: Columns3,
  agente: Sparkles,
  pedidos: Package,
};

/**
 * Pantalla de entrada compartida (entrar, crear la cuenta inicial, consentir
 * un MCP): papel frío, rejilla difuminada y dos resplandores detrás.
 *
 * Desde 1024 px hay dos columnas: la de marca (logo, titular y tres beneficios)
 * y la del formulario. Por debajo, la columna de marca se oculta y el logo va
 * arriba de la tarjeta. El sol y la luna van arriba a la derecha: entrar también
 * se hace de noche. La apariencia sale de la misma función que el layout raíz,
 * así que el primer pintado ya trae el tema bueno.
 */
export default async function AuthLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const branding = await getBranding().catch(() => DEFAULT_BRANDING);
  const { apariencia } = await aparienciaActual().catch(() => ({
    apariencia: APARIENCIA_POR_DEFECTO,
  }));
  const agente = await agenteAnunciable();
  const titular = titularDeAcceso(isVoceroName(branding.name), agente);
  const { subtitulo, beneficios } = columnaDeAcceso({ agente, pedidos: pedidosEnabled() });

  return (
    <main className="relative min-h-screen overflow-hidden bg-subtle">
      <div className="brand-grid absolute inset-0" aria-hidden />
      <div className="brand-glow brand-glow-a" aria-hidden />
      <div className="brand-glow brand-glow-b" aria-hidden />
      <ThemeToggle
        initial={apariencia}
        className="absolute right-4 top-4 z-10 flex h-11 w-11 items-center justify-center rounded-xl border border-border-strong bg-background text-text-2 hover:bg-accent hover:text-foreground"
      />

      <div className="relative z-[1] mx-auto grid min-h-screen w-full items-center gap-8 px-4 pb-10 pt-16 sm:px-6 lg:max-w-[1680px] lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:gap-16 lg:px-16 lg:py-12 2xl:px-20 2xl:py-20">
        <section aria-labelledby="titular-acceso" className="hidden lg:block">
          <BrandLogo branding={branding} size="xl" />
          <h1
            id="titular-acceso"
            className="mt-12 max-w-[16ch] text-[clamp(44px,4.6vw,80px)] font-bold leading-[1.06] tracking-[-0.035em]"
          >
            {titular.base}
            <span
              className="bg-clip-text font-serif text-[1.12em] font-normal tracking-[-0.01em] text-transparent"
              style={{
                backgroundImage:
                  "linear-gradient(92deg, var(--accent) 12%, var(--marca-cian) 88%)",
              }}
            >
              {titular.acento}
            </span>
          </h1>
          <p className="mt-6 max-w-[48ch] text-[18px] leading-relaxed text-text-2">
            {subtitulo}
          </p>
          <ul className="mt-12 grid max-w-[40rem] gap-8">
            {beneficios.map((b) => {
              const Icono = ICONO_BENEFICIO[b.icono];
              return (
                <li key={b.icono} className="flex items-start gap-5">
                  <span
                    aria-hidden="true"
                    className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[16px] border border-brand-soft bg-brand-tint text-brand-text"
                  >
                    <Icono className="h-7 w-7" strokeWidth={2} />
                  </span>
                  <div>
                    <h2 className="mb-1 text-[18px] font-bold tracking-[-0.01em]">
                      {b.titulo}
                    </h2>
                    <p className="text-base leading-relaxed text-text-3">{b.texto}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        <div className="mx-auto w-full max-w-[480px] lg:mx-0 lg:justify-self-center">
          <h1 className="sr-only lg:hidden">{branding.name}</h1>
          <div className="mb-6 flex flex-col items-center gap-3 text-center lg:hidden">
            <BrandLogo branding={branding} size="lg" />
          </div>
          {children}
        </div>
      </div>
    </main>
  );
}
