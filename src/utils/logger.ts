/**
 * Logger minimalista: escribe a consola (con color/prefijo según nivel)
 * y, opcionalmente, hace append a un archivo de log en disco.
 *
 * No se usa una librería externa (winston/pino) a propósito: el desafío
 * pide un proyecto simple y autocontenido, y este logger cubre lo que
 * el scraper necesita (info/warn/error/debug + progreso).
 */
import * as fs from "fs";
import * as path from "path";

type Nivel = "INFO" | "WARN" | "ERROR" | "DEBUG";

const COLORES: Record<Nivel, string> = {
  INFO: "\x1b[36m", // cyan
  WARN: "\x1b[33m", // amarillo
  ERROR: "\x1b[31m", // rojo
  DEBUG: "\x1b[90m", // gris
};
const RESET = "\x1b[0m";

export class Logger {
  private logFilePath: string;

  constructor(logDir: string, fileName = "scraper.log") {
    fs.mkdirSync(logDir, { recursive: true });
    this.logFilePath = path.join(logDir, fileName);
  }

  private escribir(nivel: Nivel, mensaje: string): void {
    const timestamp = new Date().toISOString();
    const linea = `[${timestamp}] [${nivel}] ${mensaje}`;

    const color = COLORES[nivel];
    console.log(`${color}${linea}${RESET}`);

    // El log en archivo nunca debe tumbar el scraper si falla el disco.
    try {
      fs.appendFileSync(this.logFilePath, linea + "\n");
    } catch {
      /* noop */
    }
  }

  info(mensaje: string): void {
    this.escribir("INFO", mensaje);
  }

  warn(mensaje: string): void {
    this.escribir("WARN", mensaje);
  }

  error(mensaje: string): void {
    this.escribir("ERROR", mensaje);
  }

  debug(mensaje: string): void {
    if (process.env.DEBUG) {
      this.escribir("DEBUG", mensaje);
    }
  }
}
