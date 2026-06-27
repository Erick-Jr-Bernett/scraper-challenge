// Config del sitio de Jurisprudencia Nacional Sistematizada
// Nombres de campo sacados del payload real (DevTools > Network),
// no adivinados. Si el sitio cambia algo, es aquí donde se ajusta.
import { ScraperConfig } from "../types";

export const PJ_BASE_URL = "https://jurisprudencia.pj.gob.pe/jurisprudenciaweb";

export const PJ_PATHS = {
  inicio: "/faces/page/inicio.xhtml",
  resultado: "/faces/page/resultado.xhtml",
  descarga: "/ServletDescarga", // recibe ?uuid=<id-resolucion>
};

// Si el scraper empieza a devolver 0 resultados, revisar primero si estos campos cambiaron.
export const PJ_FORM_FIELDS = {
  formId: "formBuscador",
  viewState: "javax.faces.ViewState",

  tabPanelValue: "formBuscador:tabpanel-value",

  txtBusqueda: "formBuscador:txtBusqueda",
  buCorte: "formBuscador:buCorte",
  buDistrito: "formBuscador:buDistrito",
  buEspecialidad: "formBuscador:buEspecialidad",
  buPretensionValue: "formBuscador:buPretensionValue",
  buPretensionInput: "formBuscador:buPretensionInput",
  buPalabraClaveValue: "formBuscador:buPalabraClaveValue",
  buPalabraClaveInput: "formBuscador:buPalabraClaveInput",
  buNroExpediente: "formBuscador:buNroExpediente",
  buSala: "formBuscador:buSala",
  buPretensionDelitoSupValue: "formBuscador:buPretensionDelitoSupValue",
  buPretensionDelitoSupInput: "formBuscador:buPretensionDelitoSupInput",
  buTipoRecurso: "formBuscador:buTipoRecurso",
  buTipoResolucion: "formBuscador:buTipoResolucion",
  buTipoResolucionInput: "formBuscador:buTipoResolucionInput",
  buAnio: "formBuscador:buAnio",
  buOrden: "formBuscador:buOrden",
  buOrdenForma: "formBuscador:buOrdenForma",

  btnBuscarInicio: "formBuscador:j_idt31", // botón "Buscar" en inicio.xhtml
  btnBuscar: "formBuscador:j_idt136", // TODO: confirmar si sigue vivo en resultado.xhtml

  // van sin prefijo "formBuscador:", son params de navegación de JSF
  forward: "forward",
  busqueda: "busqueda",

  ordenCampoInicio: "formBuscador:j_idt34",
  ordenFormaCampoInicio: "formBuscador:j_idt35",
  panelCampoInicio: "formBuscador:j_idt36",
  paginaCampoInicio: "formBuscador:j_idt37",

  dataScrollerId: "formBuscador:data1",
  paginaField: "formBuscador:data1:page",
};

export const DEFAULT_CONFIG: ScraperConfig = {
  baseUrl: PJ_BASE_URL,
  delayMs: 1500,
  maxRetries: 5,
  backoffBaseMs: 2000,
  outputPdfDir: "output/pdfs",
  outputDataDir: "output/data",
};

// Headers calcados del cURL real.
export const BROWSER_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  Accept:
    "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7",
  "Accept-Language": "es-PE,es;q=0.9,en;q=0.8",
  "Cache-Control": "max-age=0",
  "Upgrade-Insecure-Requests": "1",
  "sec-ch-ua": '"Google Chrome";v="124", "Chromium";v="124", "Not)A;Brand";v="24"',
  "sec-ch-ua-mobile": "?0",
  "sec-ch-ua-platform": '"Windows"',
  "Sec-Fetch-Dest": "document",
  "Sec-Fetch-Mode": "navigate",
  "Sec-Fetch-Site": "same-origin",
  "Sec-Fetch-User": "?1",
};

export const POST_HEADERS_EXTRA = {
  Origin: PJ_BASE_URL,
  "Content-Type": "application/x-www-form-urlencoded",
};