import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";

/**
 * #14 — Huecos de la primera carga con el alto real de cada bloque, para que
 * cuando lleguen los datos la página no salte. `motion-safe`: con
 * `prefers-reduced-motion` el pulso se apaga.
 */
export function Hueso({ className }: { className?: string }) {
  return <Skeleton className={className} />;
}

function Marco({ children, etiqueta }: { children: React.ReactNode; etiqueta: string }) {
  return (
    <SkeletonRegion
      texto={etiqueta}
      className="rounded-2xl border border-border-strong bg-card p-4 sm:p-5"
    >
      {children}
    </SkeletonRegion>
  );
}

export function HoySkeleton() {
  return (
    <SkeletonRegion texto="Cargando lo que hay que atender hoy" className="py-2">
      <Hueso className="h-7 w-full max-w-md" />
    </SkeletonRegion>
  );
}

export function PedidosSkeleton() {
  return (
    <SkeletonRegion texto="Cargando pedidos y cobros">
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-2 sm:gap-3 xl:gap-3.5 xl:grid-cols-4">
        <Hueso className="col-span-full h-[120px] rounded-[18px] sm:col-span-1 sm:h-[140px]" />
        <Hueso className="col-span-full h-[120px] rounded-[18px] sm:col-span-1 sm:h-[140px]" />
        <Hueso className="h-[120px] rounded-[18px] sm:h-[140px]" />
        <Hueso className="h-[120px] rounded-[18px] sm:h-[140px]" />
      </div>
    </SkeletonRegion>
  );
}

export function VentasSkeleton({ conPedidos = false }: { conPedidos?: boolean }) {
  if (conPedidos) {
    return (
      <div className="space-y-3">
        <SkeletonRegion texto="Cargando pipeline" className="space-y-2.5">
          <Hueso className="h-5 w-24" />
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3 xl:gap-3.5 xl:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <Hueso key={i} className="h-[116px] rounded-[18px]" />
            ))}
          </div>
        </SkeletonRegion>
        <Marco etiqueta="Cargando la gráfica">
          <Hueso className="h-5 w-56" />
          <Hueso className="mt-4 h-[212px] w-full sm:h-[248px]" />
        </Marco>
        <Marco etiqueta="Cargando el embudo">
          <Hueso className="h-5 w-72" />
          <div className="mt-4 space-y-3">
            {[0, 1, 2, 3].map((i) => (
              <Hueso key={i} className="h-9 w-full" />
            ))}
          </div>
          <Hueso className="mt-5 h-7 w-full max-w-lg" />
        </Marco>
      </div>
    );
  }
  return (
    <Marco etiqueta="Cargando ventas y embudo">
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3 xl:gap-3.5 xl:grid-cols-[1.35fr_1fr_1fr_1fr]">
        <Hueso className="h-[120px] rounded-[18px] sm:h-[140px] sm:col-span-2 xl:col-span-1" />
        <Hueso className="h-[120px] rounded-[18px] sm:h-[140px]" />
        <Hueso className="h-[120px] rounded-[18px] sm:h-[140px]" />
        <Hueso className="h-[120px] rounded-[18px] sm:h-[140px]" />
      </div>
      <div className="mt-6">
        <Hueso className="h-5 w-56" />
        <Hueso className="mt-4 h-[212px] w-full sm:h-[248px]" />
      </div>
      <div className="mt-6">
        <Hueso className="h-5 w-72" />
        <div className="mt-4 space-y-3">
          {[0, 1, 2, 3].map((i) => (
            <Hueso key={i} className="h-9 w-full" />
          ))}
        </div>
        <Hueso className="mt-5 h-7 w-full max-w-lg" />
      </div>
    </Marco>
  );
}

export function OrigenSkeleton() {
  return (
    <Marco etiqueta="Cargando de dónde llegan">
      <Hueso className="h-5 w-44" />
      <Hueso className="mt-2 h-3.5 w-72 max-w-full" />
      <div className="mt-5 space-y-3">
        <Hueso className="h-6 w-full" />
        {[0, 1, 2, 3, 4].map((i) => (
          <Hueso key={i} className="h-10 w-full" />
        ))}
      </div>
    </Marco>
  );
}

export function AgenteSkeleton() {
  return (
    <Marco etiqueta="Cargando el trabajo del agente">
      <Hueso className="h-5 w-36" />
      <div className="mt-4 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Hueso key={i} className="h-[84px]" />
        ))}
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Hueso className="h-32 w-full" />
        <Hueso className="h-32 w-full" />
      </div>
    </Marco>
  );
}
