import { useId, useState } from "react";
import { ChevronDown, X } from "lucide-react";
import type { EntradaMenu, MenuDePersona } from "@/lib/equipo-vista";
import { SETTINGS_ITEM } from "@/lib/nav";
import { cn } from "@/lib/utils";

/** 123 — La X de lo que no verá, con su texto para lector de pantalla. */
function Oculta() {
  return (
    <>
      <span className="sr-only">. No lo verá</span>
      <X aria-hidden strokeWidth={2.75} className="ml-auto h-4 w-4 shrink-0 text-danger-text" />
    </>
  );
}

function Fila({ entrada }: { entrada: EntradaMenu }) {
  const Icono = entrada.icon;
  return (
    <li className={cn("flex min-h-[34px] items-center gap-2.5 pl-2.5 pr-[13px] text-[13.5px]", entrada.visible ? "font-semibold text-text-2" : "text-text-3")}>
      <Icono aria-hidden className="h-4 w-4 shrink-0" />
      <span className="min-w-0 truncate">{entrada.label}</span>
      {!entrada.visible && <Oculta />}
    </li>
  );
}

function Ajustes({ secciones }: { secciones: MenuDePersona["ajustes"] }) {
  const [abierto, setAbierto] = useState(false);
  const id = useId();
  const links = secciones.flatMap((s) => s.links);
  const Icono = SETTINGS_ITEM.icon;
  return (
    <li>
      <button
        type="button"
        aria-expanded={abierto}
        aria-controls={id}
        onClick={() => setAbierto(!abierto)}
        className="flex min-h-11 w-full items-center gap-2.5 rounded-sm pl-2.5 pr-[13px] text-left text-[13.5px] font-semibold text-text-2 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-[34px]"
      >
        <Icono aria-hidden className="h-4 w-4 shrink-0" />
        <span>{SETTINGS_ITEM.label}</span>
        <span className="ml-auto text-xs tabular-nums text-text-3">
          {links.filter((l) => l.visible).length} de {links.length}
        </span>
        <ChevronDown aria-hidden className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", abierto && "rotate-180")} />
      </button>
      <div id={id} hidden={!abierto}>
        {secciones.map((s) => (
          <div key={s.titulo}>
            <p className="kicker mt-2.5 pl-9">{s.titulo}</p>
            <ul>
              {s.links.map((l) => (
                <li key={l.href} className={cn("flex min-h-[30px] items-center gap-2.5 pl-9 pr-[13px] text-[13px]", l.visible ? "font-semibold text-text-2" : "text-text-3")}>
                  <span className="min-w-0 truncate">{l.label}</span>
                  {!l.visible && <Oculta />}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </li>
  );
}

/** 123 — El menú que verá una persona (o quien tenga un perfil), como la barra lateral. */
export function VistaMenu({ menu }: { menu: MenuDePersona }) {
  return (
    <div className="space-y-1">
      {menu.grupos.map((g) => (
        <div key={g.titulo}>
          <p className="kicker mt-2.5 px-2.5">{g.titulo}</p>
          <ul>
            {g.entradas.map((e) =>
              e.href === SETTINGS_ITEM.href
                ? <Ajustes key={e.href} secciones={menu.ajustes} />
                : <Fila key={e.href} entrada={e} />
            )}
          </ul>
        </div>
      ))}
    </div>
  );
}
