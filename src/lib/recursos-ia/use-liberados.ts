"use client";

/**
 * Versiones liberadas para lo que hay en los nodos (REP1222F). Pregunta a Hugging Face por el lector de fuentes del
 * OS, como mucho una vez al día por modelo, y guarda lo comprobado en este navegador. No descarga ningún modelo.
 */
import { useEffect, useState } from "react";

import { buscable, buscarLiberada, claveOficial, masNuevaQueCabe, traerNuevas, type VersionLiberada } from "@/lib/astraura/modelos/liberados";
import { variantesDisponibles } from "@/lib/astraura/modelos/variantes";

const CLAVE = "starseed.ia.liberados.v1";
const DIA_MS = 24 * 60 * 60_000;
/** Un bot tiene que contestar deprisa: hasta 5.000 millones de parámetros. */
const MAXIMO_LIGERA_B = 5;

interface Guardado {
    /** Por clave del modelo oficial: `null` = se miró y no hay ninguna con el origen en orden. */
    porModelo: Record<string, { v: VersionLiberada | null; t: number }>;
    nuevas?: { memoria: number; capaz: VersionLiberada | null; ligera: VersionLiberada | null; t: number };
}

const vacio = (): Guardado => ({ porModelo: {} });
function leer(): Guardado {
    try {
        const g = JSON.parse(localStorage.getItem(CLAVE) ?? "null") as Guardado | null;
        return g?.porModelo ? g : vacio();
    } catch {
        return vacio();
    }
}
const guardar = (g: Guardado) => {
    try {
        localStorage.setItem(CLAVE, JSON.stringify(g));
    } catch {
        /* sin sitio: se vuelve a preguntar otro día */
    }
};

async function traer(url: string): Promise<string> {
    const r = await fetch(`/api/astraura/modelos-fuentes?u=${encodeURIComponent(url)}`, { signal: AbortSignal.timeout(20_000) });
    if (!r.ok) throw new Error(String(r.status));
    return r.text();
}

export interface Liberados {
    buscando: boolean;
    /** No se pudo leer Hugging Face: no es lo mismo que «no hay». */
    fallo: boolean;
    porModelo: Record<string, VersionLiberada | null>;
    /** La más nueva que cabe en la memoria dada, para Astraura y los agentes. */
    capaz: VersionLiberada | null;
    /** Y una pequeña, para bots y trabajo de fondo. */
    ligera: VersionLiberada | null;
}

/** `ids`: modelos descargados, con el nombre que da cada motor. `memoriaGb`: la del nodo que más presta. */
export function useLiberados(ids: readonly string[], memoriaGb: number): Liberados {
    const [e, setE] = useState<Liberados>({ buscando: true, fallo: false, porModelo: {}, capaz: null, ligera: null });
    const firma = [...new Set(ids.filter(buscable).map(claveOficial))].sort().join("|");
    // La memoria libre baila: solo se vuelve a buscar si cambia un giga entero.
    const memoria = Math.floor(memoriaGb);
    useEffect(() => {
        if (!variantesDisponibles().disponible) {
            setE((x) => ({ ...x, buscando: false }));
            return;
        }
        let vivo = true;
        void (async () => {
            const g = leer();
            const porModelo: Liberados["porModelo"] = {};
            let fallo = false;
            for (const clave of firma ? firma.split("|") : []) {
                const ya = g.porModelo[clave];
                if (!ya || Date.now() - ya.t > DIA_MS) {
                    try {
                        g.porModelo[clave] = { v: await buscarLiberada(clave, traer), t: Date.now() };
                    } catch {
                        fallo = true;
                    }
                }
                if (g.porModelo[clave]) porModelo[clave] = g.porModelo[clave].v;
                if (!vivo) return;
            }
            if (!g.nuevas || g.nuevas.memoria !== memoria || Date.now() - g.nuevas.t > DIA_MS) {
                const lista = await traerNuevas(traer);
                if (lista.length) {
                    const [capaz, ligera] = await Promise.all([masNuevaQueCabe(lista, memoria, traer), masNuevaQueCabe(lista, memoria, traer, MAXIMO_LIGERA_B)]);
                    g.nuevas = { memoria, capaz, ligera, t: Date.now() };
                } else fallo = true;
            }
            guardar(g);
            if (vivo) setE({ buscando: false, fallo, porModelo, capaz: g.nuevas?.capaz ?? null, ligera: g.nuevas?.ligera ?? null });
        })();
        return () => {
            vivo = false;
        };
    }, [firma, memoria]);
    return e;
}
