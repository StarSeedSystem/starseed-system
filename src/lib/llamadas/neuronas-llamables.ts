/**
 * Neuronas llamables y filas de llamada (NEU1116B · 2026-12-15) — PURO.
 * Determina cuáles neuronas pueden ser llamadas y con qué medio,
 * ordenando por posibilidad y nombre en español.
 * ═══════════════════════════════════════════════════════════════════════════════════
 * Este módulo NO importa ni lanza nada de Node, navegador ni Supabase.
 * Solo lógica determinista sobre interfaces de entrada.
 */

export interface NeuronaLlamable {
    id: string;
    nombre: string;
    enLinea: boolean;
    esEsteAparato: boolean;
    ultimaVez?: string;
    medios: {
        enlaceLocal: boolean;
        bluetooth: boolean;
        internet: boolean;
    };
}

export interface FilaLlamable {
    id: string;
    nombre: string;
    puedeLlamar: boolean;
    motivo: string;
    mejorMedio: "enlace-local" | "bluetooth" | "internet" | null;
    tipos: ("audio" | "video" | "pantalla")[];
}

function compararNombre(a: string, b: string): number {
    return Intl.Collator("es").compare(a, b);
}

export function filasLlamables(neuronas: readonly NeuronaLlamable[]): FilaLlamable[] {
    const candidatas = neuronas.filter((n) => !n.esEsteAparato);

    const filas = candidatas.map((n) => {
        if (!n.enLinea) {
            const motivo = n.ultimaVez
                ? `Desconectada · visto ${n.ultimaVez}`
                : "Desconectada";
            return {
                id: n.id,
                nombre: n.nombre,
                puedeLlamar: false,
                motivo,
                mejorMedio: null,
                tipos: [],
            };
        }

        const tieneMedio =
            n.medios.enlaceLocal || n.medios.bluetooth || n.medios.internet;

        if (!tieneMedio) {
            return {
                id: n.id,
                nombre: n.nombre,
                puedeLlamar: false,
                motivo: "Sin enlace con esa neurona",
                mejorMedio: null,
                tipos: [],
            };
        }

        let mejorMedio: "enlace-local" | "bluetooth" | "internet" | null = null;
        if (n.medios.enlaceLocal) {
            mejorMedio = "enlace-local";
        } else if (n.medios.bluetooth) {
            mejorMedio = "bluetooth";
        } else if (n.medios.internet) {
            mejorMedio = "internet";
        }

        const tipos: ("audio" | "video" | "pantalla")[] =
            mejorMedio === "bluetooth" ? ["audio", "video"] : ["audio", "video", "pantalla"];

        return {
            id: n.id,
            nombre: n.nombre,
            puedeLlamar: true,
            motivo: "",
            mejorMedio,
            tipos,
        };
    });

    return filas.sort((a, b) => {
        if (a.puedeLlamar !== b.puedeLlamar) {
            return a.puedeLlamar ? -1 : 1;
        }
        return compararNombre(a.nombre, b.nombre);
    });
}