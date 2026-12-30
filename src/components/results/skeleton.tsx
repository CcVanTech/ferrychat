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
    <SkeletonRegion texto="Cargando lo que hay que atender hoy" className="space-y-1.5">
      <Hueso className="h-4 w-28" />
      {[0, 1, 2].map((i) => <Hueso key={i} className="h-12 w-full rounded-xl" />)}
    </SkeletonRegion>
  );
}

export function PedidosSkeleton() {
  return (
    <SkeletonRegion texto="Cargando pedidos y cobros" className="space-y-4">
      <div className="grid gap-3 md:grid-cols-3">
        {[0, 1, 2].map((i) => <Hueso key={i} className="h-[132px] rounded-2xl sm:h-[142px]" />)}
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.85fr)_minmax(0,1fr)]">
        <Hueso className="h-[344px] rounded-2xl" />
        <Hueso className="h-[344px] rounded-2xl" />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Hueso className="h-[300px] rounded-2xl" />
        <Hueso className="h-[300px] rounded-2xl" />
      </div>
    </SkeletonRegion>
  );
}

export function VentasSkeleton({ conPedidos = false }: { conPedidos?: boolean }) {
  return (
    <Marco etiqueta="Cargando Pipeline">
      <Hueso className="h-5 w-24" />
      <div className="mt-4 grid gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <Hueso key={i} className="h-12 lg:h-24" />)}
      </div>
      <Hueso className="mt-4 h-11 w-full" />
      {!conPedidos && <Hueso className="mt-4 h-[450px] w-full" />}
    </Marco>
  );
}

export function OrigenSkeleton() {
  return (
    <SkeletonRegion texto="Cargando de dónde llegan" className="border-y py-3">
      <Hueso className="h-5 w-64 max-w-full" />
    </SkeletonRegion>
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
