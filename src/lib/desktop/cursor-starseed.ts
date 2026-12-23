// ════════════════════════════════════════════════════════════════
// StarSeed OS — Cursor StarSeed «el ojo que señala» (CUR1221A)
// ----------------------------------------------------------------
// El símbolo oficial sin el círculo del día: el prisma completo (doce
// triángulos), el ojo de la consciencia y el círculo de la noche como cuerpo.
// La punta del clic es el vértice del prisma que queda sin círculo; el
// conjunto va girado −30° para que el borde izquierdo quede vertical.
// Aprobado por Maggasukha el 21-12 como cursor predeterminado del OS.
// Geometría de simbolo-starseed-medidas.ts (px de la referencia 1000 × 1497).
// Módulo puro: sin React ni DOM (salvo tipos); exportado para pruebas.
// ════════════════════════════════════════════════════════════════

/** Caja del dibujo girado (unidades de la referencia). */
export const CAJA_CURSOR = { x: 440, y: -50, ancho: 1110, alto: 1460 } as const;
/** La punta del clic (vértice superior del prisma) en unidades de la referencia. */
export const PUNTA_CURSOR = { x: 500, y: 0 } as const;
/** Centro de la viga de texto (su punto activo). */
export const CENTRO_VIGA = { x: 995, y: 680 } as const;

/** Alto en px del cursor vivo y del cursor estático (CSS) por defecto. */
export const ALTO_CURSOR_VIVO = 30;
export const ALTO_CURSOR_CSS = 32;

export function anchoDeAlto(alto: number): number {
    return Math.round((alto * CAJA_CURSOR.ancho) / CAJA_CURSOR.alto);
}

/** Punto caliente en px para un alto dado: la punta, o el centro de la viga en texto. */
export function puntoCaliente(alto: number, texto = false): { x: number; y: number } {
    const k = alto / CAJA_CURSOR.alto;
    const p = texto ? CENTRO_VIGA : PUNTA_CURSOR;
    return { x: (p.x - CAJA_CURSOR.x) * k, y: (p.y - CAJA_CURSOR.y) * k };
}

const LENTE = "M66.1 748.5A500 500 0 0 1 933.9 748.5A500 500 0 0 1 66.1 748.5Z";
const SILUETA = "M500 0L66.1 748.5A500 500 0 1 0 933.9 748.5Z";
const PRISMA = '<path d="M500 0L67 748.5L180 748.5Z" fill="#A52D2D"/><path d="M500 0L180 748.5L316 748.5Z" fill="#CC3737"/><path d="M500 0L316 748.5L500 748.5Z" fill="#38A52D"/><path d="M500 0L500 748.5L684 748.5Z" fill="#51CC37"/><path d="M500 0L684 748.5L820 748.5Z" fill="#2C2CA8"/><path d="M500 0L820 748.5L933 748.5Z" fill="#3636CC"/><path d="M500 1497L67 748.5L180 748.5Z" fill="#A52D2D"/><path d="M500 1497L180 748.5L316 748.5Z" fill="#CC3737"/><path d="M500 1497L316 748.5L500 748.5Z" fill="#C1BD3A"/><path d="M500 1497L500 748.5L684 748.5Z" fill="#E2D640"/><path d="M500 1497L684 748.5L820 748.5Z" fill="#2C2CA8"/><path d="M500 1497L820 748.5L933 748.5Z" fill="#3636CC"/>';

/**
 * El SVG del cursor. `clases` va al <svg> (estado y golpe); `conAnimacion` añade los
 * grupos que solo usa el cursor vivo (párpados, aura, chispa, viga de texto…).
 * Cadena constante: no lleva nada del usuario.
 */
export function svgCursorStarseed(opciones: { alto: number; clases?: string; conAnimacion?: boolean; xmlns?: boolean }): string {
    const alto = opciones.alto;
    const ancho = anchoDeAlto(alto);
    const vivo = opciones.conAnimacion !== false;
    const ns = opciones.xmlns ? ' xmlns="http://www.w3.org/2000/svg"' : "";
    const clase = opciones.clases ? ` class="${opciones.clases}"` : "";
    const extras = vivo
        ? `<rect class="c-psup" x="60" y="494" width="880" height="312" fill="#141B2E"/><rect class="c-pinf" x="60" y="745" width="880" height="258" fill="#141B2E"/><path class="c-pest" d="M66 752 Q500 852 934 752" fill="none" stroke="#00F0FF" stroke-width="22" stroke-linecap="round"/>`
        : "";
    const fuera = vivo
        ? `<path class="c-tachado" d="M170 1330L830 670" stroke="#DC143C" stroke-width="90" stroke-linecap="round"/><circle class="c-orbita" cx="500" cy="997" r="590" fill="none" stroke="#00F0FF" stroke-width="34" stroke-dasharray="180 120" stroke-linecap="round"/><g class="c-flecha"><path d="M500 1560l-60-70h120z" fill="#F8F9FA"/><path d="M500 430l-60 70h120z" fill="#F8F9FA"/><path d="M-70 997l70-60v120z" fill="#F8F9FA"/><path d="M1070 997l-70-60v120z" fill="#F8F9FA"/></g>`
        : "";
    // CUR1222A: onda de luz que sale de la punta al hacer clic (con 30 px el parpadeo solo apenas se notaba).
    const chispa = vivo
        ? `<circle class="c-onda" cx="500" cy="0" r="260" fill="none" stroke="#00F0FF" stroke-width="46"/><path class="c-chispa" d="M500 -150C510 -40 540 -10 650 0C540 10 510 40 500 150C490 40 460 10 350 0C460 -10 490 -40 500 -150Z" fill="#FFFFFF"/>`
        : "";
    const texto = vivo
        ? `<g class="c-mira"><line x1="500" y1="-50" x2="500" y2="-200" stroke="#00F0FF" stroke-width="16" stroke-dasharray="30 30"/><line x1="440" y1="0" x2="300" y2="0" stroke="#00F0FF" stroke-width="16" stroke-dasharray="30 30"/><circle cx="500" cy="0" r="40" fill="none" stroke="#00F0FF" stroke-width="14"/></g><g class="c-texto"><path d="M995 40V1320" stroke="#F8F9FA" stroke-width="150" stroke-linecap="round"/><path d="M995 70L935 680L995 1290L1055 680Z" fill="#05070D"/><path d="M995 70L935 680H965Z" fill="#CC3737"/><path d="M995 70L965 680H995Z" fill="#51CC37"/><path d="M995 70L995 680H1025Z" fill="#38A52D"/><path d="M995 70L1025 680H1055Z" fill="#3636CC"/><path d="M995 1290L935 680H965Z" fill="#A52D2D"/><path d="M995 1290L965 680H995Z" fill="#E2D640"/><path d="M995 1290L995 680H1025Z" fill="#C1BD3A"/><path d="M995 1290L1025 680H1055Z" fill="#2C2CA8"/><path d="M800 40H1190M800 1320H1190" stroke="#F8F9FA" stroke-width="50" stroke-linecap="round"/><g clip-path="url(#ssc-ojot)"><ellipse cx="995" cy="680" rx="150" ry="80" fill="#FFFFFF"/><circle cx="995" cy="680" r="62" fill="#272525"/><circle cx="1015" cy="660" r="18" fill="#FFFFFF"/><rect class="t-psup" x="840" y="598" width="310" height="82" fill="#141B2E"/><rect class="t-pinf" x="840" y="680" width="310" height="82" fill="#141B2E"/></g><ellipse cx="995" cy="680" rx="150" ry="80" fill="none" stroke="#0A0F1D" stroke-width="10"/></g>`
        : "";
    return `<svg${ns}${clase} viewBox="${CAJA_CURSOR.x} ${CAJA_CURSOR.y} ${CAJA_CURSOR.ancho} ${CAJA_CURSOR.alto}" width="${ancho}" height="${alto}" aria-hidden="true" focusable="false">`
        + `<defs><radialGradient id="ssc-cuerpo" cx="500" cy="900" r="620" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#2A3045"/><stop offset="1" stop-color="#05070D"/></radialGradient>`
        + `<linearGradient id="ssc-luz" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#FFFFFF" stop-opacity="0"/><stop offset=".5" stop-color="#FFFFFF" stop-opacity=".85"/><stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/></linearGradient>`
        + `<clipPath id="ssc-lente"><path d="${LENTE}"/></clipPath><clipPath id="ssc-silueta"><path d="${SILUETA}"/></clipPath><clipPath id="ssc-ojot"><ellipse cx="995" cy="680" rx="150" ry="80"/></clipPath></defs>`
        + `<g class="c-flecha-cuerpo" transform="rotate(-30 500 0)"><g class="c-todo">`
        + `<path class="c-aura" d="${SILUETA}" fill="none" stroke="#00F0FF" stroke-width="90" stroke-linejoin="round" opacity="0"/>`
        + `<path class="c-canto" d="${SILUETA}" fill="url(#ssc-cuerpo)" stroke="#F8F9FA" stroke-width="44" stroke-linejoin="round"/>`
        + `<g class="c-prisma">${PRISMA}</g>`
        + (vivo ? `<g clip-path="url(#ssc-silueta)"><rect class="c-barrido" x="-100" y="-100" width="260" height="1700" fill="url(#ssc-luz)" opacity="0" transform="rotate(20 30 750)"/></g>` : "")
        + `<g clip-path="url(#ssc-lente)"><rect x="60" y="490" width="880" height="520" fill="#FFFFFF"/><circle cx="500" cy="1175.5" r="615.2" fill="#DCDCDC"/>`
        + `<g class="c-iris"><g class="c-iris-a"><circle cx="500" cy="748.5" r="252" fill="#272525"/><circle cx="585" cy="647" r="63" fill="#FFFFFF"/></g></g>${extras}</g>`
        + `<path d="${LENTE}" fill="none" stroke="#0A0F1D" stroke-width="12"/>${fuera}</g>${chispa}</g>${texto}</svg>`;
}

/** El cursor estático (sin animación) para `cursor: url(...)`: respaldo y vista previa. */
export const SVG_CURSOR_ESTATICO = svgCursorStarseed({ alto: ALTO_CURSOR_CSS, conAnimacion: false, xmlns: true });

export function uriCursorEstatico(): string {
    return `data:image/svg+xml,${encodeURIComponent(SVG_CURSOR_ESTATICO)}`;
}

/** Valor CSS `cursor:` del respaldo estático, con su punto caliente en la punta. */
export function cssCursorEstatico(): string {
    const p = puntoCaliente(ALTO_CURSOR_CSS);
    return `url("${uriCursorEstatico()}") ${Math.round(p.x)} ${Math.round(p.y)}, auto`;
}

// ── Estados del cursor vivo ─────────────────────────────────────
export type EstadoCursor =
    | "reposo" | "enlace" | "texto" | "cargando" | "astraura" | "prohibido"
    | "mover" | "precision" | "remoto";

const ESTADOS: readonly EstadoCursor[] = ["reposo", "enlace", "texto", "cargando", "astraura", "prohibido", "mover", "precision", "remoto"];

/** Lo mínimo de un elemento que hace falta para decidir el estado (DOM o prueba). */
export interface ElementoCursor {
    closest(selector: string): ElementoCursor | null;
    getAttribute(nombre: string): string | null;
    className?: unknown;
}

const SEL_TEXTO = 'input:not([type]),input[type="text"],input[type="search"],input[type="email"],input[type="url"],input[type="password"],input[type="number"],input[type="tel"],textarea,[contenteditable=""],[contenteditable="true"]';
const SEL_PROHIBIDO = ':disabled,[aria-disabled="true"]';
const SEL_ENLACE = 'a[href],button,select,summary,label[for],[role="button"],[role="link"],[role="menuitem"],[role="tab"],[role="option"],[role="switch"],[role="checkbox"],[role="radio"],input[type="checkbox"],input[type="radio"],input[type="range"],input[type="button"],input[type="submit"]';

/**
 * El estado que pinta el cursor sobre un elemento. Primero un `data-cursor` explícito
 * (el que ponga cualquier app: «astraura», «remoto», «precision»…); después las clases
 * de cursor de Tailwind que ya usan las ventanas (`cursor-*-resize`, `cursor-move`…),
 * porque el cursor vivo apaga el puntero nativo; después la semántica del elemento.
 */
export function estadoDeElemento(el: ElementoCursor | null): EstadoCursor {
    if (!el) return "reposo";
    const marcado = el.closest("[data-cursor]");
    const explicito = marcado?.getAttribute("data-cursor") ?? null;
    if (explicito && (ESTADOS as readonly string[]).includes(explicito)) return explicito as EstadoCursor;
    if (el.closest(SEL_PROHIBIDO)) return "prohibido";
    if (el.closest('[aria-busy="true"]')) return "cargando";
    const clases = typeof el.className === "string" ? el.className : "";
    if (/\bcursor-(not-allowed)\b/.test(clases)) return "prohibido";
    if (/\bcursor-(wait|progress)\b/.test(clases)) return "cargando";
    if (/\bcursor-(move|grab|grabbing|[nsew]{1,4}-resize|col-resize|row-resize|all-scroll)\b/.test(clases)) return "mover";
    if (/\bcursor-crosshair\b/.test(clases)) return "precision";
    if (/\bcursor-text\b/.test(clases) || el.closest(SEL_TEXTO)) return "texto";
    if (/\bcursor-pointer\b/.test(clases) || el.closest(SEL_ENLACE)) return "enlace";
    return "reposo";
}

/**
 * Hacia dónde mira el iris según el movimiento (px de pantalla): se pasa al espacio
 * girado del dibujo (+30°) y se acota para no salirse del ojo.
 */
export function miradaDeMovimiento(dx: number, dy: number): { x: number; y: number } {
    const c = Math.cos(Math.PI / 6);
    const s = Math.sin(Math.PI / 6);
    const acota = (v: number, m: number) => Math.max(-m, Math.min(m, v));
    return { x: Math.round(acota((dx * c - dy * s) * 7, 80)), y: Math.round(acota((dx * s + dy * c) * 7, 50)) };
}

// ── Estados que vienen del sistema, no de lo que hay debajo (CUR1222A) ──
/** Evento para que cualquier app ponga o quite un estado del cursor: `marcarCursor`. */
export const EVENTO_ESTADO_CURSOR = "starseed:cursor-estado";
/** Lo que lleva el evento: quién lo pide, qué estado (null = lo quita) y por cuánto (ms). */
export interface SenalCursor {
    origen: string;
    estado: EstadoCursor | null;
    ms?: number;
}
/** Cuánto dura como mucho una señal sin renovar: ninguna app deja el cursor atascado. */
export const MS_SENAL_MAX = 15000;

/**
 * Pide un estado para el cursor vivo desde cualquier app: `marcarCursor("mi-app", "cargando")`
 * mientras carga y `marcarCursor("mi-app", null)` al acabar. Caduca sola (8 s por defecto).
 */
export function marcarCursor(origen: string, estado: EstadoCursor | null, ms = 8000): void {
    if (typeof window === "undefined") return;
    try {
        window.dispatchEvent(new CustomEvent<SenalCursor>(EVENTO_ESTADO_CURSOR, { detail: { origen, estado, ms } }));
    } catch { /* sin eventos no hay cursor vivo */ }
}

/** Estados que solo dicen «aquí no hay nada especial»: una señal del sistema los puede tapar. */
const TAPABLES: readonly EstadoCursor[] = ["reposo", "enlace"];
/** Orden de las señales del sistema: Astraura escuchando gana a una carga, y esta al remoto. */
const PRIORIDAD_SENAL: readonly EstadoCursor[] = ["astraura", "cargando", "remoto", "prohibido", "precision", "mover", "enlace", "texto", "reposo"];

/**
 * El estado que se pinta: lo de debajo (texto, sin permiso, mover, precisión… o un
 * `data-cursor`) manda; si debajo no hay nada especial, gana la señal del sistema
 * más importante que siga viva. Pura.
 */
export function estadoCombinado(local: EstadoCursor, senales: ReadonlyMap<string, { estado: EstadoCursor; hasta: number }>, ahora: number): EstadoCursor {
    if (!TAPABLES.includes(local)) return local;
    let mejor: EstadoCursor | null = null;
    for (const s of senales.values()) {
        if (s.hasta <= ahora) continue;
        if (mejor === null || PRIORIDAD_SENAL.indexOf(s.estado) < PRIORIDAD_SENAL.indexOf(mejor)) mejor = s.estado;
    }
    return mejor ?? local;
}

/** Acepta solo señales bien formadas (llegan por un evento global). Pura. */
export function senalValida(d: unknown): SenalCursor | null {
    if (!d || typeof d !== "object") return null;
    const { origen, estado, ms } = d as Record<string, unknown>;
    if (typeof origen !== "string" || origen.length === 0 || origen.length > 60) return null;
    if (estado !== null && !(typeof estado === "string" && (ESTADOS as readonly string[]).includes(estado))) return null;
    const duracion = typeof ms === "number" && Number.isFinite(ms) && ms > 0 ? Math.min(ms, MS_SENAL_MAX) : 8000;
    return { origen, estado: estado as EstadoCursor | null, ms: duracion };
}

/**
 * ¿Este clic lleva a otra página de StarSeed? (enlace propio, mismo origen, otra ruta,
 * sin pestaña nueva ni teclas). Entonces el cursor pasa a «cargando» hasta que llega. Pura.
 */
export function clicNavega(
    enlace: { href: string; target: string; hasAttribute(n: string): boolean } | null,
    actual: { origin: string; pathname: string; search: string },
    teclas: { ctrl: boolean; meta: boolean; shift: boolean; alt: boolean; boton: number },
): boolean {
    if (!enlace || teclas.boton !== 0 || teclas.ctrl || teclas.meta || teclas.shift || teclas.alt) return false;
    if (enlace.hasAttribute("download") || (enlace.target && enlace.target !== "_self")) return false;
    let destino: URL;
    try { destino = new URL(enlace.href, actual.origin); } catch { return false; }
    if (destino.origin !== actual.origin) return false;
    return destino.pathname !== actual.pathname || destino.search !== actual.search;
}

/** Golpe de clic según el botón y si llega pegado a otro clic (doble). */
export function golpeDeClic(boton: number, msDesdeAnterior: number | null): "clic" | "doble" | "derecho" {
    if (boton === 2) return "derecho";
    if (msDesdeAnterior !== null && msDesdeAnterior < 320) return "doble";
    return "clic";
}
