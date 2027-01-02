// ════════════════════════════════════════════════════════════════
// StarSeed OS — Un ratón y un teclado para todo el sistema (REP-inukaasith-twindesk)
// ----------------------------------------------------------------
// El paso del cursor propio (orillas, CUR1221E) solo actúa dentro de StarSeed.
// Para cruzar con el ratón y el teclado a cualquier programa de otro aparato
// hace falta un programa nativo en cada uno: TwinDesk (GPL-3.0), aparte y
// opcional. Aquí se decide, sin red ni descargas, cómo se usa en cada aparato.
// No hay código suyo: solo su página oficial y su acceso web (`twindesk.local`).
// ════════════════════════════════════════════════════════════════

import type { OsId } from "@/lib/install/device-install";

/** Versión en la que se midieron los tamaños (2027-01-02); la página oficial sirve siempre la última. */
export const TWINDESK_MEDIDA = "4.0.0";
export const TWINDESK_CODIGO = "https://github.com/InukaAsith/TwinDesk";
export const TWINDESK_WEB_LOCAL = "http://twindesk.local";
const PAGINA = "https://www.twindesk.org/download/";

export interface EntornoSistema {
    os: OsId;
    /** ChromeOS, televisor sin Android u otro equipo donde su programa de escritorio no se instala. */
    soloNavegador?: boolean;
}

export interface PlanSistema {
    /** «programa»: se instala aquí · «navegador»: se usa desde aquí con otro equipo propio · «sin-equipo»: falta ese equipo. */
    modo: "programa" | "navegador" | "sin-equipo";
    resumen: string;
    pasos: string[];
    enlace: { etiqueta: string; url: string } | null;
    /** Lo que ocupa la descarga, dicho antes de pulsar. */
    descarga: string | null;
    permisos: string | null;
}

const PROGRAMA: Partial<Record<OsId, { sistema: string; ancla: string; descarga: string; permisos: string | null }>> = {
    macos: { sistema: "macOS 13 o posterior", ancla: "mac", descarga: "unos 44 MB", permisos: "macOS pedirá Grabación de pantalla, Accesibilidad y Monitorización de entrada." },
    windows: { sistema: "Windows 10 u 11", ancla: "windows", descarga: "unos 29 MB", permisos: null },
    linux: { sistema: "Linux con X11 o Wayland", ancla: "linux", descarga: "entre 21 y 35 MB según el formato", permisos: null },
    android: { sistema: "Android 10 o posterior", ancla: "android", descarga: "unos 36 MB", permisos: "Android pedirá permiso para instalar la app. La versión completa usa además Accesibilidad." },
};

/** Qué es este aparato, a partir del sistema ya detectado y del navegador. Los televisores con Android sí tienen su app. */
export function entornoSistema(os: OsId, agente: string): EntornoSistema {
    return { os, soloNavegador: os !== "android" && /\bCrOS\b|smart-?tv|\bTizen\b|web0s/i.test(agente) };
}

/**
 * ¿Esta neurona puede ser el equipo que se abre desde el navegador de otra? `kind` solo no basta: es el icono que
 * elige la persona, un PC con Windows táctil sale como «tablet» y un Chromebook (plataforma «otro») como «desktop».
 */
export function esEquipo(kind: string | undefined, plataforma?: string): boolean {
    if (plataforma && !/^(macos|windows|linux)/i.test(plataforma)) return false;
    return kind === "desktop" || kind === "laptop" || (kind === "tablet" && /^windows/i.test(plataforma ?? ""));
}

/** Decide cómo se usa en este aparato. `equipos`: nombres de los otros ordenadores de la cuenta; null si aún no se conocen. */
export function planSistema(entorno: EntornoSistema, equipos: readonly string[] | null): PlanSistema {
    const p = entorno.soloNavegador ? undefined : PROGRAMA[entorno.os];
    if (p) {
        return {
            modo: "programa",
            resumen: `En este aparato se usa con su programa (${p.sistema}).`,
            pasos: [
                "Instálalo aquí y en el otro aparato, y ábrelo en los dos.",
                "Empareja una vez comparando el código que muestran.",
                "Enciende en TwinDesk solo lo que quieras usar: todo empieza apagado.",
            ],
            enlace: { etiqueta: "Abrir la página de descarga", url: `${PAGINA}#${p.ancla}` },
            descarga: p.descarga,
            permisos: p.permisos,
        };
    }
    if (equipos && equipos.length > 0) {
        return {
            modo: "navegador",
            resumen: "En este aparato se usa desde el navegador, sin instalar nada.",
            pasos: [
                `En un ordenador tuyo (${equipos.slice(0, 3).join(", ")}), instala TwinDesk y enciende «TwinDesk Web».`,
                "Con los dos en la misma red Wi-Fi, ábrelo aquí con el botón.",
                "Escribe una vez el código que muestra el ordenador.",
            ],
            enlace: { etiqueta: "Abrir twindesk.local", url: TWINDESK_WEB_LOCAL },
            descarga: null,
            permisos: null,
        };
    }
    return {
        modo: "sin-equipo",
        resumen: `Este aparato lo usa desde el navegador, pero necesita un ordenador tuyo con TwinDesk${equipos ? " y tu cuenta aún no tiene otro" : ". Todavía no se ha podido ver si tu cuenta tiene uno"}.`,
        pasos: ["Abre StarSeed OS con tu cuenta en un Mac, un PC con Windows o un Linux, y vuelve aquí."],
        enlace: null,
        descarga: null,
        permisos: null,
    };
}
