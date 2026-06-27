/**
 * Servicio de descarga de PDFs.
 *
 * Responsabilidades:
 *  - Descargar el PDF de cada resolución a disco con un nombre descriptivo.
 *  - Detectar errores 429 (Too Many Requests) y reintentar con backoff
 *    exponencial, respetando el header `Retry-After` si el servidor lo envía.
 *  - Si una descarga falla definitivamente (agotados los reintentos),
 *    NO detener el scraper: se registra el fallo y se continúa con el
 *    siguiente documento.
 */
import { AxiosInstance } from "axios";
import * as fs from "fs";
import * as path from "path";
import { Resolucion, DescargaResultado } from "../types";
import { Logger } from "../utils/logger";
import { sleep, calcularBackoff, parsearRetryAfter } from "../utils/timing";

function sanitizarNombreArchivo(texto: string): string {
  return texto
    .replace(/[/\\?%*:|"<>]/g, "-")
    .replace(/\s+/g, "_")
    .slice(0, 120);
}

function construirNombreArchivo(resolucion: Resolucion): string {
  const recurso = sanitizarNombreArchivo(resolucion.recurso || "Resolucion");
  const expediente = sanitizarNombreArchivo(
    resolucion.nroExpediente || "sin-expediente"
  );
  const uuidCorto = resolucion.uuid.slice(0, 8) || "sinuuid";
  return `${recurso}_${expediente}_${uuidCorto}.pdf`;
}

export interface DescargarPdfOpciones {
  maxRetries: number;
  backoffBaseMs: number;
  delayMs: number;
}

/**
 * Descarga un único PDF, con reintentos ante 429 y backoff exponencial.
 * Devuelve un `DescargaResultado` con el detalle del intento, exitoso o no.
 */
export async function descargarPdf(
  client: AxiosInstance,
  resolucion: Resolucion,
  outputDir: string,
  opciones: DescargarPdfOpciones,
  logger: Logger
): Promise<DescargaResultado> {
  const nombreArchivo = construirNombreArchivo(resolucion);
  const rutaCompleta = path.join(outputDir, nombreArchivo);

  fs.mkdirSync(outputDir, { recursive: true });

  let ultimoError = "";

  for (let intento = 1; intento <= opciones.maxRetries; intento++) {
    try {
      const response = await client.get(resolucion.pdfUrl, {
        responseType: "arraybuffer",
      });

      if (response.status === 200) {
        const buffer = Buffer.from(response.data);
        const esPdfValido = buffer.subarray(0, 4).toString("ascii") === "%PDF";

        if (!esPdfValido) {
          ultimoError = "La respuesta no es un PDF válido (firma %PDF ausente)";
          logger.warn(
            `[${resolucion.nroExpediente}] Respuesta 200 pero contenido no es PDF. Reintentando...`
          );
          await sleep(calcularBackoff(intento, opciones.backoffBaseMs));
          continue;
        }

        fs.writeFileSync(rutaCompleta, buffer);
        logger.info(
          `[${resolucion.nroExpediente}] PDF descargado correctamente -> ${nombreArchivo}`
        );

        await sleep(opciones.delayMs);

        return {
          uuid: resolucion.uuid,
          nroExpediente: resolucion.nroExpediente,
          pdfUrl: resolucion.pdfUrl,
          archivoLocal: rutaCompleta,
          exito: true,
          intentos: intento,
          timestamp: new Date().toISOString(),
        };
      }

      if (response.status === 429) {
        const retryAfterMs = parsearRetryAfter(
          response.headers["retry-after"] as string | undefined
        );
        const esperaMs = retryAfterMs ?? calcularBackoff(intento, opciones.backoffBaseMs);

        logger.warn(
          `[${resolucion.nroExpediente}] HTTP 429 (rate limit) en intento ${intento}/${opciones.maxRetries}. ` +
            `Esperando ${Math.round(esperaMs / 1000)}s antes de reintentar...`
        );

        ultimoError = "HTTP 429 Too Many Requests";
        await sleep(esperaMs);
        continue;
      }

      // reintentamos con backoff, pero sin tratarlo como rate limit.
      ultimoError = `HTTP ${response.status}`;
      logger.warn(
        `[${resolucion.nroExpediente}] Respuesta inesperada: HTTP ${response.status} en intento ${intento}/${opciones.maxRetries}.`
      );
      await sleep(calcularBackoff(intento, opciones.backoffBaseMs));
    } catch (err) {
      ultimoError = err instanceof Error ? err.message : String(err);
      logger.warn(
        `[${resolucion.nroExpediente}] Error de red en intento ${intento}/${opciones.maxRetries}: ${ultimoError}`
      );
      await sleep(calcularBackoff(intento, opciones.backoffBaseMs));
    }
  }

  
  // siguiente documento sin interrumpir toda la ejecución.
  logger.error(
    `[${resolucion.nroExpediente}] Descarga FALLIDA tras ${opciones.maxRetries} intentos. Último error: ${ultimoError}`
  );

  return {
    uuid: resolucion.uuid,
    nroExpediente: resolucion.nroExpediente,
    pdfUrl: resolucion.pdfUrl,
    archivoLocal: rutaCompleta,
    exito: false,
    intentos: opciones.maxRetries,
    error: ultimoError,
    timestamp: new Date().toISOString(),
  };
}
