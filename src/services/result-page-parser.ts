/**
 * Parser de las páginas de resultados del sitio.
 *
 * El sitio responde de DOS formas distintas según el tipo de request:
 *
 * 1. Búsqueda inicial (POST normal, "document"): devuelve HTML completo
 *    de `resultado.xhtml`, con los resultados ya insertados dentro de
 *    `<div id="formBuscador:panel">`.
 *
 * 2. Paginación (POST con `javax.faces.partial.ajax=true`): devuelve un
 *    XML `<partial-response>` con varios bloques `<update id="...">`
 *    en CDATA. El que nos interesa es `<update id="formBuscador:panel">`,
 *    que contiene el mismo HTML de resoluciones que el caso 1, y
 *    `<update id="javax.faces.ViewState">` con el ViewState vigente.
 *
 * Para no duplicar lógica, ambos casos se normalizan a un mismo HTML
 * de "panel de resultados" antes de extraer las resoluciones individuales
 * con el mismo parser de tarjetas (`parsearTarjetasResolucion`).
 */
import * as cheerio from "cheerio";
import { PaginaParseada, Resolucion } from "../types";
import { PJ_BASE_URL, PJ_PATHS } from "../config/sites";

export function esPartialResponse(body: string): boolean {
  return body.trimStart().includes("<partial-response>");
}

/**
 * Extrae el contenido de un `<update id="X"><![CDATA[ ... ]]></update>`
 * dentro de un partial-response. Devuelve null si no existe ese id.
 */
function extraerUpdateCDATA(xml: string, id: string): string | null {
  const idEscapado = id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const patron = new RegExp(
    `<update id="${idEscapado}"><!\\[CDATA\\[([\\s\\S]*?)\\]\\]></update>`
  );
  const match = xml.match(patron);
  return match ? match[1] : null;
}

function limpiarUnicodeEscapes(texto: string): string {
  return texto.replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) =>
    String.fromCharCode(parseInt(hex, 16))
  );
}


function parsearTarjetasResolucion(
  panelHtml: string,
  paginaOrigen: number
): Resolucion[] {
  const $ = cheerio.load(panelHtml);
  const resoluciones: Resolucion[] = [];

  $('div[id^="formBuscador:repeat:"][id$=":j_idt455"]').each((_, el) => {
    const $card = $(el);

    const headerCells = $card.find(".rf-p-hdr table td span");
    const recurso = headerCells.eq(0).text().trim();
    const nroExpediente = headerCells.eq(1).text().trim();

    const datos: Record<string, string> = {};
    $card.find(".rf-p-b .txtbold").each((_, labelEl) => {
      const label = $(labelEl).text().replace(":", "").trim();
      const valor = $(labelEl).next(".col-md-12").text().trim();
      datos[label] = valor;
    });

    const pdfHref = $card
      .find(`a[href*="${PJ_PATHS.descarga}"]`)
      .attr("href");

    let pdfUrl = "";
    let uuid = "";
    if (pdfHref) {
      pdfUrl = pdfHref.startsWith("http") ? pdfHref : `${PJ_BASE_URL.replace("/jurisprudenciaweb", "")}${pdfHref}`;
      const uuidMatch = pdfHref.match(/uuid=([0-9a-fA-F-]+)/);
      uuid = uuidMatch ? uuidMatch[1] : "";
    }

    if (!uuid) {
      const onclick = $card.find('a[title="Ver"]').attr("onclick") || "";
      const onclickMatch = onclick.match(/uuid\\?":\\?"([0-9a-fA-F\\u-]+)\\?"/);
      if (onclickMatch) {
        uuid = limpiarUnicodeEscapes(onclickMatch[1]);
      }
    }

    if (!nroExpediente && !uuid) {
      // Tarjeta vacía o no reconocida: la saltamos en vez de insertar
      return;
    }

    resoluciones.push({
      uuid,
      recurso,
      nroExpediente,
      pretensionDelito: datos["Pretensión/Delito"] || "",
      tipoResolucion: datos["Tipo Resolución"] || "",
      fechaResolucion: datos["Fecha Resolución"] || "",
      salaSuprema: datos["Sala Suprema"] || "",
      normaDerechoInterno: datos["Norma de Derecho Interno"] || "",
      sumilla: datos["Sumilla"] || "",
      palabrasClave: datos["Palabras Clave"] || "",
      pdfUrl,
      paginaOrigen,
    });
  });

  return resoluciones;
}

/** Extrae el total de páginas a partir del texto "... de 519". */
function extraerTotalPaginas($: cheerio.CheerioAPI): number {
  const texto = $("body").text();
  const match = texto.match(/de\s+(\d+)\s*\n?\s*IR/) || texto.match(/de\s*\n?\s*(\d+)\s*\n?\s*IR/);
  if (match) return parseInt(match[1], 10);

  const tablaPaginador = $("table")
    .filter((_, el) => $(el).text().includes("Página:"))
    .first();
  if (tablaPaginador.length) {
    const celdas = tablaPaginador.find("td");
    const textoCeldas = celdas.map((_, td) => $(td).text().trim()).get();
    const idxDe = textoCeldas.findIndex((t) => t === "de");
    if (idxDe >= 0 && textoCeldas[idxDe + 1]) {
      const n = parseInt(textoCeldas[idxDe + 1], 10);
      if (!Number.isNaN(n)) return n;
    }
  }

  return 1;
}

function extraerTotalResultados($: cheerio.CheerioAPI): number {
  const texto = $("#formBuscador\\:optResultado").text();
  const match = texto.match(/se obtuvieron\s+(\d+)\s+resultados/);
  return match ? parseInt(match[1], 10) : 0;
}

function extraerViewStateDeHtml($: cheerio.CheerioAPI): string {
  return $('input[name="javax.faces.ViewState"]').attr("value") || "";
}

/**
 * Parsea la respuesta HTML completa de la búsqueda inicial.
 */
export function parsearRespuestaInicial(html: string): PaginaParseada {
  const $ = cheerio.load(html);
  const panelHtml = $("#formBuscador\\:panel").html() || "";

  return {
    resoluciones: parsearTarjetasResolucion(panelHtml, 1),
    totalPaginas: extraerTotalPaginas($),
    totalResultados: extraerTotalResultados($),
    viewState: extraerViewStateDeHtml($),
  };
}

/**
 * Parsea la respuesta XML partial-response de una página N de paginación.
 * Reutiliza el total de páginas ya conocido (no siempre viene en este
 * tipo de respuesta de forma fácil de extraer), pero re-lee el ViewState
 * por si el servidor lo rota entre requests.
 */
export function parsearRespuestaPaginada(
  xml: string,
  pagina: number,
  totalPaginasConocido: number
): PaginaParseada {
  const panelCdata = extraerUpdateCDATA(xml, "formBuscador:panel");
  const viewStateCdata = extraerUpdateCDATA(xml, "javax.faces.ViewState");

  const resoluciones = panelCdata
    ? parsearTarjetasResolucion(panelCdata, pagina)
    : [];

  return {
    resoluciones,
    totalPaginas: totalPaginasConocido,
    totalResultados: 0, 
    viewState: (viewStateCdata || "").trim(),
  };
}
