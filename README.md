# Scraper - Jurisprudencia Nacional Sistematizada (PJ Perú)

Scraper en TypeScript con axios + cheerio (sin navegador) para el portal
de [Jurisprudencia Nacional Sistematizada](https://jurisprudencia.pj.gob.pe/jurisprudenciaweb/faces/page/resultado.xhtml)
del Poder Judicial del Perú. Recorre todas las páginas de resultados de
una búsqueda y descarga los PDFs de cada resolución, con reintentos y
backoff exponencial ante 429.

> Requiere salida a internet desde IP de Perú (VPN si no estás en el país).

## Cómo funciona

El sitio es JSF + RichFaces, no tiene API. Todo es formularios con estado
de sesión (`ViewState`), y la paginación es un postback AJAX que devuelve
XML en vez de HTML.

1. `GET /faces/page/inicio.xhtml` — consigue cookie de sesión y el `ViewState` inicial.
2. `POST` con el formulario completo — devuelve la primera página de resultados.
3. Paginación: `POST` con `javax.faces.partial.ajax=true` (simula el `DataScroller`
   de RichFaces). El servidor responde XML con los resultados en un CDATA.
4. cheerio extrae cada resolución de las tarjetas `div.rf-p`.
5. Cada resolución trae un link a `ServletDescarga?uuid=...` — ahí se descarga el PDF.

Los nombres de campo y los ids de RichFaces se sacaron inspeccionando el
tráfico real del sitio (DevTools > Network), no de documentación genérica
de JSF — varios son autogenerados (`j_idtNNN`) y pueden cambiar si el
sitio se actualiza.

## Instalación

```bash
git clone <url>
cd scraper-challenge
npm install
```

## Uso

```bash
# scraping completo (todas las páginas + PDFs)
npm run scrape

# personalizar búsqueda
npm run scrape -- --texto="casacion" --anio=2026

# prueba rápida sin esperar miles de resultados
npm run scrape -- --texto="casacion" --max-paginas=2

# solo extraer datos, sin descargar PDFs
npm run scrape -- --texto="casacion" --solo-extraer

# reintentar solo los PDFs que fallaron (quedan en output/data/fallidos.json)
npm run retry-failed
```

| Flag | Descripción | Default |
|---|---|---|
| `--texto` | Texto a buscar | `resolucion` |
| `--anio` | Año de la resolución | todos |
| `--max-paginas` | Límite de páginas (para pruebas) | todas |
| `--delay-ms` | Espera entre requests (ms) | `1500` |
| `--max-retries` | Reintentos ante 429/error de red | `5` |
| `--solo-extraer` | No descarga PDFs | `false` |
| `--retry-failed` | Reintenta solo lo que falló antes | `false` |

```bash
# compilar a JS si lo necesitas
npm run build
npm start -- --texto="casacion"
```

## Estructura

```
src/
├── index.ts                  # CLI / entrypoint
├── config/sites.ts           # URLs, nombres de campos del form, headers
├── services/
│   ├── http-client.ts        # axios + cookie jar
│   ├── result-page-parser.ts # HTML/XML -> resoluciones
│   ├── scraper-engine.ts     # sesión, búsqueda, paginación
│   └── pdf-downloader.ts     # descarga con backoff
├── utils/                    # logger, sleep, backoff
└── types/index.ts

test-fixtures/   # respuestas reales guardadas, para probar el parser sin VPN
output/          # data (JSON), pdfs/, logs/
```

## Rate limiting (429)

`pdf-downloader.ts` revisa el status de cada respuesta a mano (no usa
excepciones de axios para esto). Si llega 429, respeta `Retry-After` si
el servidor lo manda; si no, calcula backoff exponencial con jitter
(±20%) para no sincronizar reintentos. Si un PDF falla tras
`--max-retries`, se registra en `fallidos.json` y el scraper sigue con
el siguiente — no aborta toda la corrida por un documento.

Misma lógica se usa al paginar, por si el servidor también limita búsquedas.

## Datos extraídos

```json
{
  "uuid": "6578a952-4a35-46c8-bb77-17a251616e4c",
  "recurso": "Apelación",
  "nroExpediente": "029329-2025",
  "pretensionDelito": "Acción de Amparo",
  "tipoResolucion": "Ejecutoria Suprema",
  "fechaResolucion": "19/06/2026",
  "salaSuprema": "Quinta Sala de Derecho Constitucional y Social Transitoria",
  "pdfUrl": "https://jurisprudencia.pj.gob.pe/jurisprudenciaweb/ServletDescarga?uuid=6578a952-4a35-46c8-bb77-17a251616e4c",
  "paginaOrigen": 1
}
```

PDFs se guardan como `<TipoRecurso>_<NroExpediente>_<uuidCorto>.pdf`
(ej. `Apelación_029329-2025_6578a952.pdf`).

## Problemas comunes

- **HTTP 403 al iniciar sesión**: el sitio bloquea fuera de Perú, usa VPN con salida peruana.
- **Va lento**: es a propósito, el delay (1500ms default) evita sobrecargar un servidor gubernamental. Bajarlo aumenta el riesgo de 429.

## Pendiente / no implementado

- Solo cubre la pestaña GENERAL de búsqueda (texto libre). La pestaña
  ESPECIALIZADA (filtros por Corte, Especialidad, etc.) no se implementó.
- Los selectores de cheerio dependen de la estructura HTML actual
  (RichFaces 4.2.2) — si el PJ actualiza el portal, hay que revisar
  `result-page-parser.ts` y `sites.ts`.
- Descarga de PDFs es secuencial, no en paralelo, a propósito: en
  paralelo es más fácil pegarle al rate limit del servidor.

## Notas de implementación

Dos cosas no obvias que costó cazar, por si alguien más toca esto:

- **Redirect http→https roto.** El POST de búsqueda responde 302 con
  `Location` en `http://` plano. El navegador lo sube a https solo
  (HSTS), pero axios no — sigue el redirect literal y el servidor no
  escucha en el puerto 80, así que tira `ECONNREFUSED`. Se arregló
  forzando https en el hook `beforeRedirect` de axios, en `http-client.ts`.
- **Ids de campo del form.** Varios campos del payload (`forward`,
  `busqueda`, los `j_idtNN` de orden/paginación) no tienen nombre
  descriptivo en el HTML real — hay que sacarlos de un payload real
  capturado con DevTools, no inventarlos por lógica.

## Autor

Erick — [@Erick-Jr-Bernett](https://github.com/Erick-Jr-Bernett) — Colombia