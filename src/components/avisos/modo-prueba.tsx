/**
 * 087 — Franja fija y discreta «Modo de prueba». Solo existe con los mocks
 * activos (`isMockEnabled`: WA_MOCK_ENABLED y fuera de producción): en una
 * instalación real no se pinta y no hay nada que lo encienda.
 */
export function AvisoModoPrueba({ activo }: { activo: boolean }) {
  if (!activo) return null;
  return (
    <div role="note" data-modo-prueba className="border-b bg-subtle px-4 py-0.5 text-center text-[11px] font-medium text-text-2">
      Modo de prueba
    </div>
  );
}
