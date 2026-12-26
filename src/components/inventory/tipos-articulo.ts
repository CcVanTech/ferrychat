/** Un artículo tal como lo devuelve `GET /api/inventory` (campos de 080 + categoría, foto y apariencia de 081). */
export type Articulo = {
  id: string; sku: string; name: string; unit: string; priceMinor: number;
  taxRateBps: number | null; stock: number; minimumStock: number; active: boolean;
  updatedAt: string;
  /** 115 — costo unitario opcional; solo llega si quien consulta puede verlo. `null` = sin costo registrado. */
  costMinor?: number | null;
  description?: string | null;
  restockDate?: string | null;
  /** 081 — categoría, vista previa y foto. */
  categoryId?: string | null;
  familyId?: string | null;
  category?: { id: string; name: string; icon: string | null; active: boolean } | null;
  imageAssetId?: string | null;
  imageUrl?: string | null;
  /** 081 (F3b) — apariencia propia: ícono (NULL = el de la categoría), ajuste de la foto y fondo. */
  icon?: string | null;
  imageFit?: string | null;
  imageBg?: string | null;
  /** 094 — códigos activos/vigentes con cupo que cubren el artículo (informativo; no aplica nada). */
  promoCodes?: string[];
  /** 117 — estado de autorización de precio; solo llega a quien puede autorizar. */
  priceAuthorization?: {
    requerida: boolean; vigente: boolean; referencia: string | null;
    motivo?: string | null; autorizadaEn?: string | null;
  };
};
