/** ¿Los envíos van a un simulador en esta PC y no a Meta? Solo sirve para avisarlo en pantalla. */
export function isSimulatedWhatsApp(): boolean {
  return /\/\/(localhost|127\.0\.0\.1)[:/]/.test(process.env.META_GRAPH_BASE_URL ?? "");
}
