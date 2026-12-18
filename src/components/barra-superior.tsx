"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronDown, LogOut, Settings } from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import type { Branding } from "@/lib/branding";
import { barraNav, isNavActive, SETTINGS_ITEM, type NavGroup, type NavItem } from "@/lib/nav";
import type { Apariencia } from "@/lib/temas";
import { cn, initials } from "@/lib/utils";

/**
 * Barra superior del escritorio, como la de la demo de FERRYCHAT: la marca, los destinos de
 * cada día como pestañas y «Más» con el resto. Ajustes es el engranaje, junto
 * a la cuenta. Solo se ve desde `lg`; en teléfono sigue el cajón lateral.
 */
import { MenuSaldos } from "./menu-saldos";
import { AlertasStock } from "./alertas-stock";

export function BarraSuperior({
  branding,
  groups,
  pathname,
  unread,
  userName,
  role,
  apariencia,
  campana,
  version,
  versionTitulo,
  onSalir,
}: {
  branding: Branding;
  groups: NavGroup[];
  pathname: string;
  unread: number; // chats con algo sin leer
  userName: string;
  role: string;
  apariencia: Apariencia;
  campana: React.ReactNode;
  version: React.ReactNode;
  versionTitulo: string;
  onSalir: () => void;
}) {
  const { principales, mas } = barraNav(groups);
  const masActivo = mas.some((i) => isNavActive(pathname, i.href));
  const ajustesActivo = isNavActive(pathname, SETTINGS_ITEM.href);

  return (
    <header className="hidden h-14 shrink-0 items-center gap-2 border-b bg-background px-4 text-foreground lg:flex">
      <span className="mr-3 shrink-0 text-[17px] font-extrabold uppercase tracking-tight text-brand-ink">{branding.name}</span>
      <nav aria-label="Secciones" className="flex min-w-0 flex-1 items-center gap-1">
        {principales.map((item) => (
          <Pestana key={item.href} item={item} activa={isNavActive(pathname, item.href)} unread={unread} />
        ))}
        {mas.length > 0 && <MenuMas items={mas} pathname={pathname} activo={masActivo} />}
      </nav>
      <div className="flex shrink-0 items-center gap-1">
        <MenuSaldos />
        <AlertasStock />
        {campana}
        <ThemeToggle initial={apariencia} />
        <Link
          href={SETTINGS_ITEM.href}
          aria-label="Ajustes"
          title="Ajustes"
          aria-current={ajustesActivo ? "page" : undefined}
          className={cn(
            "rounded-md border p-2 transition-colors hover:bg-accent hover:text-foreground",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            ajustesActivo ? "border-brand text-brand-ink" : "border-border-strong text-text-2"
          )}
        >
          <Settings className="h-4 w-4" strokeWidth={1.8} aria-hidden />
        </Link>
        <MenuCuenta
          userName={userName}
          role={role}
          version={version}
          versionTitulo={versionTitulo}
          onSalir={onSalir}
        />
      </div>
    </header>
  );
}

function Pestana({ item, activa, unread }: { item: NavItem; activa: boolean; unread: number }) {
  return (
    <Link
      href={item.href}
      aria-current={activa ? "page" : undefined}
      className={cn(
        "flex items-center gap-2 whitespace-nowrap rounded-md px-3 py-2 text-sm font-semibold transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        activa ? "bg-brand text-brand-fg" : "text-text-2 hover:bg-accent hover:text-foreground"
      )}
    >
      {item.label}
      {item.badge && unread > 0 && (
        <span className="flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-background px-1.5 text-xs font-bold text-brand-ink">
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </Link>
  );
}

/** Un menú que se cierra al hacer clic fuera o con Escape. */
function useMenu() {
  const [abierto, setAbierto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  // Al salir con Tab el menú se cierra solo.
  useEffect(() => {
    if (!abierto) return;
    const el = ref.current;
    const salir = (e: FocusEvent) => {
      if (e.relatedTarget && !el?.contains(e.relatedTarget as Node)) setAbierto(false);
    };
    el?.addEventListener("focusout", salir);
    return () => el?.removeEventListener("focusout", salir);
  }, [abierto]);
  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setAbierto(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAbierto(false);
    };
    document.addEventListener("mousedown", fuera);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", fuera);
      document.removeEventListener("keydown", escape);
    };
  }, [abierto]);
  return { abierto, setAbierto, ref };
}

function MenuMas({ items, pathname, activo }: { items: NavItem[]; pathname: string; activo: boolean }) {
  const { abierto, setAbierto, ref } = useMenu();
  // Navegar = cerrar.
  useEffect(() => setAbierto(false), [pathname, setAbierto]);
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setAbierto((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={abierto}
        className={cn(
          "flex items-center gap-1 whitespace-nowrap rounded-md border px-3 py-2 text-sm font-semibold transition-colors",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          activo || abierto
            ? "border-brand text-brand-ink"
            : "border-transparent text-text-2 hover:bg-accent hover:text-foreground"
        )}
      >
        Más
        <ChevronDown className="h-3.5 w-3.5" strokeWidth={2} aria-hidden />
      </button>
      {abierto && (
        <div
          role="menu"
          className="absolute left-0 top-full z-50 mt-2 w-56 rounded-lg border bg-popover p-1.5 shadow-pop"
        >
          <span className="kicker block px-2.5 pb-1 pt-1.5" aria-hidden>
            Más
          </span>
          {items.map((item) => {
            const activa = isNavActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                role="menuitem"
                aria-current={activa ? "page" : undefined}
                className={cn(
                  "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-semibold transition-colors",
                  activa ? "bg-brand-tint text-brand-text" : "text-foreground hover:bg-accent"
                )}
              >
                <item.icon className="h-4 w-4 shrink-0 text-text-3" strokeWidth={1.8} aria-hidden />
                {item.label}
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

function MenuCuenta({
  userName,
  role,
  version,
  versionTitulo,
  onSalir,
}: {
  userName: string;
  role: string;
  version: React.ReactNode;
  versionTitulo: string;
  onSalir: () => void;
}) {
  const { abierto, setAbierto, ref } = useMenu();
  return (
    <div ref={ref} className="relative ml-1">
      <button
        type="button"
        onClick={() => setAbierto((v) => !v)}
        aria-label="Tu cuenta"
        aria-expanded={abierto}
        aria-haspopup="dialog"
        className="flex h-9 w-9 items-center justify-center rounded-full bg-riel-activo text-xs font-bold text-riel-activo-texto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {initials(userName)}
      </button>
      {abierto && (
        <div className="absolute right-0 top-full z-50 mt-2 w-64 rounded-lg border bg-popover p-3 shadow-pop">
          <p className="truncate text-sm font-semibold">{userName}</p>
          <p className="truncate text-xs text-text-3">{role === "owner" ? "Propietario" : "Equipo"} · En línea</p>
          <button
            type="button"
            onClick={onSalir}
            className="mt-3 flex w-full items-center gap-2 rounded-md px-2 py-2 text-sm font-semibold text-text-2 hover:bg-accent hover:text-foreground"
          >
            <LogOut className="h-4 w-4" strokeWidth={1.7} aria-hidden />
            Cerrar sesión
          </button>
          <p className="mt-2 border-t pt-2 font-mono text-xs text-text-2" title={versionTitulo}>
            {version}
          </p>
        </div>
      )}
    </div>
  );
}
