/**
 * Colores de selección únicos por usuario (MetaGenesis + StarSeed OS).
 *
 * Módulo 100 % puro (cliente y servidor, cero `node:*`):
 *   - Asigna a cada usuario un color único sin colisiones dentro de una misma sesión
 *     compartida, transmisión en vivo, sesión de nodos, canal o control remoto.
 *   - Genera tintes RGBA accesibles y variables CSS (`--selection-background`,
 *     `--selection-foreground`) listas para aplicar en documentos o contenedores.
 *   - Persiste y sincroniza la preferencia del usuario actual en localStorage.
 */

export interface ColorSeleccionPreset {
    id: string;
    nombre: string;
    hex: string;
    textoHex: string;
}

export interface PreferenciaSeleccion {
    colorId: string;
    hexPersonalizado?: string;
    unicidadCompartida: boolean;
}

export interface ParticipanteSeleccion {
    id: string;
    nombre?: string;
    colorPreferido?: string;
}

export interface ColorAsignadoUsuario {
    id: string;
    nombre: string;
    hex: string;
    fondo: string;
    borde: string;
    texto: string;
    cssVars: Record<string, string>;
}

export const CLAVE_PREFERENCIA_SELECCION = "starseed.seleccion.preferencia.v1";

/** Paleta armónica de alto contraste basada en la Trinidad StarSeed (Zenith, Horizon, Logic, Anchor + acentos seguros). */
export const PALETA_SELECCION_USUARIOS: readonly ColorSeleccionPreset[] = [
    { id: "zenith", nombre: "Zenith (Cian)", hex: "#007FFF", textoHex: "#FFFFFF" },
    { id: "horizon", nombre: "Horizon (Esmeralda)", hex: "#10B981", textoHex: "#03150E" },
    { id: "logic", nombre: "Logic (Ámbar)", hex: "#FFBF00", textoHex: "#1A1200" },
    { id: "anchor", nombre: "Anchor (Carmesí)", hex: "#DC143C", textoHex: "#FFFFFF" },
    { id: "violeta", nombre: "Violeta cuántico", hex: "#A78BFA", textoHex: "#0F0A1E" },
    { id: "celeste", nombre: "Celeste cristal", hex: "#22D3EE", textoHex: "#04161A" },
    { id: "rosa", nombre: "Rosa neón", hex: "#F472B6", textoHex: "#1D0712" },
    { id: "indigo", nombre: "Índigo orbital", hex: "#818CF8", textoHex: "#0B0D24" },
    { id: "lima", nombre: "Lima vital", hex: "#84CC16", textoHex: "#0E1802" },
    { id: "coral", nombre: "Coral solar", hex: "#FB7185", textoHex: "#1E050A" },
    { id: "turquesa", nombre: "Turquesa vivo", hex: "#2DD4BF", textoHex: "#041815" },
    { id: "naranja", nombre: "Fuego suave", hex: "#FB923C", textoHex: "#1D0C02" },
] as const;

export const PREFERENCIA_SELECCION_DEFECTO: PreferenciaSeleccion = {
    colorId: "zenith",
    unicidadCompartida: true,
};

function normalizarHex(hex: string): string | null {
    const limpio = hex.trim().replace(/^#/, "");
    if (/^[0-9a-fA-F]{6}$/.test(limpio)) return `#${limpio.toUpperCase()}`;
    if (/^[0-9a-fA-F]{3}$/.test(limpio)) {
        const exp = limpio
            .split("")
            .map((c) => c + c)
            .join("");
        return `#${exp.toUpperCase()}`;
    }
    return null;
}

function hexARgb(hex: string): { r: number; g: number; b: number } {
    const norm = normalizarHex(hex) ?? "#007FFF";
    const num = Number.parseInt(norm.slice(1), 16);
    return {
        r: (num >> 16) & 255,
        g: (num >> 8) & 255,
        b: num & 255,
    };
}

function contrasteTextoParaHex(hex: string): string {
    const { r, g, b } = hexARgb(hex);
    // Luminancia relativa sRGB aproximada para garantizar legibilidad WCAG del texto seleccionado.
    const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return luma > 0.62 ? "#071019" : "#FFFFFF";
}

function hashEstable(texto: string): number {
    let h = 2166136261;
    for (let i = 0; i < texto.length; i += 1) {
        h ^= texto.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return h >>> 0;
}

/** Construye los estilos listos para pintar selección propia o compartida a partir de un hex. */
export function estiloSeleccionUsuario(hex: string): {
    hex: string;
    fondo: string;
    borde: string;
    texto: string;
    cssVars: Record<string, string>;
} {
    const norm = normalizarHex(hex) ?? "#007FFF";
    const { r, g, b } = hexARgb(norm);
    const fondo = `rgba(${r}, ${g}, ${b}, 0.42)`;
    const borde = `rgba(${r}, ${g}, ${b}, 0.85)`;
    const texto = contrasteTextoParaHex(norm);
    return {
        hex: norm,
        fondo,
        borde,
        texto,
        cssVars: {
            "--selection-background": fondo,
            "--selection-foreground": texto,
            "--starseed-seleccion-color": norm,
            "--starseed-seleccion-borde": borde,
        },
    };
}

/** Resuelve el hex efectivo de la preferencia actual. */
export function hexDePreferencia(pref: PreferenciaSeleccion): string {
    if (pref.hexPersonalizado) {
        const norm = normalizarHex(pref.hexPersonalizado);
        if (norm) return norm;
    }
    const preset = PALETA_SELECCION_USUARIOS.find((p) => p.id === pref.colorId);
    return preset?.hex ?? PALETA_SELECCION_USUARIOS[0].hex;
}

/** Calcula un color determinista para un usuario individual (si no se pasó color explícito). */
export function colorSeleccionUsuario(
    usuarioId: string,
    preferenciaPropia?: PreferenciaSeleccion,
): ColorAsignadoUsuario {
    const idLimpio = usuarioId.trim() || "anonimo";
    const preset = preferenciaPropia
        ? hexDePreferencia(preferenciaPropia)
        : PALETA_SELECCION_USUARIOS[hashEstable(idLimpio) % PALETA_SELECCION_USUARIOS.length].hex;
    const estilos = estiloSeleccionUsuario(preset);
    return {
        id: idLimpio,
        nombre: idLimpio,
        ...estilos,
    };
}

/**
 * Asigna colores ÚNICOS a todos los participantes de una sesión compartida, transmisión,
 * sesión de nodo, canal o control remoto. Si dos usuarios comparten color preferido o caen en
 * el mismo índice de hash, resuelve la colisión rotando sobre los slots libres de la paleta.
 */
export function asignarColoresUnicos(
    participantes: readonly ParticipanteSeleccion[],
): Record<string, ColorAsignadoUsuario> {
    const resultado: Record<string, ColorAsignadoUsuario> = {};
    const usados = new Set<string>();

    for (let idx = 0; idx < participantes.length; idx += 1) {
        const p = participantes[idx];
        const idLimpio = p.id.trim() || `participante-${idx + 1}`;
        const preferido = p.colorPreferido ? normalizarHex(p.colorPreferido) : null;

        let elegido: string | null = preferido && !usados.has(preferido) ? preferido : null;

        if (!elegido) {
            const inicio = hashEstable(idLimpio) % PALETA_SELECCION_USUARIOS.length;
            for (let paso = 0; paso < PALETA_SELECCION_USUARIOS.length; paso += 1) {
                const candidato =
                    PALETA_SELECCION_USUARIOS[(inicio + paso) % PALETA_SELECCION_USUARIOS.length].hex;
                if (!usados.has(candidato)) {
                    elegido = candidato;
                    break;
                }
            }
        }

        if (!elegido) {
            // Más usuarios que colores base: genera un matiz HSL espaciado por ángulo áureo.
            const hue = Math.round((idx * 137.508 + (hashEstable(idLimpio) % 45)) % 360);
            elegido = hslAHex(hue, 84, 58);
        }

        usados.add(elegido);
        const estilos = estiloSeleccionUsuario(elegido);
        resultado[idLimpio] = {
            id: idLimpio,
            nombre: p.nombre?.trim() || idLimpio,
            ...estilos,
        };
    }

    return resultado;
}

function hslAHex(h: number, s: number, l: number): string {
    const sat = s / 100;
    const lig = l / 100;
    const a = sat * Math.min(lig, 1 - lig);
    const canal = (n: number) => {
        const k = (n + h / 30) % 12;
        const color = lig - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
        return Math.round(255 * color)
            .toString(16)
            .padStart(2, "0");
    };
    return `#${canal(0)}${canal(8)}${canal(4)}`.toUpperCase();
}

export function leerPreferenciaSeleccion(
    almacen?: Pick<Storage, "getItem">,
): PreferenciaSeleccion {
    try {
        const storage =
            almacen ??
            (typeof window !== "undefined" && window.localStorage ? window.localStorage : null);
        if (!storage) {
            return { ...PREFERENCIA_SELECCION_DEFECTO };
        }
        const crudo = storage.getItem(CLAVE_PREFERENCIA_SELECCION);
        if (!crudo) return { ...PREFERENCIA_SELECCION_DEFECTO };
        const parsed = JSON.parse(crudo) as Partial<PreferenciaSeleccion>;
        const colorId = typeof parsed.colorId === "string" && parsed.colorId.trim() ? parsed.colorId : "zenith";
        const hexPersonalizado =
            typeof parsed.hexPersonalizado === "string" ? normalizarHex(parsed.hexPersonalizado) ?? undefined : undefined;
        return {
            colorId,
            ...(hexPersonalizado ? { hexPersonalizado } : {}),
            unicidadCompartida: parsed.unicidadCompartida !== false,
        };
    } catch {
        return { ...PREFERENCIA_SELECCION_DEFECTO };
    }
}

export function guardarPreferenciaSeleccion(
    pref: PreferenciaSeleccion,
    almacen?: Pick<Storage, "setItem">,
): PreferenciaSeleccion {
    const limpia: PreferenciaSeleccion = {
        colorId: pref.colorId || "zenith",
        ...(pref.hexPersonalizado ? { hexPersonalizado: normalizarHex(pref.hexPersonalizado) ?? undefined } : {}),
        unicidadCompartida: pref.unicidadCompartida !== false,
    };
    try {
        const storage =
            almacen ??
            (typeof window !== "undefined" && window.localStorage ? window.localStorage : null);
        storage?.setItem(CLAVE_PREFERENCIA_SELECCION, JSON.stringify(limpia));
    } catch {
        // Sin almacenamiento persistente; se aplica en la sesión activa.
    }
    return limpia;
}

/** Aplica inmediatamente los tokens `--selection-background` y `--selection-foreground` al DOM raíz. */
export function aplicarSeleccionEnDocumento(pref: PreferenciaSeleccion, raiz?: HTMLElement | null): void {
    if (typeof document === "undefined") return;
    const destino = raiz ?? document.documentElement;
    if (!destino) return;
    const hex = hexDePreferencia(pref);
    const { borde } = estiloSeleccionUsuario(hex);
    const seguro = resolverFondoSeleccion(hex);
    destino.style.setProperty("--selection-background", seguro.fondo);
    destino.style.setProperty("--selection-foreground", seguro.texto);
    destino.style.setProperty("--starseed-seleccion-color", hex);
    destino.style.setProperty("--starseed-seleccion-borde", borde);
}

// ── SEL1128A · visibilidad garantizada de la selección ───────────────────────
// El bug: `--selection-background` llegaba vacío, `transparent`, con alfa muy
// baja o igual al fondo, y la selección se volvía invisible. Estas funciones
// validan el valor y lo ajustan a una luminancia que SIEMPRE contrasta ≥ 3:1
// tanto sobre fondos claros como oscuros (el cristal hereda uno de los dos).

interface Rgba {
    r: number;
    g: number;
    b: number;
    a: number;
}

interface Rgb {
    r: number;
    g: number;
    b: number;
}

const FONDO_CLARO: Rgb = { r: 255, g: 255, b: 255 };
const FONDO_OSCURO: Rgb = { r: 11, g: 11, b: 15 };
const COLOR_SELECCION_DEFECTO: Rgb = { r: 0, g: 127, b: 255 };
const LUMINANCIA_MINIMA = 0.12;
const LUMINANCIA_MAXIMA = 0.28;
const LUMINANCIA_OBJETIVO = 0.2;

/** Interpreta hex, rgb() y rgba() (incluida la sintaxis moderna con `/`). */
export function parsearColorCss(valor: string | null | undefined): Rgba | null {
    if (!valor) return null;
    const v = valor.trim().toLowerCase();
    if (!v) return null;
    if (["transparent", "none", "inherit", "initial", "unset", "currentcolor"].includes(v)) return null;

    const hex = normalizarHex(v);
    if (hex) {
        const num = Number.parseInt(hex.slice(1), 16);
        return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255, a: 1 };
    }

    const m = v.match(
        /^rgba?\(\s*([\d.]+%?)\s*[, ]\s*([\d.]+%?)\s*[, ]\s*([\d.]+%?)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/,
    );
    if (!m) return null;

    const canal = (s: string): number => {
        const n = Number.parseFloat(s);
        if (!Number.isFinite(n)) return NaN;
        const v255 = s.endsWith("%") ? (n * 255) / 100 : n;
        return Math.max(0, Math.min(255, Math.round(v255)));
    };
    const alfa = (s: string | undefined): number => {
        if (s === undefined) return 1;
        const n = Number.parseFloat(s);
        if (!Number.isFinite(n)) return 1;
        const v01 = s.endsWith("%") ? n / 100 : n;
        return Math.max(0, Math.min(1, v01));
    };

    const r = canal(m[1]);
    const g = canal(m[2]);
    const b = canal(m[3]);
    if ([r, g, b].some((c) => !Number.isFinite(c))) return null;
    return { r, g, b, a: alfa(m[4]) };
}

function canalLineal(c: number): number {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

/** Luminancia relativa WCAG de un color sRGB. */
export function luminanciaRelativa(color: Rgb): number {
    return 0.2126 * canalLineal(color.r) + 0.7152 * canalLineal(color.g) + 0.0722 * canalLineal(color.b);
}

/** Contraste WCAG entre dos colores (1–21). */
export function contrasteEntre(a: Rgb, b: Rgb): number {
    const la = luminanciaRelativa(a);
    const lb = luminanciaRelativa(b);
    const claro = Math.max(la, lb);
    const oscuro = Math.min(la, lb);
    return (claro + 0.05) / (oscuro + 0.05);
}

function mezclar(color: Rgb, destino: Rgb, t: number): Rgb {
    return {
        r: Math.round(color.r + (destino.r - color.r) * t),
        g: Math.round(color.g + (destino.g - color.g) * t),
        b: Math.round(color.b + (destino.b - color.b) * t),
    };
}

/** Lleva el color a una banda de luminancia que contrasta con claro y oscuro. */
function ajustarALuminanciaSegura(color: Rgb): Rgb {
    const actual = luminanciaRelativa(color);
    if (actual >= LUMINANCIA_MINIMA && actual <= LUMINANCIA_MAXIMA) return color;

    const haciaBlanco = actual < LUMINANCIA_MINIMA;
    const destino = haciaBlanco ? FONDO_CLARO : { r: 0, g: 0, b: 0 };
    let bajo = 0;
    let alto = 1;
    let mejor = color;
    for (let i = 0; i < 24; i += 1) {
        const t = (bajo + alto) / 2;
        const mezcla = mezclar(color, destino, t);
        mejor = mezcla;
        const l = luminanciaRelativa(mezcla);
        if (haciaBlanco ? l < LUMINANCIA_OBJETIVO : l > LUMINANCIA_OBJETIVO) {
            bajo = t;
        } else {
            alto = t;
        }
    }
    return mejor;
}

export interface FondoSeleccionSeguro {
    fondo: string;
    texto: string;
    contrasteMinimo: number;
    ajustado: boolean;
}

/**
 * Devuelve un fondo de selección opaco y legible. Acepta cualquier valor CSS
 * habitual; si llega vacío, transparente, inválido o con alfa insuficiente,
 * cae a un color seguro en vez de dejar la selección invisible.
 */
export function resolverFondoSeleccion(valor?: string | null): FondoSeleccionSeguro {
    const parsed = parsearColorCss(valor);
    const base: Rgb =
        parsed && parsed.a > 0.05 ? { r: parsed.r, g: parsed.g, b: parsed.b } : COLOR_SELECCION_DEFECTO;
    const seguro = ajustarALuminanciaSegura(base);
    const contrasteMinimo = Math.min(
        contrasteEntre(seguro, FONDO_CLARO),
        contrasteEntre(seguro, FONDO_OSCURO),
    );
    return {
        fondo: `rgb(${seguro.r}, ${seguro.g}, ${seguro.b})`,
        texto: luminanciaRelativa(seguro) < 0.24 ? "#FFFFFF" : "#071019",
        contrasteMinimo: Math.round(contrasteMinimo * 100) / 100,
        ajustado: !parsed || parsed.a < 1 || parsed.r !== seguro.r || parsed.g !== seguro.g || parsed.b !== seguro.b,
    };
}

/**
 * Sanea en caliente los tokens de selección del documento. Se llama al montar
 * el proveedor y cuando el tema reescribe `--selection-background`, de modo que
 * ningún valor inválido llegue nunca a `::selection`.
 */
export function aplicarSeleccionSeguraEnDocumento(raiz?: HTMLElement | null): void {
    if (typeof document === "undefined") return;
    const destino = raiz ?? document.documentElement;
    if (!destino) return;
    const actual = getComputedStyle(destino).getPropertyValue("--selection-background").trim();
    const seguro = resolverFondoSeleccion(actual);
    if (actual !== seguro.fondo) destino.style.setProperty("--selection-background", seguro.fondo);
    const textoActual = getComputedStyle(destino).getPropertyValue("--selection-foreground").trim();
    if (textoActual !== seguro.texto) destino.style.setProperty("--selection-foreground", seguro.texto);
}
