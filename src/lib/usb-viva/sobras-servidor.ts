/**
 * USB StarSeed Viva · lo que sobra y qué decidió Maggasukha (USV0101A). SOLO servidor.
 *
 * Aquí no se borra nada: se lee la lista que deja `usb_sobras.py` y se anota la decisión. Borra la próxima
 * pasada de la copia, después de volver a comprobar cada archivo.
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { entornoReal } from "./servidor";
import type { DecisionSobras, GrupoSobras, SobrasUsb } from "./tipos";

const TOPE_ARCHIVOS = 100;

interface ListaCruda {
    t?: number;
    sin_mirar?: string[];
    grupos?: { id: string; carpeta: string; motivo: string; otra_copia: boolean; bytes: number; n: number; archivos: { v: string; rel: string; bytes: number }[] }[];
    borrado?: { t: number; n: number; bytes: number; quedan: number };
}
type Decisiones = Record<string, { decision: "borrar" | "conservar"; t: number }>;

/** Null si el archivo no existe; si existe y no se puede leer, falla: no se pisa lo ya decidido. */
async function leer<T>(ruta: string): Promise<T | null> {
    try {
        return JSON.parse(await fs.readFile(ruta, "utf8")) as T;
    } catch (e) {
        if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw e;
    }
}

export async function verSobras(local: string = entornoReal().local): Promise<SobrasUsb> {
    const [l, d] = await Promise.all([leer<ListaCruda>(path.join(local, "sobras.json")), leer<Decisiones>(path.join(local, "sobras-decisiones.json"))]);
    return {
        revisadaMs: l?.t ? l.t * 1000 : null,
        sinMirar: l?.sin_mirar ?? [],
        borrado: l?.borrado ? { ...l.borrado, t: l.borrado.t * 1000 } : null,
        grupos: (l?.grupos ?? []).map((g): GrupoSobras => ({
            id: g.id, carpeta: g.carpeta, motivo: g.motivo, otraCopia: g.otra_copia, bytes: g.bytes, n: g.n,
            archivos: g.archivos.slice(0, TOPE_ARCHIVOS).map((a) => ({ ruta: `${a.v}/${a.rel}`, bytes: a.bytes })),
            decision: d?.[g.id]?.decision ?? null,
        })),
    };
}

let cola: Promise<unknown> = Promise.resolve();
/** Falso si ese grupo ya no está en la lista (se revisó otra vez o ya se borró). */
export function decidirSobras(id: string, decision: DecisionSobras, local: string = entornoReal().local, ahora = Date.now()): Promise<boolean> {
    const tarea = cola.then(async () => {
        const l = await leer<ListaCruda>(path.join(local, "sobras.json"));
        if (!l?.grupos?.some((g) => g.id === id)) return false;
        const f = path.join(local, "sobras-decisiones.json");
        const d: Decisiones = { ...(await leer<Decisiones>(f)) };
        delete d[id];
        if (decision !== "nada") d[id] = { decision, t: ahora / 1000 };
        await fs.writeFile(`${f}.web.tmp`, `${JSON.stringify(d, null, 1)}\n`);
        await fs.rename(`${f}.web.tmp`, f);
        return true;
    });
    cola = tarea.catch(() => undefined);
    return tarea;
}
