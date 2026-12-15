/**
 * Búsqueda de texto en los archivos de un canal de MetaGenesis.
 * Módulo puro: sin node:*, sin disco, sin red.
 * Contrato: `architecture/canales-espacios-de-trabajo-1212.md`.
 */
import type { IdCanalEspacio } from "./espacio-canal";
import { rutaPermitida } from "./espacio-canal";

export const TOPE_COINCIDENCIAS = 50;
export const TOPE_CONSULTA = 80;

export function normalizarConsulta(q: unknown): string | null {
    if (typeof q !== "string") return null;
    const recortado = q.trim();
    if (recortado.length === 0) return null;
    if (recortado.length < 2 || recortado.length > TOPE_CONSULTA) return null;
    if (recortado.includes("\0") || /[\x00-\x1F\x7F]/.test(recortado)) return null;
    return recortado;
}

export interface Coincidencia {
    ruta: string;
    linea: number;
    texto: string;
}

export function parsearGrep(salida: string, canal: IdCanalEspacio): Coincidencia[] {
    const lineas = salida.split("\n").filter((l) => l.trim().length > 0);
    const resultado: Coincidencia[] = [];
    const recortarTexto = (t: string): string => {
        t = t.replace(/\t/g, " ");
        if (t.length > 200) t = t.slice(0, 200);
        return t;
    };
    for (const linea of lineas) {
        const dosPuntos = linea.indexOf(":");
        if (dosPuntos === -1) continue;
        const tresPuntos = linea.indexOf(":", dosPuntos + 1);
        if (tresPuntos === -1) continue;
        const ruta = linea.slice(0, dosPuntos);
        const resto = linea.slice(dosPuntos + 1);
        const numPunto = resto.indexOf(":");
        if (numPunto === -1) continue;
        const numStr = resto.slice(0, numPunto);
        const numero = parseInt(numStr, 10);
        if (!Number.isInteger(numero) || numero < 0) continue;
        const textoCompleto = linea.replace(/\\/g, "/");
        if (!rutaPermitida(canal, ruta)) continue;
        const nombre = ruta.split("/").pop() ?? "";
        if (nombreProhibido(nombre)) continue;
        resultado.push({ ruta, linea: numero, texto: recortarTexto(textoCompleto) });
        if (resultado.length >= TOPE_COINCIDENCIAS) break;
    }
    return resultado;
}

function nombreProhibido(nombre: string): boolean {
    const n = nombre.toLowerCase();
    const SEGMENTOS = new Set([".git", "node_modules", ".ssh", ".gnupg", "claves", "keys", "secrets", "credentials", "credenciales"]);
    const PATRONES: RegExp[] = [
        /^\.env/,
        /\.pem$/,
        /\.key$/,
        /\.p12$/,
        /\.pfx$/,
        /credential/,
        /backup_code/,
        /^id_(rsa|ed25519|ecdsa|dsa)/,
    ];
    if (SEGMENTOS.has(n)) return true;
    if (PATRONES.some((p) => p.test(n))) return true;
    return false;
}

export function agruparPorArchivo(c: Coincidencia[]): { ruta: string; coincidencias: Coincidencia[] }[] {
    const grupos = new Map<string, Coincidencia[]>();
    for (const item of c) {
        const existente = grupos.get(item.ruta);
        if (existente) {
            existente.push(item);
        } else {
            grupos.set(item.ruta, [item]);
        }
    }
    const resultado: { ruta: string; coincidencias: Coincidencia[] }[] = [];
    const visto = new Set<string>();
    for (const item of c) {
        if (!visto.has(item.ruta)) {
            visto.add(item.ruta);
            resultado.push({ ruta: item.ruta, coincidencias: grupos.get(item.ruta)! });
        }
    }
    return resultado;
}

export function resaltar(texto: string, consulta: string): { texto: string; resaltado: boolean }[] {
    if (consulta.length === 0) return [{ texto, resaltado: false }];
    const textoMinus = texto.toLowerCase();
    const consultaMinus = consulta.toLowerCase();
    const resultado: { texto: string; resaltado: boolean }[] = [];
    let pos = 0;
    let indice = textoMinus.indexOf(consultaMinus, pos);
    while (indice !== -1) {
        if (indice > pos) {
            resultado.push({ texto: texto.slice(pos, indice), resaltado: false });
        }
        resultado.push({ texto: texto.slice(indice, indice + consulta.length), resaltado: true });
        pos = indice + consulta.length;
        indice = textoMinus.indexOf(consultaMinus, pos);
    }
    if (pos <= texto.length) {
        resultado.push({ texto: texto.slice(pos), resaltado: false });
    }
    return resultado;
}