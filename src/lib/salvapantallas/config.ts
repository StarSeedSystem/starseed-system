/**
 * Salvapantallas y bloqueo automático de la pantalla (SAL1224): qué se guarda y cómo se resuelve.
 * Contrato: architecture/salvapantallas-1224.md. Módulo puro (sin DOM); el almacén vive en `almacen.ts`.
 *
 * Dos cosas distintas en la misma clave:
 *   · `diseno`: qué se ve. Es de la cuenta; una neurona puede llevar el suyo propio.
 *   · `tiempos`: cuándo salta y cuándo se apaga. Siempre de cada neurona (un teléfono no descansa como una pantalla fija).
 */

export type TipoSalva = "fondo" | "animacion" | "video" | "fotos" | "widgets" | "app" | "programa";
export type EscenaId = "constelacion" | "aurora" | "hiperespacio" | "oceano" | "orbitas" | "caleidoscopio" | "luciernagas" | "glifos";
export type EstiloReloj = "digital" | "fino" | "apilado" | "analogico" | "orbital" | "palabras";
export type PosicionReloj =
    | "arriba-izquierda" | "arriba" | "arriba-derecha"
    | "izquierda" | "centro" | "derecha"
    | "abajo-izquierda" | "abajo" | "abajo-derecha";
export type LetraReloj = "titulares" | "cuerpo" | "codigo" | "serif";
export type FechaReloj = "ninguna" | "corta" | "larga";

export interface RelojSalva {
    visible: boolean;
    estilo: EstiloReloj;
    posicion: PosicionReloj;
    /** Alto relativo, 1 = normal. */
    tamano: number;
    color: string;
    opacidad: number;
    brillo: boolean;
    letra: LetraReloj;
    doceHoras: boolean;
    segundos: boolean;
    fecha: FechaReloj;
    /** Frase propia bajo el reloj. */
    mensaje: string;
}

export interface AmbienteSalva {
    /** 0 = sin oscurecer (de fábrica), 0.8 = casi negro. */
    oscurecer: number;
    /** Desenfoque del contenido, en px. */
    desenfoque: number;
    /** 1 = colores tal cual. */
    saturacion: number;
    /** Mueve el reloj unos píxeles cada minuto para que la pantalla no se marque. */
    proteger: boolean;
}

export interface MedioSalva {
    /** Enlace https, o un id de archivo guardado en este aparato (`archivos.ts`). */
    clase: "enlace" | "archivo";
    valor: string;
    nombre: string;
}

export interface DisenoSalva {
    tipo: TipoSalva;
    reloj: RelojSalva;
    ambiente: AmbienteSalva;
    animacion: { escena: EscenaId; colores: string[]; velocidad: number; cantidad: number; alternarMin: number };
    video: { medio: MedioSalva | null; ajuste: "llenar" | "completo"; sonido: boolean };
    fotos: { medios: MedioSalva[]; segundos: number; movimiento: boolean; mezclar: boolean };
    widgets: { tipos: string[] };
    app: { id: string | null; enlace: string };
    programa: { medio: MedioSalva | null };
    /** Con sí, se puede tocar y usar lo que se ve; se sale con el botón o con Escape. */
    interactivo: boolean;
}

export interface TiemposPantalla {
    /** El salvapantallas salta solo. */
    salvapantallas: boolean;
    /** Minutos sin uso para que salte. */
    esperaMin: number;
    /** Encendido: la pantalla descansa. Apagado: se queda encendida mientras StarSeed está a la vista. */
    bloqueo: boolean;
    /** Minutos sin uso para apagarla. 0 = cuando lo decida el aparato. */
    apagarMin: number;
    /** Si hay PIN, contraseña o huella, pedirlo al volver de la pantalla apagada. */
    pedirClave: boolean;
}

export interface AlmacenSalva {
    v: 1;
    diseno: DisenoSalva;
    neuronas: Record<string, { tiempos?: TiemposPantalla; diseno?: DisenoSalva }>;
}

export const CLAVE_SALVA = "starseed.salvapantallas.v1";
export const EVENTO_SALVA_CONFIG = "starseed:salvapantallas-config";
/** `window.dispatchEvent(new Event(EVENTO_SALVA_VER))` lo muestra al momento. */
export const EVENTO_SALVA_VER = "starseed:salvapantallas";

/** Nombre del marco donde corre una app: dentro, StarSeed no monta el dock ni los orbes (`solo-fuera-de-consola.tsx`). */
export const MARCO_SALVA = "starseed-salvapantallas";

export const MAX_WIDGETS = 6;
export const MAX_FOTOS = 60;

export const TIEMPOS_FABRICA: TiemposPantalla = { salvapantallas: false, esperaMin: 5, bloqueo: true, apagarMin: 0, pedirClave: true };

export const DISENO_FABRICA: DisenoSalva = {
    tipo: "fondo",
    reloj: {
        visible: true, estilo: "digital", posicion: "centro", tamano: 1, color: "#ffffff", opacidad: 0.95, brillo: true,
        letra: "titulares", doceHoras: false, segundos: false, fecha: "larga", mensaje: "",
    },
    ambiente: { oscurecer: 0, desenfoque: 0, saturacion: 1, proteger: true },
    animacion: { escena: "constelacion", colores: ["#00f0ff", "#7c3aed", "#ff2bd6"], velocidad: 1, cantidad: 1, alternarMin: 0 },
    video: { medio: null, ajuste: "llenar", sonido: false },
    fotos: { medios: [], segundos: 12, movimiento: true, mezclar: false },
    widgets: { tipos: ["WEATHER_BASIC", "MY_EVENTS", "TASKS_QUICK"] },
    app: { id: null, enlace: "" },
    programa: { medio: null },
    interactivo: false,
};

export const TIPOS: readonly { id: TipoSalva; nombre: string; frase: string }[] = [
    { id: "fondo", nombre: "Tu fondo", frase: "Tu fondo limpio, sin la capa oscura ni los menús" },
    { id: "animacion", nombre: "Animación", frase: "Escenas vivas que siguen tu cursor o tu dedo" },
    { id: "video", nombre: "Video", frase: "Un video tuyo o de YouTube, en bucle" },
    { id: "fotos", nombre: "Fotos", frase: "Tus imágenes pasando despacio" },
    { id: "widgets", nombre: "Widgets", frase: "Clima, eventos, tareas y más, sobre tu fondo" },
    { id: "app", nombre: "App", frase: "Cualquier app de StarSeed o una página web" },
    { id: "programa", nombre: "Programa", frase: "Un archivo HTML interactivo hecho por ti" },
];

export const ESCENAS: readonly { id: EscenaId; nombre: string }[] = [
    { id: "constelacion", nombre: "Constelación" },
    { id: "aurora", nombre: "Aurora" },
    { id: "hiperespacio", nombre: "Hiperespacio" },
    { id: "oceano", nombre: "Océano" },
    { id: "orbitas", nombre: "Órbitas" },
    { id: "caleidoscopio", nombre: "Caleidoscopio" },
    { id: "luciernagas", nombre: "Luciérnagas" },
    { id: "glifos", nombre: "Lluvia de glifos" },
];

export const ESTILOS_RELOJ: readonly { id: EstiloReloj; nombre: string }[] = [
    { id: "digital", nombre: "Digital" },
    { id: "fino", nombre: "Fino" },
    { id: "apilado", nombre: "Apilado" },
    { id: "analogico", nombre: "Agujas" },
    { id: "orbital", nombre: "Orbital" },
    { id: "palabras", nombre: "Con palabras" },
];

export const POSICIONES: readonly { id: PosicionReloj; nombre: string }[] = [
    { id: "arriba-izquierda", nombre: "Arriba a la izquierda" }, { id: "arriba", nombre: "Arriba" }, { id: "arriba-derecha", nombre: "Arriba a la derecha" },
    { id: "izquierda", nombre: "A la izquierda" }, { id: "centro", nombre: "Al centro" }, { id: "derecha", nombre: "A la derecha" },
    { id: "abajo-izquierda", nombre: "Abajo a la izquierda" }, { id: "abajo", nombre: "Abajo" }, { id: "abajo-derecha", nombre: "Abajo a la derecha" },
];

export const PALETAS: readonly { nombre: string; colores: string[] }[] = [
    { nombre: "Ciberdelia", colores: ["#00f0ff", "#7c3aed", "#ff2bd6"] },
    { nombre: "Trinidad", colores: ["#007fff", "#39ff14", "#ffbf00", "#dc143c"] },
    { nombre: "Bosque", colores: ["#10b981", "#a3e635", "#22d3ee"] },
    { nombre: "Atardecer", colores: ["#f97316", "#f43f5e", "#a855f7"] },
    { nombre: "Oro", colores: ["#fbbf24", "#d4af37", "#fef3c7"] },
    { nombre: "Luna", colores: ["#e2e8f0", "#94a3b8", "#60a5fa"] },
];

type Parcial<T> = { [K in keyof T]?: T[K] extends object ? (T[K] extends unknown[] ? T[K] : Partial<T[K]>) : T[K] };
export type ParcheDiseno = Parcial<DisenoSalva>;

/** Combinaciones listas: cambian lo que se ve, nunca los tiempos ni los archivos de la persona. */
export const LISTOS: readonly { id: string; nombre: string; parche: ParcheDiseno }[] = [
    { id: "fondo-limpio", nombre: "Fondo limpio", parche: { tipo: "fondo", reloj: DISENO_FABRICA.reloj, ambiente: DISENO_FABRICA.ambiente, interactivo: false } },
    { id: "medianoche", nombre: "Medianoche", parche: { tipo: "fondo", reloj: { ...DISENO_FABRICA.reloj, estilo: "fino", tamano: 1.3, opacidad: 0.6, brillo: false, fecha: "corta" }, ambiente: { oscurecer: 0.65, desenfoque: 0, saturacion: 0.6, proteger: true }, interactivo: false } },
    { id: "cielo-vivo", nombre: "Cielo vivo", parche: { tipo: "animacion", animacion: { ...DISENO_FABRICA.animacion, escena: "constelacion" }, reloj: { ...DISENO_FABRICA.reloj, estilo: "orbital" }, ambiente: DISENO_FABRICA.ambiente, interactivo: false } },
    { id: "marea", nombre: "Marea", parche: { tipo: "animacion", animacion: { ...DISENO_FABRICA.animacion, escena: "oceano", colores: ["#10b981", "#22d3ee", "#60a5fa"], velocidad: 0.7 }, reloj: { ...DISENO_FABRICA.reloj, estilo: "palabras", posicion: "arriba", letra: "serif" }, ambiente: DISENO_FABRICA.ambiente, interactivo: false } },
    { id: "viaje", nombre: "Viaje", parche: { tipo: "animacion", animacion: { ...DISENO_FABRICA.animacion, escena: "hiperespacio", alternarMin: 5 }, reloj: { ...DISENO_FABRICA.reloj, estilo: "apilado", posicion: "abajo-izquierda" }, ambiente: DISENO_FABRICA.ambiente, interactivo: false } },
    { id: "mesa", nombre: "Mesa de trabajo", parche: { tipo: "widgets", reloj: { ...DISENO_FABRICA.reloj, posicion: "arriba" }, ambiente: DISENO_FABRICA.ambiente, interactivo: true } },
];

/* ───────────────────────── Saneado: lo que llega de fuera se limpia campo a campo ───────────────────────── */

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const num = (v: unknown, min: number, max: number, def: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def);
const si = (v: unknown, def: boolean) => (typeof v === "boolean" ? v : def);
const texto = (v: unknown, max: number, def = "") => (typeof v === "string" ? v.slice(0, max) : def);
const uno = <T extends string>(v: unknown, lista: readonly { id: T }[], def: T): T => lista.find((x) => x.id === v)?.id ?? def;
const entre = <T extends string>(v: unknown, lista: readonly T[], def: T): T => lista.find((x) => x === v) ?? def;
const color = (v: unknown, def: string) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : def);

/** Un enlace que se puede abrir dentro de la pantalla: solo https, o null. */
export function enlaceSeguro(v: unknown): string | null {
    if (typeof v !== "string" || !v.trim() || v.length > 2000) return null;
    const crudo = v.trim();
    try {
        const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(crudo) ? crudo : `https://${crudo}`);
        return u.protocol === "https:" && u.hostname.includes(".") && !u.username && !u.password ? u.toString() : null;
    } catch {
        return null;
    }
}

function medio(v: unknown): MedioSalva | null {
    const m = obj(v);
    const nombre = texto(m.nombre, 200, "Archivo");
    if (m.clase === "archivo" && typeof m.valor === "string" && /^[\w-]{1,80}$/.test(m.valor)) return { clase: "archivo", valor: m.valor, nombre };
    const enlace = m.clase === "enlace" ? enlaceSeguro(m.valor) : null;
    return enlace ? { clase: "enlace", valor: enlace, nombre } : null;
}

export function sanearDiseno(v: unknown): DisenoSalva {
    const d = obj(v), f = DISENO_FABRICA;
    const r = obj(d.reloj), a = obj(d.ambiente), an = obj(d.animacion), vi = obj(d.video), fo = obj(d.fotos), w = obj(d.widgets), ap = obj(d.app);
    const colores = Array.isArray(an.colores) ? an.colores.map((c) => color(c, "")).filter(Boolean).slice(0, 6) : [];
    return {
        tipo: uno(d.tipo, TIPOS, f.tipo),
        reloj: {
            visible: si(r.visible, true),
            estilo: uno(r.estilo, ESTILOS_RELOJ, f.reloj.estilo),
            posicion: uno(r.posicion, POSICIONES, f.reloj.posicion),
            tamano: num(r.tamano, 0.5, 2, 1),
            color: color(r.color, f.reloj.color),
            opacidad: num(r.opacidad, 0.2, 1, f.reloj.opacidad),
            brillo: si(r.brillo, true),
            letra: entre(r.letra, ["titulares", "cuerpo", "codigo", "serif"], f.reloj.letra),
            doceHoras: si(r.doceHoras, false),
            segundos: si(r.segundos, false),
            fecha: entre(r.fecha, ["ninguna", "corta", "larga"], f.reloj.fecha),
            mensaje: texto(r.mensaje, 120),
        },
        ambiente: {
            oscurecer: num(a.oscurecer, 0, 0.8, 0),
            desenfoque: num(a.desenfoque, 0, 30, 0),
            saturacion: num(a.saturacion, 0, 2, 1),
            proteger: si(a.proteger, true),
        },
        animacion: {
            escena: uno(an.escena, ESCENAS, f.animacion.escena),
            colores: colores.length ? colores : f.animacion.colores,
            velocidad: num(an.velocidad, 0.2, 2.5, 1),
            cantidad: num(an.cantidad, 0.3, 2, 1),
            alternarMin: num(an.alternarMin, 0, 60, 0),
        },
        video: { medio: medio(vi.medio), ajuste: entre(vi.ajuste, ["llenar", "completo"], "llenar"), sonido: si(vi.sonido, false) },
        fotos: {
            medios: Array.isArray(fo.medios) ? fo.medios.map(medio).filter((m): m is MedioSalva => m !== null).slice(0, MAX_FOTOS) : [],
            segundos: num(fo.segundos, 4, 120, f.fotos.segundos),
            movimiento: si(fo.movimiento, true),
            mezclar: si(fo.mezclar, false),
        },
        widgets: {
            tipos: Array.isArray(w.tipos)
                ? [...new Set(w.tipos.filter((t): t is string => typeof t === "string" && /^[A-Z0-9_]{2,60}$/.test(t)))].slice(0, MAX_WIDGETS)
                : f.widgets.tipos,
        },
        app: { id: typeof ap.id === "string" && /^[\w-]{1,80}$/.test(ap.id) ? ap.id : null, enlace: enlaceSeguro(ap.enlace) ?? "" },
        programa: { medio: medio(obj(d.programa).medio) },
        interactivo: si(d.interactivo, false),
    };
}

export function sanearTiempos(v: unknown): TiemposPantalla {
    const t = obj(v), f = TIEMPOS_FABRICA;
    return {
        salvapantallas: si(t.salvapantallas, f.salvapantallas),
        esperaMin: num(t.esperaMin, 1, 120, f.esperaMin),
        bloqueo: si(t.bloqueo, f.bloqueo),
        apagarMin: num(t.apagarMin, 0, 240, f.apagarMin),
        pedirClave: si(t.pedirClave, f.pedirClave),
    };
}

export function sanearAlmacen(entrada: unknown): AlmacenSalva {
    let v = entrada;
    if (typeof v === "string") {
        try { v = JSON.parse(v); } catch { v = null; }
    }
    const a = obj(v);
    const neuronas: AlmacenSalva["neuronas"] = {};
    for (const [id, n] of Object.entries(obj(a.neuronas))) {
        if (!id || id.length > 120 || id === "__proto__") continue;
        const x = obj(n);
        neuronas[id] = {
            ...(x.tiempos ? { tiempos: sanearTiempos(x.tiempos) } : {}),
            ...(x.diseno ? { diseno: sanearDiseno(x.diseno) } : {}),
        };
    }
    return { v: 1, diseno: sanearDiseno(a.diseno), neuronas };
}

export interface SalvaResuelta { diseno: DisenoSalva; tiempos: TiemposPantalla; propio: boolean }

/** Lo que vale en una neurona: su diseño si tiene uno propio, si no el de la cuenta. */
export function resolverSalva(a: AlmacenSalva, neuronaId: string): SalvaResuelta {
    const n = Object.prototype.hasOwnProperty.call(a.neuronas, neuronaId) ? a.neuronas[neuronaId] : undefined;
    return { diseno: n?.diseno ?? a.diseno, tiempos: n?.tiempos ?? TIEMPOS_FABRICA, propio: Boolean(n?.diseno) };
}

/** Aplica un parche al diseño, mezclando un nivel hacia dentro, y lo sanea. */
export function mezclarDiseno(base: DisenoSalva, parche: ParcheDiseno): DisenoSalva {
    const sal: Record<string, unknown> = { ...base };
    for (const [k, v] of Object.entries(parche)) {
        const previo = (base as unknown as Record<string, unknown>)[k];
        sal[k] = v && typeof v === "object" && !Array.isArray(v) ? { ...obj(previo), ...v } : v;
    }
    return sanearDiseno(sal);
}

/** Id de un video de YouTube a partir de su enlace, o null. */
export function idYouTube(enlace: string): string | null {
    try {
        const u = new URL(enlace);
        const host = u.hostname.replace(/^(www|m|music)\./, "");
        const id = host === "youtu.be" ? u.pathname.slice(1).split("/")[0]
            : host === "youtube.com" || host === "youtube-nocookie.com"
                ? u.searchParams.get("v") ?? /^\/(?:embed|shorts|live)\/([\w-]+)/.exec(u.pathname)?.[1] ?? null
                : null;
        return id && /^[\w-]{6,20}$/.test(id) ? id : null;
    } catch {
        return null;
    }
}

/** «5 min», «1 h», «1 h 30 min». */
export function enPalabras(min: number): string {
    if (min < 60) return `${min} min`;
    const h = Math.floor(min / 60), m = min % 60;
    return m ? `${h} h ${m} min` : `${h} h`;
}
