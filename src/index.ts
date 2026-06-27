/**
 * Punto de entrada del scraper.
 *
 * Uso:
 *   npm run scrape -- --texto="casacion" --anio=2026 --max-paginas=3
 *   npm run scrape -- --texto="resolucion"          (recorre TODAS las páginas)
 *   npm run retry-failed                            (reintenta PDFs fallidos)
 *
 * Flags soportados:
 *   --texto=<string>       Texto a buscar (pestaña GENERAL). Default: "resolucion"
 *   --anio=<YYYY>           Año de la resolución. Default: todos los años.
 *   --max-paginas=<N>       Límite de páginas a recorrer (para pruebas rápidas).
 *   --delay-ms=<N>          Delay entre requests, en ms. Default: 1500.
 *   --max-retries=<N>       Reintentos máximos ante 429. Default: 5.
 *   --solo-extraer          Solo extrae datos, no descarga PDFs.
 *   --retry-failed          Reintenta las descargas registradas como fallidas.
 */
import { crearHttpClient } from "./services/http-client";
import { ScraperEngine } from "./services/scraper-engine";
import { Logger } from "./utils/logger";
import { DEFAULT_CONFIG } from "./config/sites";
import { DescargaResultado, RegistroFallidos, Resolucion } from "./types";
import * as fs from "fs";
import * as path from "path";

interface Args {
  texto: string;
  anio?: string;
  maxPaginas?: number;
  delayMs: number;
  maxRetries: number;
  soloExtraer: boolean;
  retryFailed: boolean;
}

function parsearArgs(): Args {
  const argv = process.argv.slice(2);
  const get = (nombre: string): string | undefined => {
    const arg = argv.find((a) => a.startsWith(`--${nombre}=`));
    return arg ? arg.split("=").slice(1).join("=") : undefined;
  };
  const tiene = (nombre: string): boolean => argv.includes(`--${nombre}`);

  return {
    texto: get("texto") ?? "resolucion",
    anio: get("anio"),
    maxPaginas: get("max-paginas") ? Number(get("max-paginas")) : undefined,
    delayMs: get("delay-ms") ? Number(get("delay-ms")) : DEFAULT_CONFIG.delayMs,
    maxRetries: get("max-retries")
      ? Number(get("max-retries"))
      : DEFAULT_CONFIG.maxRetries,
    soloExtraer: tiene("solo-extraer"),
    retryFailed: tiene("retry-failed"),
  };
}

/** Reintenta únicamente las descargas que quedaron marcadas como fallidas. */
async function reintentarFallidos(logger: Logger, args: Args): Promise<void> {
  const rutaFallidos = path.join(
    DEFAULT_CONFIG.outputDataDir,
    "fallidos.json"
  );

  if (!fs.existsSync(rutaFallidos)) {
    logger.warn(
      `No existe ${rutaFallidos}. Ejecuta primero el scraper normal para generar la lista de fallidos.`
    );
    return;
  }

  const registro: RegistroFallidos = JSON.parse(
    fs.readFileSync(rutaFallidos, "utf-8")
  );

  if (registro.fallidos.length === 0) {
    logger.info("No hay descargas fallidas pendientes de reintento. 🎉");
    return;
  }

  logger.info(
    `Reintentando ${registro.fallidos.length} descargas fallidas...`
  );

  // Reconstruimos objetos Resolucion mínimos a partir del registro de fallidos 
  const resolucionesAReintentar: Resolucion[] = registro.fallidos.map(
    (f: DescargaResultado) => ({
      uuid: f.uuid,
      recurso: "Resolucion",
      nroExpediente: f.nroExpediente,
      pretensionDelito: "",
      tipoResolucion: "",
      fechaResolucion: "",
      salaSuprema: "",
      normaDerechoInterno: "",
      sumilla: "",
      palabrasClave: "",
      pdfUrl: f.pdfUrl,
      paginaOrigen: 0,
    })
  );

  const config = {
    ...DEFAULT_CONFIG,
    delayMs: args.delayMs,
    maxRetries: args.maxRetries,
  };
  const client = crearHttpClient(config.baseUrl);
  const engine = new ScraperEngine(client, config, logger);

  await engine.iniciarSesion();

  const resultados = await engine.descargarPdfs(resolucionesAReintentar);
  engine.guardarFallidos(resultados, "fallidos.json");

  const exitosos = resultados.filter((r) => r.exito).length;
  logger.info(
    `Reintento completado: ${exitosos}/${resultados.length} descargas exitosas.`
  );
}

async function ejecutarScrapingCompleto(
  logger: Logger,
  args: Args
): Promise<void> {
  const config = {
    ...DEFAULT_CONFIG,
    delayMs: args.delayMs,
    maxRetries: args.maxRetries,
    maxPaginas: args.maxPaginas,
  };

  logger.info("=== Scraper de Jurisprudencia Nacional Sistematizada ===");
  logger.info(`Búsqueda: texto="${args.texto}" año="${args.anio ?? "todos"}"`);
  if (args.maxPaginas) {
    logger.info(
      `⚠️  Modo de prueba: limitado a ${args.maxPaginas} páginas (usa sin --max-paginas para recorrer todo).`
    );
  }

  const client = crearHttpClient(config.baseUrl);
  const engine = new ScraperEngine(client, config, logger);

  await engine.iniciarSesion();

  const resoluciones = await engine.recorrerTodasLasPaginas({
    texto: args.texto,
    anio: args.anio,
  });

  logger.info(`Extracción completa: ${resoluciones.length} resoluciones encontradas.`);

  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  engine.guardarResoluciones(resoluciones, `resoluciones_${timestamp}.json`);
  engine.guardarResoluciones(resoluciones, "resoluciones_ultima_ejecucion.json");

  if (args.soloExtraer) {
    logger.info("Modo --solo-extraer activo: no se descargarán PDFs.");
    return;
  }

  logger.info(`Iniciando descarga de ${resoluciones.length} PDFs...`);
  const resultadosDescarga = await engine.descargarPdfs(resoluciones);
  engine.guardarFallidos(resultadosDescarga, "fallidos.json");

  const exitosos = resultadosDescarga.filter((r) => r.exito).length;
  logger.info(
    `=== Resumen final: ${exitosos}/${resultadosDescarga.length} PDFs descargados exitosamente ===`
  );
  if (exitosos < resultadosDescarga.length) {
    logger.info(
      "Ejecuta `npm run retry-failed` para reintentar las descargas fallidas."
    );
  }
}

async function main(): Promise<void> {
  const logger = new Logger(DEFAULT_CONFIG.outputDataDir.replace("data", "logs"));
  const args = parsearArgs();

  try {
    if (args.retryFailed) {
      await reintentarFallidos(logger, args);
    } else {
      await ejecutarScrapingCompleto(logger, args);
    }
  } catch (err) {
    const mensaje = err instanceof Error ? err.message : String(err);
    logger.error(`Error fatal: ${mensaje}`);
    logger.error(
      "Si el error menciona la página de inicio o HTTP distinto de 200, " +
        "verifica tu conexión VPN con salida en Perú."
    );
    process.exitCode = 1;
  }
}

main();
