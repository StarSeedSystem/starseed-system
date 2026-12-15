/**
 * Neuronas llamables — lista de neuronas a las que se puede llamar con su mejor medio.
 * Módulo PURO: sin red, sin DOM, solo transforma la entrada que le pasa el llamador.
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

export function filasLlamables(neuronas: readonly NeuronaLlamable[]): FilaLlamable[] {
    const collator = new Intl.Collator("es");

    const filas = neuronas
        .filter((n) => !n.esEsteAparato)
        .map((n): FilaLlamable => {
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

            const tieneEnlaceLocal = n.medios.enlaceLocal;
            const tieneBluetooth = n.medios.bluetooth;
            const tieneInternet = n.medios.internet;

            if (!tieneEnlaceLocal && !tieneBluetooth && !tieneInternet) {
                return {
                    id: n.id,
                    nombre: n.nombre,
                    puedeLlamar: false,
                    motivo: "Sin enlace con esa neurona",
                    mejorMedio: null,
                    tipos: [],
                };
            }

            let mejorMedio: "enlace-local" | "bluetooth" | "internet";
            let tipos: ("audio" | "video" | "pantalla")[];

            if (tieneEnlaceLocal) {
                mejorMedio = "enlace-local";
                tipos = ["audio", "video", "pantalla"];
            } else if (tieneBluetooth) {
                mejorMedio = "bluetooth";
                tipos = ["audio", "video"];
            } else {
                mejorMedio = "internet";
                tipos = ["audio", "video", "pantalla"];
            }

            return {
                id: n.id,
                nombre: n.nombre,
                puedeLlamar: true,
                motivo: "",
                mejorMedio,
                tipos,
            };
        });

    filas.sort((a, b) => {
        if (a.puedeLlamar !== b.puedeLlamar) {
            return b.puedeLlamar ? 1 : -1;
        }
        const nombreCmp = collator.compare(a.nombre, b.nombre);
        if (nombreCmp !== 0) return nombreCmp;
        return a.id.localeCompare(b.id);
    });

    return filas;
}
