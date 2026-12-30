"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  CalendarDays,
  CircleUser,
  ClipboardList,
  MessageSquareText,
  MessagesSquare,
  Plug,
  Sparkles,
  Store,
  type LucideIcon,
} from "lucide-react";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { settingsSections } from "@/lib/nav";
import type { Permiso } from "@/lib/permisos/catalogo";

/** Icono de cada grupo, por título. Un título sin entrada se pinta sin icono. */
export const ICONOS_DE_GRUPO: Readonly<Record<string, LucideIcon | undefined>> = {
  Canales: MessagesSquare,
  Agente: Sparkles,
  Agenda: CalendarDays,
  "Mi negocio": Store,
  Mensajes: MessageSquareText,
  Pedidos: ClipboardList,
  Integraciones: Plug,
  "Mi cuenta": CircleUser,
};

/**
 * Los 4 px + 14 del icono + 6 de separación suman los 24 px de sangría de las
 * subopciones (`sm:pl-6`): sus textos quedan alineados con el del título.
 */
export function TituloDeGrupo({ title }: { title: string }) {
  const Icono = ICONOS_DE_GRUPO[title];
  return (
    <span className={cn("kicker mb-1 flex items-center pr-3", Icono ? "gap-1.5 pl-1" : "pl-6")}>
      {Icono && <Icono className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} aria-hidden />}
      {title}
    </span>
  );
}

/**
 * #87 — Ajustes en grupos. Qué enlaces existen lo decide el servidor y baja por
 * prop: este es un componente de cliente y no puede leer variables de entorno.
 *
 * Por debajo de `sm` los grupos son un selector, para que el menú no empuje el
 * contenido.
 */
export function SettingsNav({
  agenda = false,
  atribucion = false,
  instagram = false,
  messenger = false,
  tiktok = false,
  api = false,
  misApps = false,
  pagos = false,
  envios = false,
  role = null,
  agente = false,
  activarAgente = false,
  permisos,
}: {
  agenda?: boolean;
  atribucion?: boolean;
  instagram?: boolean;
  messenger?: boolean;
  tiktok?: boolean;
  api?: boolean;
  /** 143 — Apps conectadas propias. */
  misApps?: boolean;
  pagos?: boolean;
  envios?: boolean;
  role?: string | null;
  /** 2.2 — Módulo de agente de IA activado para esta organización. */
  agente?: boolean;
  /** 2.2 — Habilitado sin activar y quien mira es el responsable. */
  activarAgente?: boolean;
  permisos?: readonly Permiso[];
}) {
  const pathname = usePathname();
  const sections = settingsSections({ agenda, atribucion, instagram, messenger, tiktok, api, misApps, pagos, envios, role, agente, activarAgente, permisos });
  const router = useRouter();
  const actual = sections.flatMap((s) => s.links).find((l) => pathname.startsWith(l.href))?.href ?? "";
  return (
    <nav
      aria-label="Ajustes"
      className="shrink-0 border-b px-3 py-2 sm:flex sm:w-48 sm:flex-col sm:gap-2.5 sm:overflow-y-auto sm:border-b-0 sm:border-r sm:p-3"
    >
      <div className="sm:hidden">
        <Select aria-label="Sección de Configuración" value={actual} onChange={(e) => router.push(e.target.value)}>
          {!actual && <option value="" disabled>Elige una sección</option>}
          {sections.map((section) => (
            <optgroup key={section.title} label={section.title}>
              {section.links.map((l) => (
                <option key={l.href} value={l.href}>{l.label}</option>
              ))}
            </optgroup>
          ))}
        </Select>
      </div>
      {sections.map((section) => (
        <div key={section.title} className="hidden shrink-0 flex-col gap-0.5 sm:flex">
          <TituloDeGrupo title={section.title} />
          {section.links.map((t) => {
            const active = pathname.startsWith(t.href);
            return (
              <Link
                key={t.href}
                href={t.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "block shrink-0 whitespace-nowrap rounded-sm px-3 py-2 sm:py-1.5 sm:pl-6 text-[13.5px] font-semibold transition-colors",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active
                    ? "bg-brand-tint text-brand-text"
                    : "text-text-2 hover:bg-accent hover:text-foreground"
                )}
              >
                {t.label}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
