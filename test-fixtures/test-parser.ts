import * as fs from "fs";
import * as path from "path";
import {
  parsearRespuestaInicial,
  parsearRespuestaPaginada,
  esPartialResponse,
} from "../src/services/result-page-parser";

const html = fs.readFileSync(
  path.join(__dirname, "respuesta-inicial.html"),
  "utf-8"
);

const resultado = parsearRespuestaInicial(html);

console.log("=== RESULTADO DEL PARSER (búsqueda inicial) ===");
console.log("Total páginas:", resultado.totalPaginas);
console.log("Total resultados:", resultado.totalResultados);
console.log("ViewState:", resultado.viewState);
console.log("Resoluciones encontradas:", resultado.resoluciones.length);
console.log(JSON.stringify(resultado.resoluciones, null, 2));

console.log("\n=== RESULTADO DEL PARSER (página paginada vía XML) ===");
const xml = fs.readFileSync(
  path.join(__dirname, "respuesta-paginada.xml"),
  "utf-8"
);
console.log("¿Es partial-response?", esPartialResponse(xml));
const resultadoPaginado = parsearRespuestaPaginada(xml, 2, 519);
console.log("ViewState (debe mantenerse):", resultadoPaginado.viewState);
console.log("Resoluciones encontradas:", resultadoPaginado.resoluciones.length);
console.log(JSON.stringify(resultadoPaginado.resoluciones, null, 2));

