/**
 * Cliente HTTP del scraper.
 *
 * Usa un cookie jar (tough-cookie) para que axios mantenga la sesión
 * (JSESSIONID) automáticamente entre requests, igual que haría un
 * navegador real, pero sin necesidad de abrir uno: solo cookies +
 * encabezados HTTP. Esto es lo que nos permite construir la sesión
 * "desde cero" en cada ejecución, sin depender de copiar cookies
 * manualmente desde DevTools.
 *
 * NOTA SOBRE REDIRECTS (http -> https):
 * El POST de búsqueda responde 302 con un `Location` que apunta al
 * dominio correcto pero en HTTP plano (ej: "http://jurisprudencia.pj.gob.pe/...").
 * Un navegador real nunca lo nota porque tiene HSTS cacheado para ese
 * dominio y sube la conexión a HTTPS automáticamente antes de mandar
 * nada a la red. axios/Node no hacen ese upgrade solos: siguen el
 * Location literal en http://, y como el servidor NO escucha en el
 * puerto 80 (solo 443), la conexión es rechazada (ECONNREFUSED ...:80).
 *
 * El fix es forzar el upgrade a https en el hook `beforeRedirect` que
 * expone `follow-redirects` (la librería que axios usa por debajo para
 * seguir redirects), sin tocar el host: la IP/dominio que devuelve el
 * servidor siempre fue correcta.
 */
import axios, { AxiosInstance } from "axios";
import { wrapper } from "axios-cookiejar-support";
import { CookieJar } from "tough-cookie";
import { BROWSER_HEADERS } from "../config/sites";

export function crearHttpClient(baseURL: string): AxiosInstance {
  const jar = new CookieJar();

  const client = wrapper(
    axios.create({
      baseURL,
      jar,
      withCredentials: true,
      headers: BROWSER_HEADERS,
      timeout: 30_000,
      validateStatus: () => true,
      maxRedirects: 5,
      beforeRedirect: (options: any) => {
        if (options.protocol === "http:") {
          options.protocol = "https:";
          // forzar https: sin especificar port, Node usa 443 solo.
          delete options.port;
        }
      },
    } as any)
  );

  return client;
}