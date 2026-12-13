/**
 * Proponer un cambio a un archivo del canal (modelo PURO: sin node, sin disco; lo usan cliente y servidor).
 * El navegador NUNCA escribe el repo: calcula el diff, manda la propuesta y la persona la lleva por el canal
 * al director, que la encarga al enjambre con sus puertas. Contrato: `architecture/canales-espacios-de-trabajo-1212.md`.
 */
import { ENLACE_BIBLIOTECA_CAPA, type RaizCanal, type TipoArchivo } from "./espacio-canal";

export const TOPE_BYTES_EDITAR = 200 * 1024;
export const TOPE_NOTA = 500;

/* ───────────────────────────────── SHA-256 ───────────────────────────────── */

const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

/** SHA-256 en hexadecimal del texto en UTF-8. Pura (igual que `node:crypto`), para que cliente y servidor coincidan. */
export function sha256Texto(texto: string): string {
    const datos = new TextEncoder().encode(texto);
    const largo = datos.length;
    const total = (((largo + 9 + 63) >> 6) << 6);
    const bloque = new Uint8Array(total);
    bloque.set(datos);
    bloque[largo] = 0x80;
    const vista = new DataView(bloque.buffer);
    vista.setUint32(total - 8, Math.floor((largo * 8) / 0x100000000), false);
    vista.setUint32(total - 4, (largo * 8) >>> 0, false);
    const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
    const w = new Uint32Array(64);
    const rotd = (x: number, n: number) => (x >>> n) | (x << (32 - n));
    for (let i = 0; i < total; i += 64) {
        for (let t = 0; t < 16; t++) w[t] = vista.getUint32(i + t * 4, false);
        for (let t = 16; t < 64; t++) {
            const s0 = rotd(w[t - 15], 7) ^ rotd(w[t - 15], 18) ^ (w[t - 15] >>> 3);
            const s1 = rotd(w[t - 2], 17) ^ rotd(w[t - 2], 19) ^ (w[t - 2] >>> 10);
            w[t] = (w[t - 16] + s0 + w[t - 7] + s1) >>> 0;
        }
        let [a, b, c, d, e, f, g, hh] = h;
        for (let t = 0; t < 64; t++) {
            const S1 = rotd(e, 6) ^ rotd(e, 11) ^ rotd(e, 25);
            const ch = (e & f) ^ (~e & g);
            const t1 = (hh + S1 + ch + K[t] + w[t]) >>> 0;
            const S0 = rotd(a, 2) ^ rotd(a, 13) ^ rotd(a, 22);
            const mj = (a & b) ^ (a & c) ^ (b & c);
            const t2 = (S0 + mj) >>> 0;
            hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
        }
        h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += hh;
    }
    return Array.from(h, (x) => x.toString(16).padStart(8, "0")).join("");
}

/* ───────────────────────────────── Diff ───────────────────────────────── */

export type TipoLineaDiff = "igual" | "anade" | "quita";
export interface LineaDiff {
    tipo: TipoLineaDiff;
    texto: string;
}

const TOPE_CELDAS_LCS = 4_000_000;

/**
 * Diff por líneas (se parte por «\n»; un «\r» final cuenta como parte de la línea, así que un cambio de
 * finales de línea SE VE como cambio). Quita el prefijo y el sufijo comunes y hace LCS solo en el medio;
 * si el medio es enorme, lo da entero como cambiado (nunca bloquea la pantalla).
 */
export function diffLineas(antes: string, despues: string): LineaDiff[] {
    const A = antes.split("\n");
    const B = despues.split("\n");
    let ini = 0;
    while (ini < A.length && ini < B.length && A[ini] === B[ini]) ini++;
    let finA = A.length;
    let finB = B.length;
    while (finA > ini && finB > ini && A[finA - 1] === B[finB - 1]) { finA--; finB--; }
    const salida: LineaDiff[] = [];
    for (let i = 0; i < ini; i++) salida.push({ tipo: "igual", texto: A[i] });
    const n = finA - ini;
    const m = finB - ini;
    if (n * m > TOPE_CELDAS_LCS) {
        for (let i = ini; i < finA; i++) salida.push({ tipo: "quita", texto: A[i] });
        for (let j = ini; j < finB; j++) salida.push({ tipo: "anade", texto: B[j] });
    } else if (n > 0 || m > 0) {
        const ancho = m + 1;
        const t = new Uint32Array((n + 1) * ancho);
        for (let i = n - 1; i >= 0; i--) {
            for (let j = m - 1; j >= 0; j--) {
                t[i * ancho + j] = A[ini + i] === B[ini + j]
                    ? t[(i + 1) * ancho + j + 1] + 1
                    : Math.max(t[(i + 1) * ancho + j], t[i * ancho + j + 1]);
            }
        }
        let i = 0;
        let j = 0;
        while (i < n && j < m) {
            if (A[ini + i] === B[ini + j]) { salida.push({ tipo: "igual", texto: A[ini + i] }); i++; j++; }
            else if (t[(i + 1) * ancho + j] >= t[i * ancho + j + 1]) { salida.push({ tipo: "quita", texto: A[ini + i] }); i++; }
            else { salida.push({ tipo: "anade", texto: B[ini + j] }); j++; }
        }
        while (i < n) { salida.push({ tipo: "quita", texto: A[ini + i] }); i++; }
        while (j < m) { salida.push({ tipo: "anade", texto: B[ini + j] }); j++; }
    }
    for (let i = finA; i < A.length; i++) salida.push({ tipo: "igual", texto: A[i] });
    return salida;
}

export function contarCambios(lineas: LineaDiff[]): { anadidas: number; quitadas: number; total: number } {
    let anadidas = 0;
    let quitadas = 0;
    for (const l of lineas) {
        if (l.tipo === "anade") anadidas++;
        else if (l.tipo === "quita") quitadas++;
    }
    return { anadidas, quitadas, total: anadidas + quitadas };
}

/** Diff unificado (formato de `git diff`, 3 líneas de contexto). Vacío si no hay cambios. */
export function diffUnificado(ruta: string, antes: string, despues: string, contexto = 3): string {
    const lineas = diffLineas(antes, despues);
    const cambiadas: number[] = [];
    lineas.forEach((l, i) => { if (l.tipo !== "igual") cambiadas.push(i); });
    if (cambiadas.length === 0) return "";
    // acumulados: líneas del original / del nuevo vistas antes de cada posición
    const viejas = new Array<number>(lineas.length + 1).fill(0);
    const nuevas = new Array<number>(lineas.length + 1).fill(0);
    lineas.forEach((l, i) => {
        viejas[i + 1] = viejas[i] + (l.tipo !== "anade" ? 1 : 0);
        nuevas[i + 1] = nuevas[i] + (l.tipo !== "quita" ? 1 : 0);
    });
    const tramos: Array<[number, number]> = [];
    for (const c of cambiadas) {
        const desde = Math.max(0, c - contexto);
        const hasta = Math.min(lineas.length - 1, c + contexto);
        const ultimo = tramos[tramos.length - 1];
        if (ultimo && desde <= ultimo[1] + 1) ultimo[1] = Math.max(ultimo[1], hasta);
        else tramos.push([desde, hasta]);
    }
    const out: string[] = [`--- a/${ruta}`, `+++ b/${ruta}`];
    for (const [d, h] of tramos) {
        const cuentaV = viejas[h + 1] - viejas[d];
        const cuentaN = nuevas[h + 1] - nuevas[d];
        const iniV = cuentaV === 0 ? viejas[d] : viejas[d] + 1;
        const iniN = cuentaN === 0 ? nuevas[d] : nuevas[d] + 1;
        out.push(`@@ -${iniV},${cuentaV} +${iniN},${cuentaN} @@`);
        for (let i = d; i <= h; i++) {
            const l = lineas[i];
            out.push((l.tipo === "anade" ? "+" : l.tipo === "quita" ? "-" : " ") + l.texto);
        }
    }
    return out.join("\n") + "\n";
}

/* ─────────────────────────────── Propuestas ─────────────────────────────── */

export type EstadoPropuesta = "propuesta";

export interface PropuestaGuardada {
    id: string;
    canal: string;
    ruta: string;
    base_sha256: string;
    diff_unificado: string;
    nuevo: string;
    nota: string;
    quien: string;
    t: string;
    estado: EstadoPropuesta;
}

/** Lo que se muestra de una propuesta en la lista (sin el contenido nuevo). */
export interface ResumenPropuesta {
    id: string;
    estado: string;
    t: string;
    nota: string;
    lineas: number;
}

export const PATRON_ID_PROPUESTA = /^PR-\d{14}-[a-z0-9]{6}$/;

export function textoParaElCanal(id: string, ruta: string, nota: string, lineas: number): string {
    const limpia = nota.trim().replace(/\s+/g, " ") || "sin nota";
    return `Aplica la propuesta \`${id}\` a \`${ruta}\`: ${limpia}. (${lineas} ${lineas === 1 ? "línea cambiada" : "líneas cambiadas"}; el diff está en mando/canales/propuestas/${id}.json)`;
}

/* ───────────────────────────── Abrir con… ───────────────────────────── */

export interface EnlaceHerramienta {
    id: string;
    texto: string;
    href: string;
    /** Qué hace de verdad el enlace con este archivo. */
    nota: string;
}

/**
 * Herramientas REALES del OS para un archivo. Solo se pasa el archivo por URL donde la herramienta lo lee
 * (hoy: la Biblioteca para la capa). `/protomolecula`, `/design-canvas` y `/pizarras` ignoran `?capa=&ruta=`,
 * así que el enlace lo dice y no finge cargarlo. Habilidades por tipo de archivo: no existe esa lista.
 */
export function herramientasParaArchivo(raiz: RaizCanal, ruta: string, clase: TipoArchivo): EnlaceHerramienta[] {
    const lista: EnlaceHerramienta[] = [];
    if (raiz.fuente === "capa") {
        const dentro = ruta.startsWith(raiz.ruta + "/") ? ruta.slice(raiz.ruta.length + 1) : "";
        const carpeta = dentro.includes("/") ? dentro.slice(0, dentro.lastIndexOf("/")) : "";
        lista.push({
            id: "biblioteca",
            texto: "Abrir en la Biblioteca",
            href: carpeta ? `${ENLACE_BIBLIOTECA_CAPA}&ruta=${encodeURIComponent(carpeta)}` : ENLACE_BIBLIOTECA_CAPA,
            nota: "Se abre en la carpeta de este archivo.",
        });
    }
    if (clase === "imagen") {
        lista.push({ id: "design-canvas", texto: "Abrir el Design canvas (hay que cargar el archivo allí)", href: "/design-canvas", nota: "No recibe el archivo por el enlace." });
        lista.push({ id: "pizarras", texto: "Abrir las Pizarras (hay que cargar el archivo allí)", href: "/pizarras", nota: "No recibe el archivo por el enlace." });
    }
    lista.push({ id: "protomolecula", texto: "Abrir la Protomolécula (hay que cargar el archivo allí)", href: "/protomolecula", nota: "No recibe el archivo por el enlace." });
    lista.push({ id: "habilidades", texto: "Ver las habilidades del OS", href: "/habilidades", nota: "Lista general: no se filtra por tipo de archivo." });
    return lista;
}
