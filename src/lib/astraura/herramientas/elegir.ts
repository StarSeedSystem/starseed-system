/**
 * Qué herramienta pide una frase, decidido por capas antes de llamar al modelo grande (REP1222G):
 * regla (0 ms) → Needle y Laya a la vez, con tope de tiempo → la lista corta para el modelo grande.
 * Solo SUGIERE: la acción la sigue emitiendo Astraura y conserva sus permisos y confirmaciones.
 * PURO: los motores llegan inyectados. Contrato: architecture/reparto-modelos-malla-1222.md §8.
 */
import { consensuar } from "@/lib/astraura/laya/consenso";

export type OrigenHerramienta = "os" | "red" | "biblioteca" | "metagenesis";

export interface HerramientaOs {
    id: string;
    nombre: string;
    /** Para qué sirve, en una frase: es lo que leen Needle y Laya. */
    para: string;
    /** Palabras o frases con las que se pide. */
    claves: string[];
    /** Directiva exacta de Astraura (`src/lib/aurora/actions.ts`). */
    directiva: string;
    origen: OrigenHerramienta;
}

export type CapaHerramienta = "regla" | "needle" | "laya" | "ambos";
export interface EleccionHerramienta {
    /** null: ninguna capa está segura; decide el modelo grande entre las `candidatas`. */
    elegida: HerramientaOs | null;
    capa: CapaHerramienta | null;
    candidatas: HerramientaOs[];
}

export interface Voto {
    id: string;
    confianza: number;
}
export type Motor = (frase: string, opciones: readonly HerramientaOs[]) => Promise<Voto | null>;

export const MAX_CANDIDATAS = 5;
/** Lo más que espera un turno a las capas pequeñas. */
export const PLAZO_CAPAS_MS = 1500;
const UMBRAL = 0.6;

const norm = (s: string) => ` ${s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim()} `;

export const navegar = (ruta: string) => `[[ACCION: navegar ${JSON.stringify({ ruta })}]]`;

/** Lo que mueve aparatos y datos por la red propia. El camino y las antenas los elige la malla, no Astraura. */
export const HERRAMIENTAS_RED: readonly HerramientaOs[] = [
    { id: "red-control-remoto", nombre: "Control remoto", para: "Ver o manejar a distancia la pantalla de otro aparato propio", claves: ["control remoto", "controla mi", "controlar mi", "controla la", "controlar la", "maneja mi", "manejar mi", "a distancia", "ver la pantalla de"], directiva: '[[ACCION: controlar_neurona {"nombre":"nombre del aparato"}]]', origen: "red" },
    { id: "red-enviar", nombre: "Enviar por la malla", para: "Mandar archivos directamente a otro aparato, por las antenas que haya libres", claves: ["envia el archivo", "enviar archivo", "enviar un archivo", "manda el archivo", "mandar un archivo", "pasa el archivo", "pasar archivos", "transmitir", "transmision", "p2p", "multiantena"], directiva: navegar("/red-mesh"), origen: "red" },
    { id: "red-antenas", nombre: "Antenas y señales", para: "Ver las antenas, los enlaces y qué señal usa cada conexión", claves: ["antena", "antenas", "senales", "bluetooth", "wifi directo", "lora"], directiva: navegar("/senales"), origen: "red" },
    { id: "red-malla", nombre: "Red Mesh", para: "Ver las neuronas y nodos conectados y el mapa de la malla", claves: ["red mesh", "malla", "mis neuronas", "mis nodos", "nodos conectados"], directiva: navegar("/red-mesh"), origen: "red" },
    { id: "red-llamar", nombre: "Llamadas", para: "Hacer una llamada o videollamada a una persona o a otro aparato", claves: ["llama a", "llamar a", "llamada", "videollamada"], directiva: navegar("/llamadas"), origen: "red" },
];

/** Las que tienen alguna clave en la frase, de más a menos parecidas. Una clave de varias palabras pesa más. */
export function candidatas(frase: string, herramientas: readonly HerramientaOs[]): { h: HerramientaOs; puntos: number }[] {
    const f = norm(frase);
    const vistas = new Set<string>();
    return herramientas
        .map((h) => ({
            h,
            puntos: Math.max(0, ...[h.nombre, ...h.claves].map((k) => {
                const n = norm(k);
                return n.trim().length > 2 && f.includes(n) ? n.trim().split(" ").length * 10 + Math.min(9, n.length / 3) : 0;
            })),
        }))
        .filter((c) => c.puntos > 0)
        .sort((a, b) => b.puntos - a.puntos)
        .filter(({ h }) => !vistas.has(h.directiva) && Boolean(vistas.add(h.directiva)))
        .slice(0, MAX_CANDIDATAS);
}

/** Una pregunta o una charla no es una orden: solo se mira la lista si la frase pide hacer algo. */
export const pideActuar = (frase: string) =>
    /\b(abr|muestr|mostr|ensen|llev|ve a|ir a|entra|pon|activ|enciend|inici|empiez|lanz|us[ae]|control|manej|envi|mand|pas[ae]|transmit|llam|conect|busc|cre[ae]|instal|quiero|necesito|puedes)/.test(norm(frase));

const conTope = <T>(p: Promise<T>, ms: number): Promise<T | null> => {
    let reloj: ReturnType<typeof setTimeout> | undefined;
    return Promise.race([p.catch(() => null), new Promise<null>((r) => { reloj = setTimeout(() => r(null), ms); })]).finally(() => clearTimeout(reloj));
};

export async function elegirHerramienta(
    frase: string,
    herramientas: readonly HerramientaOs[],
    motores: { needle?: Motor; laya?: Motor } = {},
    plazoMs = PLAZO_CAPAS_MS,
): Promise<EleccionHerramienta> {
    const nada: EleccionHerramienta = { elegida: null, capa: null, candidatas: [] };
    if (!pideActuar(frase)) return nada;
    const lista = candidatas(frase, herramientas);
    if (!lista.length) return nada;
    const opciones = lista.map((c) => c.h);
    // Una sola, o una con una frase entera cuando las demás solo comparten una palabra: no hay duda.
    if (lista.length === 1 || lista[0].puntos - lista[1].puntos >= 10) return { elegida: opciones[0], capa: "regla", candidatas: opciones };
    const [n, l] = await Promise.all([motores.needle, motores.laya].map((m) => (m ? conTope(m(frase, opciones), plazoMs) : null)));
    const v = consensuar({
        pequeno: { respuesta: n?.id ?? "", motor: "needle", confianza: n?.confianza },
        laya: l ? { respuesta: l.id, answer_confidence: l.confianza } : null,
        umbral: UMBRAL,
    });
    const elegida = v.accion === "aceptar" ? (opciones.find((h) => h.id === v.decision) ?? null) : null;
    const capa = v.quien === "pequeno" ? "needle" : v.quien === "ninguno" ? null : v.quien;
    return { elegida, capa: elegida ? capa : null, candidatas: opciones };
}

/** Lo que lee el modelo que contesta. "" si no hay nada que sugerir. */
export function pistaParaPrompt(e: EleccionHerramienta): string {
    const linea = (h: HerramientaOs) => `- ${h.nombre}: ${h.para}. ${h.directiva}`;
    if (e.elegida) return `HERRAMIENTA SUGERIDA para esta petición (úsala si es lo que pide; si no, ignórala):\n${linea(e.elegida)}`;
    if (e.candidatas.length) return `HERRAMIENTAS POSIBLES para esta petición (elige una solo si encaja; si dudas, pregunta):\n${e.candidatas.map(linea).join("\n")}`;
    return "";
}
