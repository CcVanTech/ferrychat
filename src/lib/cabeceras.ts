/**
 * Cabeceras de seguridad de todas las respuestas (las aplica `next.config.ts`).
 *
 * La CSP es parcial a propósito: una `script-src` exige nonces para los
 * scripts en línea de Next y los del SDK de Meta. Aquí va lo que no rompe nada.
 */
const BASE = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  // Micrófono (notas de voz), cámara y ubicación solo para la propia app.
  { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(self), payment=(), usb=()" },
];

const CSP = "frame-ancestors 'self'; base-uri 'self'; object-src 'none'";

export const CABECERAS_DE_SEGURIDAD = [
  { source: "/:path*", headers: BASE },
  // Adjuntos y favicon ya mandan su propia CSP, más estricta: no se pisa.
  {
    source: "/((?!oauth/authorize|api/media/|api/branding/).*)",
    headers: [{ key: "Content-Security-Policy", value: `${CSP}; form-action 'self'` }],
  },
  // El consentimiento OAuth redirige, desde su formulario, a la app que pide
  // acceso (https, loopback o un esquema propio): ahí no cabe `form-action`.
  { source: "/oauth/authorize", headers: [{ key: "Content-Security-Policy", value: CSP }] },
];

/** Seis meses; sin `includeSubDomains` ni `preload`. */
export const HSTS = "max-age=15552000";

/** HSTS solo tiene sentido si la instancia se publica por HTTPS. */
export function usaHttps(appBaseUrl: string | undefined): boolean {
  return appBaseUrl?.trim().toLowerCase().startsWith("https://") ?? false;
}
