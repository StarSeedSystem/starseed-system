/*
 * ossu — Currículo de Informática de OSSU (Open Source Society University)
 * como DATOS: `config/educacion-ossu.json` (63 cursos, 15 secciones; MIT del
 * repositorio, cursos enlazados de sus anfitriones — el OS ENLAZA, nunca copia).
 * Puro: sin red, sin disco, sin reloj.
 */

import datos from "../../../config/educacion-ossu.json";
import type { UpsertGuideInput } from "@/lib/education/study";

export interface CursoOssu {
    orden: number;
    seccion: string;
    bloque: string;
    nombre: string;
    url: string;
    /** Anfitrión visible del enlace: el OS enlaza, nunca copia el material. */
    anfitrion: string;
    duracion: string;
    esfuerzo: string;
    requisitos: string;
    nodo: string;
    /** En OSSU es «elige una de estas»: se marca en la interfaz. */
    opcional_a_elegir: boolean;
    alternativas: { nombre: string; url: string }[];
}

export interface SeccionOssu {
    seccion: string;
    bloque: string;
    temas: string[];
    nodo: string;
    /** Ordinales de los cursos de la sección, según el dato. */
    cursos: number[];
}

interface DatosOssu {
    aviso_licencia: string;
    commit_main: string;
    fecha_commit: string;
    cursos_total: number;
    secciones: SeccionOssu[];
    cursos: CursoOssu[];
}

const OSSU = datos as DatosOssu;

/** Aviso de licencia: el MIT cubre la lista de OSSU, no el material de los cursos enlazados. */
export const AVISO_LICENCIA_OSSU: string = OSSU.aviso_licencia;

/** Versión del dato: commit de OSSU del que se leyó y fecha de esa lectura. */
export function versionOssu(): { commit: string; fecha: string } {
    return { commit: OSSU.commit_main.slice(0, 7), fecha: OSSU.fecha_commit };
}

/** Las 15 secciones del currículo, en el orden del repositorio. */
export function seccionesOssu(): SeccionOssu[] {
    return OSSU.secciones;
}

/** El contador oficial de cursos (63) que trae el dato de base. */
export function contadorCursosOssu(): number {
    return OSSU.cursos_total;
}

/** Bloques únicos, en orden de aparición: Intro CS, Core CS, Advanced CS, Final project. */
export function bloquesOssu(): string[] {
    const bloques: string[] = [];
    for (const s of seccionesOssu()) if (!bloques.includes(s.bloque)) bloques.push(s.bloque);
    return bloques;
}

/** Los 63 cursos, en orden. */
export function cursosOssu(): CursoOssu[] {
    return OSSU.cursos.slice().sort((a, b) => a.orden - b.orden);
}

/** Los cursos de una sección concreta, en orden. */
export function cursosDeSeccion(seccion: string): CursoOssu[] {
    return OSSU.cursos.filter((c) => c.seccion === seccion).sort((a, b) => a.orden - b.orden);
}

/** Cursos asignados a un nodo del catálogo de Educación, en su orden. */
export function cursosDeNodo(nodoId: string): CursoOssu[] {
    return OSSU.cursos.filter((c) => c.nodo === nodoId);
}

/** Sin acentos, sin mayúsculas: «Máquina» compara igual que "machine". */
function quitarAcentos(s: string): string {
    return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/** El currículo está en inglés: estas formas hacen que «seguridad» encuentre «security». */
const ESPAÑOL_A_INGLÉS: Record<string, string> = {
    algoritmo: "algorithm", algoritmos: "algorithms", bases: "databases", datos: "data",
    criptografia: "cryptography", encriptacion: "cryptography", programacion: "programming",
    red: "network", redes: "networks", seguridad: "security", sistema: "system", sistemas: "systems",
};

/**
 * Búsqueda por palabras en el nombre del curso y en los temas de su sección
 * (sin acentos ni mayúsculas). Devuelve hasta `max` cursos en su orden.
 */
export function buscarEnOssu(consulta: string, max = 5): CursoOssu[] {
    const palabras = quitarAcentos(consulta)
        .split(/\s+/)
        .filter(Boolean)
        .map((p) => [p, ESPAÑOL_A_INGLÉS[p] ?? ""].filter(Boolean));
    if (!palabras.length) return [];
    const textoSeccion = new Map(
        OSSU.secciones.map((s) => [s.seccion, `${s.seccion} ${s.temas.join(" ")}`] as const),
    );
    const out: CursoOssu[] = [];
    for (const c of OSSU.cursos) {
        const paja = quitarAcentos(`${c.nombre} ${textoSeccion.get(c.seccion) ?? ""}`);
        if (palabras.every((formas) => formas.some((f) => paja.includes(f)))) {
            out.push(c);
            if (out.length >= max) return out;
        }
    }
    return out;
}

/**
 * El currículo completo como itinerario de guías (forma de `UpsertGuideInput`
 * de study.ts): una sección por sección OSSU, el `body` lista los temas (en
 * inglés, tal cual están en el dato, entre comillas) y la duración y el
 * esfuerzo de cada curso; las URL van solo en los recursos.
 */
export function itinerarioOssu(): UpsertGuideInput {
    const secciones = OSSU.secciones.map((sec) => {
        const cursos = cursosDeSeccion(sec.seccion);
        const lineas = sec.temas.length
            ? [`Temas: ${sec.temas.map((t) => `"${t}"`).join(", ")}.`]
            : [];
        for (const c of cursos) lineas.push(`- "${c.nombre}" · ${c.duracion} · ${c.esfuerzo}`);
        return {
            title: sec.seccion,
            body: lineas.join("\n"),
            resources: cursos.map((c) => ({ label: c.nombre, url: c.url, kind: "curso" as const })),
        };
    });
    const { commit, fecha } = versionOssu();
    return {
        title: "Ruta de Ciencias de la Computación (OSSU)",
        topic: "Programación",
        summary: `Ruta completa de Ciencias de la Computación de la Open Source Society University (OSSU): ${contadorCursosOssu()} cursos, leída en ${fecha} del commit ${commit}. ${AVISO_LICENCIA_OSSU}`,
        kind: "itinerario",
        sections: secciones,
    };
}
