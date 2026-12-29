"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import type { Branding } from "@/lib/branding";
import type { Apariencia } from "@/lib/temas";
import type { NavegacionEscritorio } from "@/lib/nav-escritorio";
import type { ResolvedCommit } from "@/lib/version";
import { AppNav } from "@/components/app-nav";
import { useCambiosDeNavegacionEscritorio } from "@/components/nav-escritorio";
import { BrandLogo } from "@/components/brand-mark";
import { cn } from "@/lib/utils";
import { BandaSinConexion } from "@/components/banda-sin-conexion";
import { AtajosGlobales } from "@/components/atajos-globales";
import { AvisoEsperando } from "@/components/esperando/aviso-esperando";
import type { AvisoEsperandoDto } from "@/lib/esperando";
import type { Permiso } from "@/lib/permisos/catalogo";

/**
 * Cascarón de la app en dos modos:
 *
 * - Escritorio (lg+): el panel lateral es una columna fija, como siempre; o
 *   una barra superior si la persona eligió esa opción en Ajustes → Apariencia
 *   (preferencia local, prototipo A/B; por defecto, lateral).
 * - Móvil/tableta: el lateral sale de la izquierda como cajón sobre un velo,
 *   y arriba queda una barra azul marino con el hamburguesa y la marca. El
 *   cajón se cierra solo al navegar (el `pathname` cambia) y con Escape. Esto
 *   no cambia aunque la barra superior esté guardada: por debajo de `lg` el
 *   menú siempre es el cajón vertical.
 *
 * La altura usa `100dvh` (no `100vh`) porque en el navegador móvil la barra de
 * direcciones se encoge al hacer scroll: con `vh` el compositor de la Bandeja
 * queda debajo del borde visible.
 */
export function AppShell({
  branding,
  userName,
  role,
  permisos,
  apariencia,
  navEscritorio = "lateral",
  commit,
  agenda = false,
  pedidos = false,
  campanas = false,
  agente = false,
  kicker,
  aviso = null,
  esperando = null,
  children,
}: {
  branding: Branding;
  userName: string;
  role: string;
  permisos?: readonly Permiso[];
  apariencia: Apariencia;
  /**
   * Prototipo A/B — Navegación global en escritorio: lateral (por defecto) o
   * barra superior. Es una preferencia local de la persona (cookie); en móvil
   * y tableta siempre manda el cajón vertical.
   */
  navEscritorio?: NavegacionEscritorio;
  /** Commit resuelto en el servidor, con su procedencia (ver `resolveCommit`). */
  commit?: ResolvedCommit;
  /** 015 — ¿esta instancia tiene agenda? Lo decide el servidor. */
  agenda?: boolean;
  pedidos?: boolean;
  /** Campañas simuladas: la bandera de mocks se resuelve en el servidor. */
  campanas?: boolean;
  /** 2.2 — El módulo de agente de IA está activado (política de servidor). */
  agente?: boolean;
  /** 028 — La etiqueta bajo el logo (`navKicker`). */
  kicker?: string;
  /**
   * Franja de aviso por encima de TODA la aplicación (#85).
   *
   * Va aquí y no dentro de una pantalla porque lo que anuncia no es de una
   * pantalla: es que el agente no puede contestar. Quien tiene ese problema
   * no está mirando Ajustes, está mirando su bandeja y preguntándose por qué
   * no responde nadie.
   */
  aviso?: React.ReactNode;
  /**
   * 077 — Quién mira y qué eligió ver de «Esperando» (cintillo, aviso,
   * sonido). Con null no se pinta ni el cintillo ni el aviso.
   */
  esperando?: ({ userId: string } & AvisoEsperandoDto) | null;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const esBandeja = pathname === "/inbox" || pathname.startsWith("/inbox/");
  const [navOpen, setNavOpen] = useState(false);
  // La preferencia se guarda en cookie y el layout la lee en el servidor; este
  // estado la mantiene viva al cambiarla en Ajustes → Apariencia sin recargar.
  const [navModo, setNavModo] = useState<NavegacionEscritorio>(navEscritorio);
  useEffect(() => setNavModo(navEscritorio), [navEscritorio]);
  useCambiosDeNavegacionEscritorio((valor) =>
    setNavModo(valor === "superior" ? "superior" : "lateral")
  );

  // Navegar = cerrar el cajón. Sin esto, tocar "Pipeline" deja el velo encima
  // de la pantalla recién cargada.
  useEffect(() => {
    setNavOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!navOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setNavOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navOpen]);

  return (
    // 061 · D1 — El marco: en escritorio la app son tarjetas separadas sobre
    // un fondo suave; en el teléfono la pantalla entera es la tarjeta.
    <div
      className={cn(
        "app-marco app-escala flex overflow-hidden lg:gap-[var(--hueco)] lg:p-[var(--hueco)]",
        // Con barra superior el escritorio pasa a columna (barra arriba,
        // contenido abajo). En móvil/tableta sigue igual: el cajón es fijo.
        navModo === "superior" && "lg:flex-col"
      )}
    >
      {navOpen && (
        <button
          aria-label="Cerrar el menú"
          tabIndex={-1}
          onClick={() => setNavOpen(false)}
          className="fixed inset-0 z-40 bg-overlay lg:hidden"
        />
      )}

      <AppNav
        branding={branding}
        commit={commit}
        userName={userName}
        role={role}
        permisos={permisos}
        apariencia={apariencia}
        agenda={agenda}
        pedidos={pedidos}
        campanas={campanas}
        agente={agente}
        kicker={kicker}
        open={navOpen}
        onClose={() => setNavOpen(false)}
        modo={navModo}
      />

      {/* `min-h-0` es el contrato del flex item en columna (barra superior):
          sin él, `min-height:auto` deja que esta columna crezca a la altura
          del contenido, `main` deja de tener tope y el `overflow-hidden` del
          marco recorta el scroll interno. En fila (móvil/lateral) no cambia
          nada: la altura ya la fija el marco. */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-background lg:gap-[var(--hueco)] lg:bg-transparent">
        <header className="flex h-12 shrink-0 items-center gap-1.5 border-b bg-background px-2 text-foreground lg:hidden">
          <button
            onClick={() => setNavOpen(true)}
            aria-label="Abrir el menú"
            aria-expanded={navOpen}
            className="rounded-md p-2 text-text-2 hover:bg-accent hover:text-foreground max-sm:grid max-sm:h-11 max-sm:w-11 max-sm:place-items-center"
          >
            <Menu className="h-5 w-5" strokeWidth={1.8} />
          </button>
          <BrandLogo branding={branding} className="min-w-0" />
        </header>

        {aviso}
        {/* 077 — Clientes que esperan a una persona, desde cualquier pantalla. */}
        {esperando && (
          <AvisoEsperando
            userId={esperando.userId}
            inicial={{ modo: esperando.modo, sonido: esperando.sonido }}
          />
        )}
        {/* 056 — El tiempo real caído se ve desde cualquier pantalla. */}
        <BandaSinConexion />
        {/* 055 — Ctrl+K y «?» desde cualquier pantalla. */}
        <AtajosGlobales agenda={agenda} pedidos={pedidos} campanas={campanas} agente={agente} role={role} permisos={permisos} />

        {/* 120 — Fila flexible: el contenido y la ranura del panel de detalle
            (CajonDetalle) como tarjetas hermanas; la ranura mide y anima su
            ancho con --cajon-ancho, y el contenido se estrecha solo. En
            móvil la ranura es fija y no altera este flujo. */}
        <div className="flex min-h-0 min-w-0 flex-1">
          {/* La Bandeja trae sus propias tarjetas (lista, hilo, panel); el resto
              de las pantallas vive en una sola. */}
          <main
            className={cn(
              "min-h-0 min-w-0 flex-1 overflow-hidden bg-background",
              esBandeja ? "lg:bg-transparent" : "lg:tarjeta"
            )}
          >
            {children}
          </main>
          <div data-cajon-ranura aria-live="off" />
        </div>
      </div>
    </div>
  );
}
