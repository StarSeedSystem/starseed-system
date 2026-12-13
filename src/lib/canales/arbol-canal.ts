/**
 * Árbol de carpetas y archivos de un canal (modelo puro, sin node ni React).
 * Lo comparten el árbol 2D propio y el visor 3D de ramas 4D: un solo recorrido produce una lista de elementos con
 * su padre, y de ahí salen el `Grafo4D` (3D), la jerarquía (2D) y la disposición radial.
 * Los datos vienen de `GET /api/mando/canales/archivos?ver=arbol`; los cerebros, del navegador con sesión.
 */
import {
    anadirArista,
    anadirNodo,
    crearGrafo,
    type Grafo4D,
    type Nodo,
} from "@/lib/ramas4d/modelo";
import { tipoDeArchivo, type IdCanalEspacio, type TipoArchivo } from "./espacio-canal";

export type TipoItemArbol = TipoArchivo | "carpeta" | "canal" | "raiz" | "cerebro" | "memoria";

export interface NodoArbol {
    raizId: string;
    ruta: string;
    nombre: string;
    esCarpeta: boolean;
    tipo: TipoArchivo | "carpeta";
    tamano?: number;
    modificado?: string;
    /** Solo carpetas: false = no se bajó a ella (profundidad o tope). */
    cargada?: boolean;
}

export interface RaizArbol {
    id: string;
    nombre: string;
    ruta: string;
    descripcion?: string;
    nodos?: NodoArbol[];
    /** Hasta qué nivel se bajó en esta raíz. */
    profundidad?: number;
    error?: string;
}

export interface CerebroArbol {
    id: string;
    nombre: string;
    archivos: Array<{ id: string; nombre: string }>;
    /** Archivos de memoria que no se muestran por el tope. */
    faltan?: number;
}

export interface ItemArbol {
    id: string;
    padre: string | null;
    titulo: string;
    esCarpeta: boolean;
    tipo: TipoItemArbol;
    nivel: number;
    raizId?: string;
    ruta?: string;
    /** Página real a la que se abre (solo cerebros). */
    href?: string;
    cargada?: boolean;
    tamano?: number;
    modificado?: string;
    /** Elementos de esta carpeta que no se muestran por el tope. */
    faltan?: number;
}

export interface JerarquiaArbol {
    item: ItemArbol;
    hijos: JerarquiaArbol[];
}

export const ID_CANAL = (canal: string) => `canal:${canal}`;
export const ID_RAIZ = (raizId: string) => `raiz:${raizId}`;
export const ID_ITEM = (raizId: string, ruta: string) => `arb:${raizId}:${ruta}`;
export const ID_CEREBRO = (id: string) => `cer:${id}`;
export const ID_MEMORIA = (cerebroId: string, archivoId: string) => `mem:${cerebroId}:${archivoId}`;
export const RAIZ_CEREBROS = "cerebros";

const FORMATO: Record<TipoArchivo, string> = {
    texto: "texto", codigo: "texto", imagen: "imagen", video: "video", audio: "audio", "3d": "modelo3d", otro: "documento",
};

function tipoNodoDe(it: ItemArbol): string {
    if (it.tipo === "canal") return "proyecto";
    if (it.tipo === "cerebro" || it.tipo === "memoria") return it.tipo;
    return it.esCarpeta ? "carpeta" : "archivo";
}

function dirDe(ruta: string): string {
    const i = ruta.lastIndexOf("/");
    return i < 0 ? "" : ruta.slice(0, i);
}

/**
 * Elementos del árbol en orden de recorrido (padres antes que hijos): canal → raíces → carpetas/archivos.
 * `faltan` es el mapa «ruta de carpeta → cuántos elementos no se muestran» de la respuesta del servidor.
 */
export function itemsDeArbol(
    canal: string,
    raices: readonly RaizArbol[],
    nodos: readonly NodoArbol[],
    cerebros?: readonly CerebroArbol[] | null,
    faltan: Readonly<Record<string, number>> = {},
): ItemArbol[] {
    const items: ItemArbol[] = [{ id: ID_CANAL(canal), padre: null, titulo: `Canal ${canal}`, esCarpeta: true, tipo: "canal", nivel: 0 }];
    const existentes = new Set<string>([items[0].id]);
    const nivelDe = new Map<string, number>([[items[0].id, 0]]);
    const porRaiz = new Map<string, NodoArbol[]>();
    for (const n of nodos) {
        const l = porRaiz.get(n.raizId) ?? [];
        l.push(n);
        porRaiz.set(n.raizId, l);
    }
    for (const r of raices) {
        const idR = ID_RAIZ(r.id);
        if (existentes.has(idR)) continue;
        items.push({ id: idR, padre: items[0].id, titulo: r.nombre, esCarpeta: true, tipo: "raiz", nivel: 1, raizId: r.id, ruta: r.ruta, faltan: faltan[r.ruta] });
        existentes.add(idR);
        nivelDe.set(idR, 1);
        // Padres antes que hijos: ordenar por profundidad de la ruta (estable).
        const propios = [...(porRaiz.get(r.id) ?? [])].sort((a, b) => a.ruta.split("/").length - b.ruta.split("/").length);
        const rutas = new Set(propios.map((n) => n.ruta));
        for (const n of propios) {
            const id = ID_ITEM(r.id, n.ruta);
            if (existentes.has(id)) continue;
            const d = dirDe(n.ruta);
            const idPadre = d !== r.ruta && rutas.has(d) ? ID_ITEM(r.id, d) : idR;
            const nivelPadre = nivelDe.get(idPadre) ?? 1;
            nivelDe.set(id, nivelPadre + 1);
            items.push({
                id, padre: idPadre, titulo: n.nombre, esCarpeta: n.esCarpeta, tipo: n.esCarpeta ? "carpeta" : n.tipo,
                nivel: nivelPadre + 1, raizId: r.id, ruta: n.ruta, cargada: n.cargada, tamano: n.tamano, modificado: n.modificado,
                faltan: n.esCarpeta ? faltan[n.ruta] : undefined,
            });
            existentes.add(id);
        }
    }
    if (cerebros && cerebros.length > 0) {
        const idR = ID_RAIZ(RAIZ_CEREBROS);
        items.push({ id: idR, padre: items[0].id, titulo: "Cerebros de StarSeed OS", esCarpeta: true, tipo: "raiz", nivel: 1, raizId: RAIZ_CEREBROS });
        for (const c of cerebros) {
            const idC = ID_CEREBRO(c.id);
            if (existentes.has(idC)) continue;
            items.push({ id: idC, padre: idR, titulo: c.nombre, esCarpeta: true, tipo: "cerebro", nivel: 2, href: `/cerebro?cerebro=${encodeURIComponent(c.id)}`, faltan: c.faltan });
            existentes.add(idC);
            for (const a of c.archivos) {
                const idM = ID_MEMORIA(c.id, a.id);
                if (existentes.has(idM)) continue;
                items.push({ id: idM, padre: idC, titulo: a.nombre, esCarpeta: false, tipo: "memoria", nivel: 3, href: `/memorias?recuerdo=${encodeURIComponent(a.id)}` });
                existentes.add(idM);
            }
        }
    }
    return items;
}

/** Jerarquía para el árbol 2D (la raíz es el canal). */
export function jerarquiaDe(items: readonly ItemArbol[]): JerarquiaArbol | null {
    if (items.length === 0) return null;
    const mapa = new Map<string, JerarquiaArbol>(items.map((item) => [item.id, { item, hijos: [] }]));
    let raiz: JerarquiaArbol | null = null;
    for (const it of items) {
        const h = mapa.get(it.id)!;
        const p = it.padre ? mapa.get(it.padre) : undefined;
        if (p) p.hijos.push(h);
        else if (!raiz) raiz = h;
    }
    return raiz;
}

/** Grafo 4D para el visor 3D: aristas `contiene`, y `ramas` rellenas (la disposición radial las lee). */
export function grafoDeArbol(
    canal: IdCanalEspacio | string,
    raices: readonly RaizArbol[],
    nodos: readonly NodoArbol[],
    cerebros?: readonly CerebroArbol[] | null,
    faltan: Readonly<Record<string, number>> = {},
    ahora: number = Date.now(),
): Grafo4D {
    const grafo = crearGrafo();
    for (const it of itemsDeArbol(canal, raices, nodos, cerebros, faltan)) {
        const t = it.modificado ? Date.parse(it.modificado) : NaN;
        const nodo: Nodo = {
            id: it.id,
            tipo: tipoNodoDe(it),
            titulo: it.titulo,
            formato: it.esCarpeta || it.tipo === "canal" ? "carpeta" : it.tipo === "memoria" ? "texto" : FORMATO[tipoDeArchivo(it.titulo)],
            ref: it.href ?? it.ruta ?? it.id,
            alcance: "privado",
            dueno: String(canal),
            capas: [it.raizId ?? "canal"],
            t_creado: Number.isFinite(t) ? t : ahora,
            t_actividad: Number.isFinite(t) ? t : ahora,
            peso: it.tipo === "canal" ? 1 : it.esCarpeta ? 0.8 : 0.5,
            etiquetas: [],
        };
        if (!anadirNodo(grafo, nodo)) continue;
        if (it.padre && grafo.nodos.has(it.padre)) {
            anadirArista(grafo, { de: it.padre, a: it.id, tipo: "contiene", t: nodo.t_creado, intensidad: 1 });
            grafo.ramas.set(it.padre, [...(grafo.ramas.get(it.padre) ?? []), it.id]);
        }
    }
    return grafo;
}

/** Índice del padre de cada nodo, en el orden de `grafo.nodos` (-1 = sin padre). Es lo que pide la disposición radial. */
export function padresDe(grafo: Grafo4D): number[] {
    const ids = [...grafo.nodos.keys()];
    const indice = new Map(ids.map((id, i) => [id, i]));
    const padre = new Map<string, string>();
    for (const [p, hijos] of grafo.ramas) for (const h of hijos) padre.set(h, p);
    return ids.map((id) => {
        const p = padre.get(id);
        return p !== undefined && indice.has(p) ? indice.get(p)! : -1;
    });
}

/**
 * De un nodo pulsado a `{raizId, ruta}`. Vale para carpetas y archivos del repo/capa (`arb:<raiz>:<ruta>`) y para
 * una raíz (`ruta` vacía: el que llama usa la ruta de la raíz). Devuelve null para el canal y los cerebros.
 */
export function rutaDeNodo(id: string): { raizId: string; ruta: string } | null {
    if (id.startsWith("arb:")) {
        const resto = id.slice(4);
        const i = resto.indexOf(":");
        if (i <= 0 || i === resto.length - 1) return null;
        return { raizId: resto.slice(0, i), ruta: resto.slice(i + 1) };
    }
    if (id.startsWith("raiz:")) {
        const raizId = id.slice(5);
        return raizId && raizId !== RAIZ_CEREBROS ? { raizId, ruta: "" } : null;
    }
    return null;
}
