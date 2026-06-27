/**
 * Utilidades de temporización: delays entre requests y backoff
 * exponencial con jitter para reintentos ante errores 429.
 */

/** Espera `ms` milisegundos. */
export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Calcula el tiempo de espera para el intento N de un backoff exponencial.
 *
 * Fórmula: base * 2^(intento - 1), con un techo máximo y jitter aleatorio
 * (+/- 20%) para evitar que múltiples descargas sincronizadas reintenten
 * exactamente al mismo tiempo (efecto "thundering herd").
 *
 * @param intento Número de intento, empezando en 1.
 * @param baseMs Tiempo base en milisegundos (por defecto 1000ms).
 * @param maxMs Techo máximo de espera (por defecto 60s).
 */
export function calcularBackoff(
  intento: number,
  baseMs = 1000,
  maxMs = 60_000
): number {
  const exponencial = baseMs * Math.pow(2, intento - 1);
  const tope = Math.min(exponencial, maxMs);
  const jitter = tope * (0.8 + Math.random() * 0.4); // entre 80% y 120%
  return Math.round(jitter);
}

/**
 * Si el servidor manda el header `Retry-After` (en segundos o fecha HTTP),
 * lo respeta en lugar de calcular nuestro propio backoff. Es buena práctica
 * de "buen ciudadano" al scrapear: el servidor sabe mejor cuánto esperar.
 */
export function parsearRetryAfter(headerValue?: string): number | null {
  if (!headerValue) return null;

  const comoSegundos = Number(headerValue);
  if (!Number.isNaN(comoSegundos)) {
    return comoSegundos * 1000;
  }

  const comoFecha = Date.parse(headerValue);
  if (!Number.isNaN(comoFecha)) {
    const diff = comoFecha - Date.now();
    return diff > 0 ? diff : 0;
  }

  return null;
}
