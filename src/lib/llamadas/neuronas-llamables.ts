/**
 * Neuronasllamables — quién se puede llamar y por medio (NEU1116B · 2026-12-15) — PURO.
 * ══════════════════════════════════════════════════════════════════════════════════
 * Determina de forma determinista qué neuronas son llamables, el mejor medio y los tipos
 * de llamada disponibles, sin depender de red ni almacenamiento.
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

function collator(): Intl.Collator {
    return new Intl.Collator("es", { sensitivity: "base" });
}

function tieneAlgúnMedio(m: NeuronaLlamable["medios"]): boolean {
    return m.enlaceLocal || m.bluetooth || m.internet;
}

function determinarMejorMedio(m: NeuronaLlamable["medios"]): "enlace-local" | "bluetooth" | "internet" | null {
    if (m.enlaceLocal) return "enlace-local";
    if (m.bluetooth) return "bluetooth";
    if (m.internet) return "internet";
    return null;
}

function determinarTipos(m: NeuronaLlamable["medios"], bluetoothSolo: boolean): ("audio" | "video" | "pantalla")[] {
    if (!tieneAlgúnMedio(m)) return [];
    if (bluetoothSolo) return ["audio", "video"];
    return ["audio", "video", "pantalla"];
}

export function filasLlamables(neuronas: readonly NeuronaLlamable[]): FilaLlamable[] {
    const resultado: FilaLlamable[] = [];

    for (const n of neuronas) {
        if (n.esEsteAparato) continue;

        const puedeLlamar = n.enLinea && tieneAlgúnMedio(n.medios);

        let motivo = "";
        if (!puedeLlamar) {
            if (!n.enLinea) {
                motivo = n.ultimaVez
                    ? `Desconectada · vista ${n.ultimaVez}`
                    : "Desconectada";
            } else {
                motivo = "Sin enlace con esa neurona";
            }
        }

        const mejorMedio = determinarMejorMedio(n.medios);
        const bluetoothSolo = n.medios.bluetooth && !n.medios.enlaceLocal && !n.medios.internet;
        const tipos = determinarTipos(n.medios, bluetoothSolo);

        resultado.push({
            id: n.id,
            nombre: n.nombre,
            puedeLlamar,
            motivo: puedeLlamar ? "" : motivo,
            mejorMedio,
            tipos,
        });
    }

    const ordenadas = [...resultado].sort((a, b) => {
        if (a.puedeLlamar !== b.puedeLlamar) return a.puedeLlamar ? -1 : 1;
        return collator().compare(a.nombre, b.nombre);
    });

    return ordenadas;
}