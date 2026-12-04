import { readFile } from "fs/promises";
import { join } from "path";

let SALUD_PATH_OVERRIDE: string | null = null;

function getSaludPath(): string {
    if (SALUD_PATH_OVERRIDE) return SALUD_PATH_OVERRIDE;
    const RAIZ = process.cwd();
    return join(RAIZ, "starseed_memory_root", "salud", "estado.json");
}

export function __setSaludPathForTest(path: string | null): void {
    SALUD_PATH_OVERRIDE = path;
}

export interface ModeloSalud {
    modelo: string;
    ruta: string;
    timestamp: string;
    fallosConsecutivos: number;
}

export interface RutaSalud {
    fallosConsecutivos: number;
    ultimoExito: string | null;
    ultimoFallo: string | null;
    penalizadoHasta: string | null;
}

export interface LLMSaludDatos {
    modelos: Record<string, ModeloSalud>;
    rutas: Record<string, RutaSalud>;
    ultimoExitoGlobal: { modelo: string; ruta: string; timestamp: string } | null;
    orden?: string[];
    generadoEn: string;
}

const RUTAS_CONOCIDAS = [
    "freellmapi",
    "nim",
    "openrouter_free",
    "hermes",
    "antigravity",
];

async function leerSaludArchivo(): Promise<LLMSaludDatos | null> {
    try {
        const contenido = await readFile(getSaludPath(), "utf-8");
        const estado = JSON.parse(contenido);
        const modelosSalud = estado?.modelos_llm ?? {};
        const rutasSalud = estado?.rutas_llm ?? {};
        const ultimoExitoGlobal = modelosSalud.ultimo_exito ?? null;
        const fallosModelos = modelosSalud.fallos_consecutivos ?? {};

        const modelos: Record<string, ModeloSalud> = {};
        for (const [modelo, fallos] of Object.entries(fallosModelos)) {
            modelos[modelo] = {
                modelo,
                ruta: "",
                timestamp: "",
                fallosConsecutivos: fallos as number,
            };
        }
        if (ultimoExitoGlobal) {
            const existentes = modelos[ultimoExitoGlobal.modelo];
            modelos[ultimoExitoGlobal.modelo] = {
                modelo: ultimoExitoGlobal.modelo,
                ruta: ultimoExitoGlobal.ruta,
                timestamp: ultimoExitoGlobal.timestamp,
                fallosConsecutivos: existentes?.fallosConsecutivos ?? 0,
            };
        }

        const rutas: Record<string, RutaSalud> = {};
        for (const ruta of RUTAS_CONOCIDAS) {
            const rs = rutasSalud[ruta] ?? {};
            rutas[ruta] = {
                fallosConsecutivos: rs.fallos_consecutivos ?? 0,
                ultimoExito: rs.ultimo_exito ?? null,
                ultimoFallo: rs.ultimo_fallo ?? null,
                penalizadoHasta: rs.penalizado_hasta ?? null,
            };
        }

        return {
            modelos,
            rutas,
            ultimoExitoGlobal,
            generadoEn: new Date().toISOString(),
        };
    } catch {
        return null;
    }
}

export async function leerDatosLLMRouter(): Promise<LLMSaludDatos> {
    const datos = await leerSaludArchivo();
    if (!datos) {
        const rutas: Record<string, RutaSalud> = {};
        for (const ruta of RUTAS_CONOCIDAS) {
            rutas[ruta] = {
                fallosConsecutivos: 0,
                ultimoExito: null,
                ultimoFallo: null,
                penalizadoHasta: null,
            };
        }
        return {
            modelos: {},
            rutas,
            ultimoExitoGlobal: null,
            generadoEn: new Date().toISOString(),
        };
    }
    return datos;
}

export function rutaPenalizada(ruta: RutaSalud, ahora: Date): boolean {
    if (!ruta.penalizadoHasta) return false;
    try {
        const hasta = new Date(ruta.penalizadoHasta);
        return ahora < hasta;
    } catch {
        return false;
    }
}

export function obtenerOrdenRutasPorSalud(rutas: Record<string, RutaSalud>, ahora: Date): string[] {
    const puntuaciones: Array<{ ruta: string; puntuacion: number }> = [];

    for (const [ruta, estado] of Object.entries(rutas)) {
        if (rutaPenalizada(estado, ahora)) {
            puntuaciones.push({ ruta, puntuacion: -1000 });
            continue;
        }

        let puntuacion = 0;
        if (estado.ultimoExito) {
            try {
                const entonces = new Date(estado.ultimoExito);
                const minutosPasados = (ahora.getTime() - entonces.getTime()) / 60000;
                puntuacion = 100 * Math.pow(0.5, minutosPasados / 30);
            } catch {
                // ignore
            }
        }
        puntuacion -= estado.fallosConsecutivos * 10;
        puntuaciones.push({ ruta, puntuacion });
    }

    puntuaciones.sort((a, b) => b.puntuacion - a.puntuacion);
    return puntuaciones.map((p) => p.ruta);
}
