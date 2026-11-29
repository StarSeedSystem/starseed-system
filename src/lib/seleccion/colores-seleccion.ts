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
    const { fondo, borde } = estiloSeleccionUsuario(hex);
    // SEL1128A: nunca se aplica un fondo que no se distinga del real (≥ 3:1).
    const visible = resolverSeleccionVisible(fondo, fondoRealDePagina(destino));
    destino.style.setProperty("--selection-background", visible.fondo);
    destino.style.setProperty("--selection-foreground", visible.texto);
    destino.style.setProperty("--starseed-seleccion-color", hex);
    destino.style.setProperty("--starseed-seleccion-borde", borde);
}

// ── SEL1128A · Validación de color y contraste de la selección ───────────────
// La selección tiene que verse SIEMPRE: si `--selection-background` llega vacío,
// transparente o se confunde con el fondo, se sustituye por un acento que supere
// 3:1 contra el fondo real. Todo lo de este bloque es puro y comprobable.

export interface ColorRgba {
    r: number;
    g: number;
    b: number;
    a: number;
}

export interface ParSeleccionVisible {
    fondo: string;
    texto: string;
    contraste: number;
    contrasteTexto: number;
}

const FONDO_OSCURO: ColorRgba = { r: 11, g: 16, b: 32, a: 1 };
const ACENTO_SOBRE_CLARO: ColorRgba = { r: 10, g: 61, b: 145, a: 1 };
const ACENTO_SOBRE_OSCURO: ColorRgba = { r: 77, g: 163, b: 255, a: 1 };
const ACENTO_DEFECTO: ColorRgba = { r: 0, g: 127, b: 255, a: 0.85 };

function limitarCanal(valor: number): number {
    return Math.min(255, Math.max(0, Math.round(valor)));
}

function parsearHex(limpio: string): ColorRgba | null {
    const cuerpo = limpio.slice(1);
    if (!/^[0-9a-f]+$/i.test(cuerpo)) return null;
    if (cuerpo.length === 3 || cuerpo.length === 4) {
        const [r, g, b, a = "f"] = cuerpo.split("");
        return {
            r: Number.parseInt(`${r}${r}`, 16),
            g: Number.parseInt(`${g}${g}`, 16),
            b: Number.parseInt(`${b}${b}`, 16),
            a: Number.parseInt(`${a}${a}`, 16) / 255,
        };
    }
    if (cuerpo.length === 6 || cuerpo.length === 8) {
        return {
            r: Number.parseInt(cuerpo.slice(0, 2), 16),
            g: Number.parseInt(cuerpo.slice(2, 4), 16),
            b: Number.parseInt(cuerpo.slice(4, 6), 16),
            a: cuerpo.length === 8 ? Number.parseInt(cuerpo.slice(6, 8), 16) / 255 : 1,
        };
    }
    return null;
}

function parsearRgb(limpio: string): ColorRgba | null {
    const coincidencia = limpio.match(/^rgba?\(([^)]+)\)$/);
    if (!coincidencia) return null;
    const partes = coincidencia[1].split(/[\s,/]+/).filter(Boolean);
    if (partes.length < 3) return null;
    const canal = (valor: string, maximo: number) =>
        valor.endsWith("%") ? (Number.parseFloat(valor) / 100) * maximo : Number.parseFloat(valor);
    const r = canal(partes[0], 255);
    const g = canal(partes[1], 255);
    const b = canal(partes[2], 255);
    if ([r, g, b].some((n) => Number.isNaN(n))) return null;
    const alfa = partes[3] === undefined ? 1 : canal(partes[3], 1);
    return { r: limitarCanal(r), g: limitarCanal(g), b: limitarCanal(b), a: Number.isNaN(alfa) ? 1 : Math.min(1, Math.max(0, alfa)) };
}

/** Lee hex, rgb() y rgba(); devuelve `null` para vacío, transparente o inválido. */
export function parsearColorSeleccion(valor: string | null | undefined): ColorRgba | null {
    if (typeof valor !== "string") return null;
    const limpio = valor.trim().toLowerCase();
    if (!limpio) return null;
    if (["transparent", "none", "initial", "inherit", "unset", "currentcolor"].includes(limpio)) return null;
    if (limpio.startsWith("#")) return parsearHex(limpio);
    return parsearRgb(limpio);
}

/** Un fondo de selección es válido si se puede pintar y no es invisible. */
export function esColorSeleccionValido(valor: string | null | undefined): boolean {
    const color = parsearColorSeleccion(valor);
    return color !== null && color.a > 0.02;
}

function luminancia(color: ColorRgba): number {
    const canal = (v: number) => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * canal(color.r) + 0.7152 * canal(color.g) + 0.0722 * canal(color.b);
}

/** Contraste WCAG entre dos colores (1–21). 0 si alguno no se puede leer. */
export function contrasteRelativo(a: string | ColorRgba, b: string | ColorRgba): number {
    const uno = typeof a === "string" ? parsearColorSeleccion(a) : a;
    const dos = typeof b === "string" ? parsearColorSeleccion(b) : b;
    if (!uno || !dos) return 0;
    const la = luminancia(uno);
    const lb = luminancia(dos);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function componerSobre(frente: ColorRgba, fondo: ColorRgba): ColorRgba {
    const a = Math.min(1, Math.max(0, frente.a));
    return {
        r: limitarCanal(frente.r * a + fondo.r * (1 - a)),
        g: limitarCanal(frente.g * a + fondo.g * (1 - a)),
        b: limitarCanal(frente.b * a + fondo.b * (1 - a)),
        a: 1,
    };
}

function formatear(color: ColorRgba): string {
    const alfa = Math.round(color.a * 100) / 100;
    return alfa >= 1
        ? `rgb(${limitarCanal(color.r)}, ${limitarCanal(color.g)}, ${limitarCanal(color.b)})`
        : `rgba(${limitarCanal(color.r)}, ${limitarCanal(color.g)}, ${limitarCanal(color.b)}, ${alfa})`;
}

/** Texto (blanco o tinta oscura) con más contraste sobre el fondo dado. */
export function textoSeleccionParaFondo(fondo: string | ColorRgba): string {
    const base = typeof fondo === "string" ? parsearColorSeleccion(fondo) : fondo;
    const referencia = base ?? FONDO_OSCURO;
    const blanco = contrasteRelativo(referencia, { r: 255, g: 255, b: 255, a: 1 });
    const tinta = contrasteRelativo(referencia, { r: 7, g: 16, b: 25, a: 1 });
    return tinta >= blanco ? "#071019" : "#FFFFFF";
}

/**
 * Resuelve el par fondo/texto que se aplica a `::selection` garantizando que el
 * resaltado se distinga del fondo de la página (≥ 3:1) y que su texto se lea.
 * Si el valor recibido no sirve, cae a un acento sólido según el fondo real.
 */
export function resolverSeleccionVisible(
    fondoSeleccion: string | null | undefined,
    fondoPagina: string | null | undefined,
    contrasteMinimo = 3,
): ParSeleccionVisible {
    const pagina = parsearColorSeleccion(fondoPagina) ?? FONDO_OSCURO;
    const pedido = parsearColorSeleccion(fondoSeleccion);
    const candidato = pedido && pedido.a > 0.02 ? pedido : ACENTO_DEFECTO;
    const compuesto = componerSobre(candidato, pagina);
    const contraste = contrasteRelativo(compuesto, pagina);

    const elegido =
        contraste >= contrasteMinimo
            ? compuesto
            : luminancia(pagina) > 0.45
              ? ACENTO_SOBRE_CLARO
              : ACENTO_SOBRE_OSCURO;

    const texto = textoSeleccionParaFondo(elegido);
    return {
        fondo: formatear(elegido),
        texto,
        contraste: Math.round(contrasteRelativo(elegido, pagina) * 100) / 100,
        contrasteTexto: Math.round(contrasteRelativo(texto, elegido) * 100) / 100,
    };
}

/** Fondo real de la página: el primero opaco de body/html, o el oscuro del OS. */
function fondoRealDePagina(raiz: HTMLElement): string {
    if (typeof document === "undefined") return formatear(FONDO_OSCURO);
    for (const nodo of [document.body, raiz]) {
        if (!nodo) continue;
        const color = getComputedStyle(nodo).backgroundColor;
        const leido = parsearColorSeleccion(color);
        if (leido && leido.a > 0.2) return color;
    }
    return formatear(FONDO_OSCURO);
}

/**
 * Valida y reescribe `--selection-background` / `--selection-foreground` en la
 * raíz con el par que de verdad se ve. Idempotente y seguro en servidor.
 */
export function normalizarTokensSeleccion(raiz?: HTMLElement | null): ParSeleccionVisible | null {
    if (typeof window === "undefined" || typeof document === "undefined") return null;
    const destino = raiz ?? document.documentElement;
    if (!destino) return null;
    const actual = getComputedStyle(destino).getPropertyValue("--selection-background").trim();
    const par = resolverSeleccionVisible(actual, fondoRealDePagina(destino));
    // Solo escribe si cambia: evita que el MutationObserver se realimente.
    if (actual !== par.fondo) destino.style.setProperty("--selection-background", par.fondo);
    const textoActual = getComputedStyle(destino).getPropertyValue("--selection-foreground").trim();
    if (textoActual !== par.texto) destino.style.setProperty("--selection-foreground", par.texto);
    return par;
}
