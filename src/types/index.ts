/**
 * Tipos centrales del dominio.
 *
 * Representan una "resolución judicial" (documento de jurisprudencia)
 * y los metadatos que el scraper necesita para descargar su PDF y
 * llevar control de errores/reintentos.
 */

/** Datos extraídos de una resolución en la lista de resultados. */
export interface Resolucion {
  /** Identificador único de la resolución dentro del sitio (uuid del servidor). */
  uuid: string;
  /** Tipo de recurso: Apelación, Casación, Recurso de Nulidad, etc. */
  recurso: string;
  /** Número de expediente, ej. "029329-2025". */
  nroExpediente: string;
  /** Pretensión o delito asociado. */
  pretensionDelito: string;
  /** Tipo de resolución: Ejecutoria Suprema, Auto, Sentencia de Vista, etc. */
  tipoResolucion: string;
  /** Fecha de la resolución, tal como aparece en el sitio (dd/mm/yyyy). */
  fechaResolucion: string;
  /** Sala o juzgado que emitió la resolución. */
  salaSuprema: string;
  /** Norma de derecho interno aplicada, si está disponible. */
  normaDerechoInterno: string;
  /** Resumen / sumilla del contenido de la resolución. */
  sumilla: string;
  /** Palabras clave asociadas, separadas por coma en el HTML original. */
  palabrasClave: string;
  /** URL absoluta desde la cual se puede descargar el PDF de la resolución. */
  pdfUrl: string;
  /** Página de resultados en la que se encontró (1-indexed), útil para trazabilidad. */
  paginaOrigen: number;
}

/** Resultado de un intento de descarga de PDF, exitoso o fallido. */
export interface DescargaResultado {
  uuid: string;
  nroExpediente: string;
  pdfUrl: string;
  archivoLocal: string;
  exito: boolean;
  intentos: number;
  error?: string;
  timestamp: string;
}

/** Estructura persistida en disco para poder reintentar descargas fallidas. */
export interface RegistroFallidos {
  generadoEn: string;
  fallidos: DescargaResultado[];
}

/** Parámetros de búsqueda que el scraper envía al formulario (pestaña GENERAL). */
export interface ParametrosBusqueda {
  /** Texto a buscar en el contenido de las resoluciones. */
  texto: string;
  /** Año de la resolución. Vacío = todos los años. */
  anio?: string;
  /** Nivel: "1" = Corte Suprema, "2" = Corte Superior. */
  corte?: "1" | "2";
}

/** Resultado de parsear una página de resultados (inicial o paginada). */
export interface PaginaParseada {
  resoluciones: Resolucion[];
  totalPaginas: number;
  totalResultados: number;
  viewState: string;
}

/** Opciones de configuración del cliente HTTP / motor de scraping. */
export interface ScraperConfig {
  /** URL base del sitio, sin slash final. */
  baseUrl: string;
  /** Delay mínimo entre requests, en milisegundos. */
  delayMs: number;
  /** Número máximo de reintentos ante un 429 (o error de red transitorio). */
  maxRetries: number;
  /** Backoff base en ms para el cálculo de espera exponencial. */
  backoffBaseMs: number;
  /** Límite opcional de páginas a recorrer (para pruebas con un subconjunto). */
  maxPaginas?: number;
  /** Carpeta de salida para los PDFs descargados. */
  outputPdfDir: string;
  /** Carpeta de salida para los datos JSON extraídos. */
  outputDataDir: string;
}
