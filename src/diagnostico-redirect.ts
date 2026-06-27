// === DIAGNÓSTICO TEMPORAL — pega esto en tu http-client.ts o en un script
// suelto para ver EXACTAMENTE qué Location está devolviendo el servidor ===
//
// La idea: desactivar el seguimiento automático de redirects (maxRedirects: 0)
// para capturar la respuesta 302/307 cruda y leer su header Location antes
// de que axios/follow-redirects decida a dónde ir.

import axios from "axios";
import { wrapper } from "axios-cookiejar-support";
import { CookieJar } from "tough-cookie";

async function diagnosticar() {
  const jar = new CookieJar();
  const client = wrapper(
    axios.create({
      baseURL: "https://jurisprudencia.pj.gob.pe/jurisprudenciaweb",
      jar,
      withCredentials: true,
      maxRedirects: 0,
      validateStatus: () => true,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      },
    })
  );

  // Paso 1: GET inicial para conseguir cookies + ViewState
  const getResp = await client.get("/faces/page/inicio.xhtml");
  console.log("GET status:", getResp.status);

  // TODO: extraer viewState real del HTML con cheerio aquí si quieres
  // probar el POST completo. Para solo ver el Location del 302 del POST,
  // puedes incluso mandar un payload "a medias" -- igual el WAF suele
  // redirigir antes de validar el form completo.

  // Paso 2: POST de búsqueda (ajusta el body real si quieres replicar 100%)
  const postResp = await client.post(
    "/faces/page/inicio.xhtml",
    "formBuscador=formBuscador", // payload mínimo solo para ver el redirect
    {
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Origin: "https://jurisprudencia.pj.gob.pe",
        Referer: "https://jurisprudencia.pj.gob.pe/jurisprudenciaweb/faces/page/inicio.xhtml",
      },
    }
  );

  console.log("POST status:", postResp.status);
  console.log("POST headers completos:", JSON.stringify(postResp.headers, null, 2));
  console.log("👉 Location header:", postResp.headers["location"]);
}

diagnosticar().catch((err) => {
  console.error("Error en diagnóstico:", err.message);
  if (err.response) {
    console.error("Status:", err.response.status);
    console.error("Headers:", err.response.headers);
  }
});