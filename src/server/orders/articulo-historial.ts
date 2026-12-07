/**
 * Decisión pura sobre el borrado de un artículo. Un artículo con movimientos de
 * inventario o con líneas de pedido no se borra en duro: las FK son `restrict`
 * y el historial es la trazabilidad. En ese caso se desactiva.
 */
export function tieneHistorial(conteo: { movimientos: boolean; lineas: boolean }): boolean {
  return conteo.movimientos || conteo.lineas;
}
