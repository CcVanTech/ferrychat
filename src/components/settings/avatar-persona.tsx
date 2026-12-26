import { CLASE_TONO, type TonoPerfil } from "@/lib/equipo-vista";
import { cn, initials } from "@/lib/utils";

export function AvatarPersona({ nombre, tono, pequeno = false }: { nombre: string; tono: TonoPerfil; pequeno?: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full border font-semibold",
        pequeno ? "h-7 w-7 text-[10px]" : "h-9 w-9 text-xs",
        CLASE_TONO[tono]
      )}
    >
      {initials(nombre)}
    </span>
  );
}
