/**
 * Diseñar un cursor con Astraura (CUR1221C). Lo puro (encargo y lectura) va exportado para
 * pruebas; `pedirCursorAstraura` hace UNA llamada al enrutador por petición, con tope por hora
 * en este aparato, gratis o local primero (como las variaciones de iconos del dock), y todo lo
 * que vuelve pasa por `sanearSvg`.
 */
import { estadoTope, registrarMarca, type EstadoTope } from "@/lib/dock/iconos/ia-prompt";
import { sanearSvg } from "@/lib/dock/iconos/sanear-svg";
import { nuevoIdCursor, type CursorPropio } from "./propios";

export const MAX_DESCRIPCION_CURSOR = 400;
export const TOPE_CURSORES_POR_HORA = 6;
const CLAVE_MARCAS = "starseed.cursores.ia.v1";
const LADO = 32;

export interface MensajeIA { role: "system" | "user"; content: string }

export interface EncargoCursor {
    descripcion: string;
    /** Color principal sugerido (el aura del cursor StarSeed de la persona). */
    color?: string;
    /** Un SVG de partida (el cursor actual) para variarlo en vez de empezar de cero. */
    base?: string;
}

export function construirEncargoCursor(e: EncargoCursor): MensajeIA[] {
    const descripcion = e.descripcion.replace(/\s+/g, " ").trim().slice(0, MAX_DESCRIPCION_CURSOR);
    const sistema = [
        "Eres el diseñador de cursores de StarSeed OS. Dibujas UN cursor de ratón como SVG.",
        `Lienzo: viewBox="0 0 ${LADO} ${LADO}". Solo path, circle, ellipse, rect, line, polyline, polygon, g, defs, linearGradient, radialGradient y stop.`,
        "Nada de texto, imágenes, scripts, estilos, filtros ni animaciones. Trazos de 1 a 2 de grosor, con un borde oscuro para que se vea sobre fondos claros y oscuros.",
        "La punta (el píxel que hace clic) debe estar en un vértice claro del dibujo.",
        'Responde SOLO con JSON: {"nombre": "…", "punta": [x, y], "svg": "<svg …>…</svg>"}.',
    ].join("\n");
    const usuario = [
        `Quiero un cursor: ${descripcion || "una flecha elegante inspirada en el símbolo de StarSeed"}.`,
        e.color ? `Color principal: ${e.color}.` : "",
        e.base ? `Parte de este cursor y haz una variación:\n${e.base.slice(0, 3000)}` : "",
    ].filter(Boolean).join("\n");
    return [{ role: "system", content: sistema }, { role: "user", content: usuario }];
}

export type LecturaCursorIA = { ok: true; cursor: CursorPropio; avisos: string[] } | { ok: false; motivo: string };

/** Lee la respuesta del modelo: JSON con svg y punta, o al menos un `<svg>` suelto. */
export function leerRespuestaCursor(respuesta: unknown): LecturaCursorIA {
    if (typeof respuesta !== "string" || !respuesta.trim()) return { ok: false, motivo: "El modelo no respondió nada." };
    let nombre = "Cursor de Astraura";
    let svg: string | null = null;
    let punta: [number, number] = [0, 0];
    const json = respuesta.match(/\{[\s\S]*\}/);
    if (json) {
        try {
            const o = JSON.parse(json[0]) as { nombre?: unknown; svg?: unknown; punta?: unknown };
            if (typeof o.nombre === "string" && o.nombre.trim()) nombre = o.nombre.trim().slice(0, 60);
            if (typeof o.svg === "string") svg = o.svg;
            if (Array.isArray(o.punta) && o.punta.length === 2 && o.punta.every((n) => typeof n === "number" && Number.isFinite(n))) punta = o.punta as [number, number];
        } catch { /* se busca el <svg> suelto */ }
    }
    if (!svg) svg = respuesta.match(/<svg[\s\S]*?<\/svg>/i)?.[0] ?? null;
    if (!svg) return { ok: false, motivo: "La respuesta no trae ningún dibujo. Prueba con otra descripción u otro modelo." };
    const r = sanearSvg(svg, { prefijoId: "cia", maxCaracteres: 24000 });
    if (!r.ok) return { ok: false, motivo: r.motivos[0] ?? "El dibujo no pasó el filtro de seguridad." };
    const avisos = r.quitados ? [`El filtro de seguridad quitó ${r.quitados} pieza(s) del dibujo.`] : [];
    const acotar = (n: number) => Math.max(0, Math.min(LADO - 1, Math.round(n)));
    return {
        ok: true,
        avisos,
        cursor: {
            id: nuevoIdCursor(), nombre: nombre.replace(/[\u0000-\u001f<>]/g, ""), formato: "svg", svg: r.svg, ancho: LADO, alto: LADO,
            hx: acotar(punta[0]), hy: acotar(punta[1]), origen: "astraura", creado: new Date().toISOString(),
        },
    };
}

function leerMarcas(): number[] {
    try {
        const a = JSON.parse(localStorage.getItem(CLAVE_MARCAS) ?? "[]");
        return Array.isArray(a) ? a.filter((x): x is number => typeof x === "number" && Number.isFinite(x)) : [];
    } catch { return []; }
}

export function topeCursores(ahora = Date.now()): EstadoTope {
    return estadoTope(typeof window === "undefined" ? [] : leerMarcas(), ahora, TOPE_CURSORES_POR_HORA);
}

export const SIN_IA_MOTIVO_CURSOR =
    "Ahora mismo no hay ninguna IA lista. Conecta una gratuita en Ajustes › Inteligencia o instala un modelo local desde la Biblioteca; mientras tanto puedes subir un archivo de cursor.";

/** Pide un cursor a Astraura (una sola llamada; solo modelos gratis o locales). */
export async function pedirCursorAstraura(e: EncargoCursor, o: { signal?: AbortSignal; onEstado?: (t: string) => void } = {}): Promise<LecturaCursorIA & { via?: string }> {
    if (typeof window === "undefined") return { ok: false, motivo: "Los cursores con IA se piden desde el navegador." };
    const tope = topeCursores();
    if (!tope.permitido) return { ok: false, motivo: `Has pedido ${tope.usadas} de ${tope.tope} cursores esta hora. Podrás pedir otro en unos ${tope.reintentarEnMin} min.` };
    const [{ detectAvailability }, { astrauraChat }, { elegirModeloGratis }] = await Promise.all([
        import("@/ai/astraura/availability"),
        import("@/ai/astraura/router"),
        import("@/lib/dock/iconos/ia-variaciones"),
    ]);
    let avail: Awaited<ReturnType<typeof detectAvailability>> = [];
    try { avail = await detectAvailability(true); } catch { avail = []; }
    const modelo = elegirModeloGratis(avail);
    if (!modelo) return { ok: false, motivo: SIN_IA_MOTIVO_CURSOR };
    try { localStorage.setItem(CLAVE_MARCAS, JSON.stringify(registrarMarca(leerMarcas(), Date.now()))); } catch { /* tope solo de esta sesión */ }
    o.onEstado?.("Astraura está dibujando el cursor…");
    try {
        const res = await astrauraChat({
            messages: construirEncargoCursor(e), taskHint: "creative", temperature: 0.8, maxTokens: 2500,
            signal: o.signal, onStatus: o.onEstado, forceSource: { sourceId: modelo.sourceId, modelId: modelo.modelId },
        });
        if (res.route?.local) return { ok: false, motivo: "Ninguna IA respondió ahora mismo. Prueba de nuevo en un rato." };
        const l = leerRespuestaCursor(res.text);
        return { ...l, ...(res.route ? { via: `${res.route.sourceLabel} · ${res.route.modelLabel}` } : {}) };
    } catch (err) {
        const abortada = (err as { name?: string })?.name === "AbortError";
        return { ok: false, motivo: abortada ? "Cancelado." : `No se pudo pedir el cursor: ${err instanceof Error ? err.message : "error desconocido"}.` };
    }
}
