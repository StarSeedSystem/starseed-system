/*
 * ossu — Currículo OSSU (Open Source Society University) como DATOS
 * (`config/educacion-ossu.json`: 63 cursos, MIT del repo; cursos de sus anfitriones — el OS ENLAZA, no copia). Puro.
 */

import datos from "../../../config/educacion-ossu.json";
import type { UpsertGuideInput } from "@/lib/education/study";

export interface CursoOssu {
    orden: number; seccion: string; bloque: string; nombre: string; url: string;
    anfitrion: string; alternativas: { nombre?: string; url: string }[]; duracion: string;
    esfuerzo: string; requisitos: string; nodo: string; opcional: boolean;
}

export interface SeccionOssu { seccion: string; bloque: string; temas: string[]; nodo: string; }

interface DatosOssu {
    aviso_licencia: string; commit_main: string; fecha_commit: string; cursos_total: number;
    secciones: SeccionOssu[]; cursos: CursoOssu[];
}

const OSSU = datos as unknown as DatosOssu;

/** Aviso de licencia: el MIT cubre la lista OSSU, no el material de los cursos enlazados. */
export const AVISO_LICENCIA_OSSU = OSSU.aviso_licencia;

export function versionOssu() { return { commit: OSSU.commit_main, fecha: OSSU.fecha_commit }; }

export function seccionesOssu() { return OSSU.secciones; }

export function contadorCursosOssu() { return OSSU.cursos_total; }

export function bloquesOssu() { const b: string[] = []; for (const s of OSSU.secciones) if (!b.includes(s.bloque)) b.push(s.bloque); return b; }

export function cursosOssu() { return OSSU.cursos.slice().sort((a, b) => a.orden - b.orden); }

export function cursosDeSeccion(seccion: string) { return OSSU.cursos.filter(c => c.seccion === seccion).sort((a, b) => a.orden - b.orden); }

export function cursosDeNodo(nodoId: string) { return OSSU.cursos.filter(c => c.nodo === nodoId); }

export function nodosConOssu() { const v = new Set<string>(), o: string[] = []; for (const s of OSSU.secciones) if (!v.has(s.nodo)) { v.add(s.nodo); o.push(s.nodo); } for (const c of OSSU.cursos) if (!v.has(c.nodo)) { v.add(c.nodo); o.push(c.nodo); } return o; }

function q(s: string) { return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); }

const E2I: Record<string, string[]> = { algoritmo: ["algorithm"], algoritmos: ["algorithms"], bases: ["databases"], datos: ["data"], criptografia: ["cryptography"], encriptacion: ["cryptography"], programacion: ["programming"], red: ["network"], redes: ["networks"], seguridad: ["security"], sistema: ["system"], sistemas: ["systems"] };

export function buscarEnOssu(consulta: string, max = 5) {
    const ps = q(consulta).split(/\s+/).filter(Boolean).map(p => [p, ...(E2I[q(p)] ?? [])]);
    if (!ps.length) return [];
    const ts = new Map(OSSU.secciones.map(s => [s.seccion, `${s.seccion} ${s.temas.join(" ")}`] as const));
    const out: CursoOssu[] = [];
    for (const c of OSSU.cursos) {
        const p = q(`${c.nombre} ${ts.get(c.seccion) ?? ""}`);
        if (ps.every(fs => fs.some(f => p.includes(f)))) { out.push(c); if (out.length >= max) return out; }
    }
    return out;
}

export function itinerarioOssu(): UpsertGuideInput {
    const secs = OSSU.secciones.map(sec => {
        const cs = OSSU.cursos.filter(c => c.seccion === sec.seccion);
        const ls = sec.temas.length ? [`Temas: ${sec.temas.map(t => `"${t}"`).join(", ")}.`] : [];
        for (const c of cs) ls.push(`- "${c.nombre}" · ${c.duracion} · ${c.esfuerzo}`);
        return { title: sec.seccion, body: ls.join("\n"), resources: cs.map(c => ({ label: c.nombre, url: c.url, kind: "curso" as const })) };
    });
    const { commit, fecha } = versionOssu();
    return { title: "Currículo de Informática de OSSU", topic: "Programación", summary: `Ruta completa de ciencia de la computación de la Open Source Society University (OSSU), leída en ${fecha} del commit ${commit}. ${AVISO_LICENCIA_OSSU}`, kind: "itinerario", sections: secs };
}
