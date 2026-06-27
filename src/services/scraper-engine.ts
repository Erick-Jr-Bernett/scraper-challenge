/**
 * Motor de scraping para el sitio "Jurisprudencia Nacional Sistematizada".
 *
 * Flujo general:
 *   1. GET a inicio.xhtml -> obtiene cookies de sesión (JSESSIONID) y el
 *      ViewState inicial de JSF.
 *   2. POST a resultado.xhtml con los parámetros de búsqueda (postback
 *      normal, no AJAX) -> primera página de resultados + ViewState +
 *      total de páginas.
 *   3. Por cada página siguiente: POST a resultado.xhtml con
 *      `javax.faces.partial.ajax=true` y el número de página, replicando
 *      el comportamiento del DataScroller de RichFaces -> respuesta XML
 *      partial-response con los resultados de esa página.
 *   4. Acumula todas las resoluciones encontradas y, al final (o en
 *      paralelo controlado), descarga sus PDFs.
 */
import * as cheerio from "cheerio";
import { AxiosInstance } from "axios";
import * as fs from "fs";
import * as path from "path";
import {
  Resolucion,
  ParametrosBusqueda,
  ScraperConfig,
  DescargaResultado,
} from "../types";
import { PJ_PATHS, PJ_FORM_FIELDS, PJ_BASE_URL, POST_HEADERS_EXTRA } from "../config/sites";
import { Logger } from "../utils/logger";
import { sleep } from "../utils/timing";
import {
  parsearRespuestaInicial,
  parsearRespuestaPaginada,
} from "./result-page-parser";
import { descargarPdf } from "./pdf-downloader";

const F = PJ_FORM_FIELDS;

export class ScraperEngine {
  private client: AxiosInstance;
  private config: ScraperConfig;
  private logger: Logger;
  private viewState = "";

  constructor(client: AxiosInstance, config: ScraperConfig, logger: Logger) {
    this.client = client;
    this.config = config;
    this.logger = logger;
  }

  /**
   * Paso 1: visita la página de inicio para que el servidor nos asigne
   * una sesión (JSESSIONID) y un ViewState inicial de JSF.
   */
  async iniciarSesion(): Promise<void> {
    this.logger.info("Iniciando sesión: GET " + PJ_PATHS.inicio);
    const response = await this.client.get(PJ_PATHS.inicio);

    if (response.status !== 200) {
      throw new Error(
        `No se pudo cargar la página de inicio (HTTP ${response.status}). ` +
          `¿Estás conectado a una VPN con salida en Perú?`
      );
    }

    const $ = cheerio.load(response.data);
    this.viewState =
      $(`input[name="${F.viewState}"]`).attr("value") || "";

    if (!this.viewState) {
      this.logger.warn(
        "No se encontró ViewState en la página de inicio. " +
          "El sitio pudo haber cambiado de estructura."
      );
    } else {
      this.logger.info("Sesión iniciada. ViewState inicial obtenido.");
    }
  }

  /**
   * Construye el payload base del formulario de búsqueda
   */
  private construirPayloadBusqueda(
    params: ParametrosBusqueda
  ): Record<string, string> {
    return {
        [F.formId]: F.formId,
        [F.viewState]: this.viewState,

        [F.tabPanelValue]: "general",

        [F.txtBusqueda]: params.texto,

        [F.buCorte]: params.corte ?? "1",
        [F.buDistrito]: "0",
        [F.buEspecialidad]: "0",
        [F.buSala]: "0",

        [F.buPretensionDelitoSupValue]: "",
        [F.buPretensionDelitoSupInput]: "",

        [F.buPretensionValue]: "",
        [F.buPretensionInput]: "",

        [F.buPalabraClaveValue]: "",
        [F.buPalabraClaveInput]: "",

        [F.buNroExpediente]: "Ingrese Nro de Expediente XXXXXX",

        [F.buAnio]: params.anio ?? "",

        [F.btnBuscarInicio]: F.btnBuscarInicio,

        [F.forward]: "buscar",
        [F.busqueda]: "especializada",

        [F.ordenCampoInicio]: "21",
        [F.ordenFormaCampoInicio]: "DESC",
        [F.panelCampoInicio]: "Principal",
        [F.paginaCampoInicio]: "1",
    };
  }

  /**
   * Paso 2: ejecuta la búsqueda inicial
   */
  async buscar(params: ParametrosBusqueda) {
    this.logger.info(
      `Ejecutando búsqueda con texto="${params.texto}" año="${params.anio ?? "todos"}"`
    );

    const payload = this.construirPayloadBusqueda(params);
    const body = new URLSearchParams(payload).toString();

    const response = await this.client.post(PJ_PATHS.inicio, body, {
      headers: {
        ...POST_HEADERS_EXTRA,
        Referer: PJ_BASE_URL + PJ_PATHS.inicio,
      },
    });

    if (response.status === 429) {
      throw new Error(
        "Rate limit (429) en la búsqueda inicial. Espera unos minutos antes de reintentar."
      );
    }
    if (response.status !== 200) {
      throw new Error(`Búsqueda falló con HTTP ${response.status}`);
    }

    const resultado = parsearRespuestaInicial(response.data);
    this.viewState = resultado.viewState || this.viewState;

    this.logger.info(
      `Búsqueda completada: ${resultado.totalResultados} resultados en ${resultado.totalPaginas} páginas.`
    );

    return resultado;
  }

  /**
   * Construye el payload de paginación
   */
  private construirPayloadPaginacion(
    params: ParametrosBusqueda,
    pagina: number
  ): Record<string, string> {
    const base = this.construirPayloadBusqueda(params);

    delete (base as any)[F.btnBuscar];
    delete (base as any)["formBuscador:j_idt137"];
    delete (base as any)["formBuscador:j_idt138"];
    delete (base as any)["formBuscador:j_idt139"];

    return {
      ...base,
      "javax.faces.source": F.dataScrollerId,
      "javax.faces.partial.event": "rich:datascroller:onscroll",
      "javax.faces.partial.execute": `${F.dataScrollerId} @component`,
      "javax.faces.partial.render": "@component",
      [F.paginaField]: String(pagina),
      "org.richfaces.ajax.component": F.dataScrollerId,
      [F.dataScrollerId]: F.dataScrollerId,
      "AJAX:EVENTS_COUNT": "1",
      "javax.faces.partial.ajax": "true",
    };
  }

  /**
   * Paso 3: solicita una página específica de resultados
   */
  async obtenerPagina(
    params: ParametrosBusqueda,
    pagina: number,
    totalPaginasConocido: number
  ) {
    const payload = this.construirPayloadPaginacion(params, pagina);
    const body = new URLSearchParams(payload).toString();

    const response = await this.client.post(PJ_PATHS.resultado, body, {
      headers: {
        ...POST_HEADERS_EXTRA,
        Referer: PJ_BASE_URL + PJ_PATHS.resultado,
        Faces_Request: "partial/ajax",
        "X-Requested-With": "XMLHttpRequest",
      },
    });

    if (response.status === 429) {
      throw new Error(`429_RATE_LIMIT`);
    }
    if (response.status !== 200) {
      throw new Error(`Página ${pagina} falló con HTTP ${response.status}`);
    }

    const resultado = parsearRespuestaPaginada(
      response.data,
      pagina,
      totalPaginasConocido
    );
    this.viewState = resultado.viewState || this.viewState;

    return resultado;
  }

  /**
   * Recorre TODAS las páginas de resultados de una búsqueda
   */
  async recorrerTodasLasPaginas(
    params: ParametrosBusqueda
  ): Promise<Resolucion[]> {
    const primeraPagina = await this.buscar(params);
    const todasLasResoluciones: Resolucion[] = [...primeraPagina.resoluciones];

    const limitePaginas =
      this.config.maxPaginas ?? primeraPagina.totalPaginas;

    this.logger.info(
      `Se recorrerán ${limitePaginas} de ${primeraPagina.totalPaginas} páginas disponibles.`
    );

    for (let pagina = 2; pagina <= limitePaginas; pagina++) {
      await sleep(this.config.delayMs);

      let intentos = 0;
      let exito = false;

      while (!exito && intentos < this.config.maxRetries) {
        intentos++;
        try {
          const resultado = await this.obtenerPagina(
            params,
            pagina,
            primeraPagina.totalPaginas
          );
          todasLasResoluciones.push(...resultado.resoluciones);
          this.logger.info(
            `Página ${pagina}/${limitePaginas}: ${resultado.resoluciones.length} resoluciones extraídas ` +
              `(acumulado: ${todasLasResoluciones.length}).`
          );
          exito = true;
        } catch (err) {
          const mensaje = err instanceof Error ? err.message : String(err);
          if (mensaje === "429_RATE_LIMIT") {
            const espera = this.config.backoffBaseMs * Math.pow(2, intentos - 1);
            this.logger.warn(
              `Rate limit (429) paginando. Intento ${intentos}/${this.config.maxRetries}. ` +
                `Esperando ${Math.round(espera / 1000)}s...`
            );
            await sleep(espera);
          } else {
            this.logger.error(
              `Error en página ${pagina} (intento ${intentos}/${this.config.maxRetries}): ${mensaje}`
            );
            await sleep(this.config.backoffBaseMs);
          }
        }
      }

      if (!exito) {
        this.logger.error(
          `No se pudo obtener la página ${pagina} tras ${this.config.maxRetries} intentos. Se omite y se continúa.`
        );
      }
    }

    return todasLasResoluciones;
  }

  /**
   * Descarga los PDFs de una lista de resoluciones
   */
  async descargarPdfs(
    resoluciones: Resolucion[]
  ): Promise<DescargaResultado[]> {
    const resultados: DescargaResultado[] = [];

    for (let i = 0; i < resoluciones.length; i++) {
      const resolucion = resoluciones[i];
      this.logger.info(
        `Descargando PDF ${i + 1}/${resoluciones.length}: ${resolucion.nroExpediente}`
      );

      const resultado = await descargarPdf(
        this.client,
        resolucion,
        this.config.outputPdfDir,
        {
          maxRetries: this.config.maxRetries,
          backoffBaseMs: this.config.backoffBaseMs,
          delayMs: this.config.delayMs,
        },
        this.logger
      );

      resultados.push(resultado);
    }

    return resultados;
  }

  guardarResoluciones(resoluciones: Resolucion[], nombreArchivo: string): string {
    fs.mkdirSync(this.config.outputDataDir, { recursive: true });
    const ruta = path.join(this.config.outputDataDir, nombreArchivo);
    fs.writeFileSync(ruta, JSON.stringify(resoluciones, null, 2), "utf-8");
    this.logger.info(`Datos guardados en ${ruta}`);
    return ruta;
  }
  
  guardarFallidos(resultados: DescargaResultado[], nombreArchivo: string): string {
    const fallidos = resultados.filter((r) => !r.exito);
    fs.mkdirSync(this.config.outputDataDir, { recursive: true });
    const ruta = path.join(this.config.outputDataDir, nombreArchivo);
    fs.writeFileSync(
      ruta,
      JSON.stringify(
        { generadoEn: new Date().toISOString(), fallidos },
        null,
        2
      ),
      "utf-8"
    );
    if (fallidos.length > 0) {
      this.logger.warn(
        `${fallidos.length} descargas fallidas registradas en ${ruta} para reintento posterior.`
      );
    } else {
      this.logger.info("No hubo descargas fallidas.");
    }
    return ruta;
  }
}
