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

type VozDisponible = {
    id: string;
    nombre: string;
    lang: string;
};

/** Estado interno del módulo de voz. */
interface EstadoVoz {
    /** La voz actualmente activa, o null si nadie habla. */
    activa: VozDisponible | null;
    /** Cola de frases pendientes (máx. 1 por la regla "una a la vez"). */
    cola: string[];
    /** Control de interrupción. */
    cancelado: boolean;
    /** Callback llamado cuando termina una frase. */
    alTerminar: ((ok: boolean) => void) | null;
}

/** Voces simuladas del navegador (para tests con speechSynthesis falso). */
const VOZES_SIMULADAS: VozDisponible[] = [
    { id: "1", nombre: "Spanish Female", lang: "es-ES" },
    { id: "2", nombre: "Spanish Male", lang: "es-ES" },
    { id: "3", nombre: "English Female", lang: "en-US" },
    { id: "4", nombre: "English Male", lang: "en-US" },
    { id: "5", nombre: "Catalan", lang: "ca-ES" },
    { id: "6", nombre: "Galician", lang: "gl-ES" },
];

/** Estado singleton (solo un hilo hablante a la vez). */
let estado: EstadoVoz = {
    activa: null,
    cola: [],
    cancelado: false,
    alTerminar: null,
};

/**
 * Reinicia el estado interno del módulo. Útil para tests: pone el estado
 * en su valor inicial como si fuera una nueva instancia.
 */
export function resetearEstado(): void {
    estado = {
        activa: null,
        cola: [],
        cancelado: false,
        alTerminar: null,
    };
}

/**
 * Selecciona la voz cuyo `lang` coincida con el idioma solicitado.
 * Primero busca coincidencia exacta, luego busca por prefijo (ej. "es" coincide
 * con "es-ES", "es-MX", etc.). Si no hay coincidencia, devuelve null.
 */
function seleccionarVoz(idioma: string): VozDisponible | null {
    if (!idioma) return null;

    const voces = typeof window !== "undefined" && "speechSynthesis" in window && window.speechSynthesis
        ? (window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [])
        : VOZES_SIMULADAS;

    const todas = Array.isArray(voces) ? voces : VOZES_SIMULADAS;

    const exacta = todas.find((v) => v.lang === idioma);
    if (exacta) return exacta;

    const prefijo = idioma.split("-")[0];
    const porPrefijo = todas.find((v) => v.lang.startsWith(prefijo + "-"));
    if (porPrefijo) return porPrefijo;

    const porPrefijoSimple = todas.find((v) => v.lang === prefijo);
    if (porPrefijoSimple) return porPrefijoSimple;

    return null;
}

/**
 * Obtiene las voces disponibles para un idioma dado.
 * Devuelve un array vacío si no hay voces de ese idioma.
 */
export function vocesDe(idioma: string): VozDisponible[] {
    if (!idioma) return [];
    const voces = typeof window !== "undefined" && "speechSynthesis" in window && window.speechSynthesis
        ? (window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [])
        : VOZES_SIMULADAS;

    const todas = Array.isArray(voces) ? voces : VOZES_SIMULADAS;
    return todas.filter((v) => {
        if (v.lang === idioma) return true;
        const prefijo = idioma.split("-")[0];
        return v.lang.startsWith(prefijo + "-") || v.lang === prefijo;
    });
}

/**
 * Habla el texto en el idioma especificado.
 * - Si ya hay una frase sonando, la nueva se encola (una a la vez).
 * - Si no hay voz para ese idioma, devuelve {ok:false, motivo}.
 * - Llama al callback alTerminar cuando la frase termina.
 */
export function hablar(texto: string, idioma: string, entorno: string = "navegador"): { ok: boolean; motivo?: string } {
    if (estado.activa) {
        if (estado.cancelado) {
            estado.cola = [];
            estado.cancelado = false;
        }
        estado.cola.push(texto);
        return { ok: true };
    }

    const voz = seleccionarVoz(idioma);
    if (!voz) {
        return { ok: false, motivo: `No hay una voz de ${idioma} en este aparato` };
    }

    estado.activa = voz;
    estado.cancelado = false;
    estado.cola = [];

    if (typeof window !== "undefined" && "speechSynthesis" in window && window.speechSynthesis) {
        const synth = window.speechSynthesis;
        const u = new SpeechSynthesisUtterance(texto);
        u.lang = voz.lang;
        const vocesDisponibles = synth.getVoices();
        u.voice = vocesDisponibles.find((vv: SpeechSynthesisVoice) => vv.lang === voz.lang) || undefined;

        const onend = () => {
            synth.cancel();
            estado.activa = null;
            const siguiente = estado.cola.shift();
            if (siguiente) {
                hablar(siguiente, idioma, entorno);
            } else {
                const cb = estado.alTerminar;
                estado.alTerminar = null;
                if (cb) cb(true);
            }
        };

        u.onend = onend;
        synth.speak(u);
    } else {
        setTimeout(() => {
            estado.activa = null;
            const siguiente = estado.cola.shift();
            if (siguiente) {
                hablar(siguiente, idioma, entorno);
            } else {
                const cb = estado.alTerminar;
                estado.alTerminar = null;
                if (cb) cb(true);
            }
        }, 10);
    }

    return { ok: true };
}

/**
 * Detiene la habla en curso y vacía la cola.
 * Llama al callback alTerminar con `false` para indicar interrupción.
 */
export function detener(): void {
    estado.cancelado = true;
    estado.cola = [];
    if (typeof window !== "undefined" && "speechSynthesis" in window && window.speechSynthesis) {
        window.speechSynthesis.cancel();
    }
    estado.activa = null;
    const cb = estado.alTerminar;
    estado.alTerminar = null;
    if (cb) cb(false);
}

/**
 * Programa un callback que se ejecutará cuando la frase actual termine.
 * Si no hay frase sonando, invoca el callback inmediatamente con `true`.
 */
export function cuandoTermine(cb: (ok: boolean) => void): void {
    if (estado.activa && estado.alTerminar === null) {
        estado.alTerminar = cb;
    } else if (!estado.activa && estado.alTerminar === null) {
        setTimeout(() => cb(true), 0);
    }
}