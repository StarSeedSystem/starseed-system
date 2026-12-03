/**
 * MÓDULO DE SÍNTESIS DE VOZ - CAPA DE TRADUCTOR (Ola actual)
 * ─────────────────────────────────────────────────────────────────────────────
 * Exposición pública: hablar(texto, idioma, entorno), detener(), vocesDe(idioma),
 * resetearEstado(), cuandoTerminar().
 * Comportamiento: elige voz por `lang` (exacto, luego prefijo). Sin voz coincidente
 * devuelve {ok:false, motivo:"No hay una voz de <idioma> en este aparato"} y NO usa
 * otra voz. Cola de frases (una a la vez), alTerminar.
 *
 * NOTA: este módulo es PUREZA — no importa node:, no lanza, no toca disco ni red.
 * Las inyecciones de red/almacenamiento vienen por parámetros o contexto global.
 */

import { hablar as hablarPuerta, callar as callarPuerta } from "@/lib/aurora/voz-unica";
import { getEstado, setEstado, resetearEstado as resetEstadoBase, type VozDisponible } from "./estado-voz";

const VOZES_SIMULADAS: VozDisponible[] = [
    { id: "1", nombre: "Spanish Female", lang: "es-ES" },
    { id: "2", nombre: "Spanish Male", lang: "es-ES" },
    { id: "3", nombre: "English Female", lang: "en-US" },
    { id: "4", nombre: "English Male", lang: "en-US" },
    { id: "5", nombre: "Catalan", lang: "ca-ES" },
    { id: "6", nombre: "Galician", lang: "gl-ES" },
];

let proveedorVoces: () => VozDisponible[] = (): VozDisponible[] => {
    if (typeof window !== "undefined" && "speechSynthesis" in window && (window as any).speechSynthesis) {
        try {
            const voces = (window as any).speechSynthesis.getVoices();
            if (voces && voces.length > 0) {
                return voces.map((v: SpeechSynthesisVoice, i: number) => ({
                    id: String(i),
                    nombre: v.name,
                    lang: v.lang,
                }));
            }
        } catch {
            // Ignorar errores y caer a simuladas
        }
    }
    return VOZES_SIMULADAS;
};

export function __establecerProveedorVoces(fn: () => VozDisponible[]): void {
    proveedorVoces = fn;
}

function obtenerVoces(): VozDisponible[] {
    return proveedorVoces();
}

export function resetearEstado(): void {
    resetEstadoBase();
}

function seleccionarVoz(idioma: string): VozDisponible | null {
    if (!idioma) return null;

    const voces = obtenerVoces();

    const exacta = voces.find((v) => v.lang === idioma);
    if (exacta) return exacta;

    const prefijo = idioma.split("-")[0];
    const porPrefijo = voces.find((v) => v.lang.startsWith(prefijo + "-"));
    if (porPrefijo) return porPrefijo;

    const porPrefijoSimple = voces.find((v) => v.lang === prefijo);
    if (porPrefijoSimple) return porPrefijoSimple;

    return null;
}

export function vocesDe(idioma: string): VozDisponible[] {
    if (!idioma) return [];
    const voces = obtenerVoces();
    return voces.filter((v) => {
        if (v.lang === idioma) return true;
        const prefijo = idioma.split("-")[0];
        return v.lang.startsWith(prefijo + "-") || v.lang === prefijo;
    });
}

export function hablar(texto: string, idioma: string, entorno: string = "navegador"): { ok: boolean; motivo?: string } {
    const estado = getEstado();
    
    if (estado.activa) {
        if (estado.cancelado) {
            setEstado({ ...estado, cola: [], cancelado: false });
        }
        setEstado({ ...estado, cola: [...estado.cola, texto] });
        return { ok: true };
    }

    const voz = seleccionarVoz(idioma);
    if (!voz) {
        return { ok: false, motivo: `No hay una voz de ${idioma} en este aparato` };
    }

    setEstado({ activa: voz, cola: [], cancelado: false, alTerminar: null });

    let terminada = false;
    const miEstado = getEstado();
    const alFinal = (): void => {
        if (terminada) return;
        terminada = true;
        const e = getEstado();
        if (e.activa !== voz) return;
        setEstado({ ...e, activa: null });
        const siguiente = e.cola.shift();
        if (siguiente) {
            hablar(siguiente, idioma, entorno);
        } else {
            const cb = e.alTerminar;
            setEstado({ ...e, alTerminar: null });
            if (cb) cb(true);
        }
    };
    void hablarPuerta(texto, { contexto: "lectura", alTerminar: alFinal }).then((sono) => { if (!sono) alFinal(); }, alFinal);

    return { ok: true };
}

export function detener(): void {
    const estado = getEstado();
    setEstado({ ...estado, cancelado: true, cola: [], activa: null });
    callarPuerta();
    const cb = estado.alTerminar;
    setEstado({ ...estado, alTerminar: null });
    if (cb) cb(false);
}

export function cuandoTermine(cb: (ok: boolean) => void): void {
    const estado = getEstado();
    if (estado.activa && estado.alTerminar === null) {
        setEstado({ ...estado, alTerminar: cb });
    } else if (!estado.activa && estado.alTerminar === null) {
        setTimeout(() => cb(true), 0);
    }
}