/**
 * Lectura de la COLA de un archivo de líneas (2026-12-12). Solo servidor.
 * `chat.jsonl` pesa 12 MB y `readFileSync` + `split` de todo el archivo bloqueaba el bucle de
 * eventos de Node en cada sondeo; aquí solo se leen los últimos `maxBytes` (sin la primera línea
 * si quedó cortada). Síncrona a propósito (mismas firmas que antes), pero de tamaño acotado.
 */
import { closeSync, fstatSync, openSync, readSync } from "node:fs";

export function leerLineasFinalesSync(ruta: string, maxBytes = 262_144): string[] {
    let fd: number | null = null;
    try {
        fd = openSync(ruta, "r");
        const { size } = fstatSync(fd);
        const inicio = Math.max(0, size - maxBytes);
        const bufer = Buffer.alloc(size - inicio);
        let leidos = 0;
        while (leidos < bufer.length) {
            const n = readSync(fd, bufer, leidos, bufer.length - leidos, inicio + leidos);
            if (n <= 0) break;
            leidos += n;
        }
        let texto = bufer.subarray(0, leidos).toString("utf8");
        if (inicio > 0) {
            const corte = texto.indexOf("\n");
            texto = corte === -1 ? "" : texto.slice(corte + 1);
        }
        return texto.split("\n").filter((l) => l.trim().length > 0);
    } catch {
        return [];
    } finally {
        if (fd !== null) {
            try {
                closeSync(fd);
            } catch {
                /* nada */
            }
        }
    }
}
