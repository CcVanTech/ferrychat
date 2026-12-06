const ON_VALUES = new Set(["on", "1", "true", "si", "sí", "yes"]);

export function pedidosEnabled(): boolean {
  return ON_VALUES.has((process.env.PEDIDOS ?? "").trim().toLowerCase());
}

export function pedidosDisabledResponse(): Response {
  return new Response(null, { status: 404 });
}
