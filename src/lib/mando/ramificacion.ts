/**
 * Ramificación multiagéntica (Ola 241 · Genesis · solo servidor)
 * ─────────────────────────────────────────────────────────────────────────────
 * El árbol vivo de cada ola: tareas → dependencias → agente que la escribe (modelo,
 * proveedor, fase, tokens reales, ventana) → revisor → commit. Lo consume la pestaña
 * «Procesos» de Genesis (`ramificacion-agentes.tsx`) y `GET /api/mando/ramificacion`.
 *
 * Fuentes, en este orden de verdad:
 *  1. Las colas del disco (`olas/cola-*.json`): estructura (tareas, dependencias, títulos).
 *  2. `olas/progreso.json` y `olas/pasos/<id>.jsonl` de ESTA máquina.
 *  3. El bus `relevo_eventos` (Supabase): lo que hicieron los orquestadores de la Mac y de
 *     la nube (inicio, paso, commit, fallo…). Sin el bus, una ola que corre en el contenedor
 *     de Cowork sería invisible desde la Mac, porque su progreso.json vive allí.
 *  4. Los latidos (Mac + bus): qué está haciendo cada agente AHORA.
 *
 * Tolerante: cualquier fuente que falte se ignora y el árbol se construye con el resto.
 * ⚠️ Seguridad: no devuelve claves ni rutas absolutas; solo identificadores de trabajo.
 */

import { readFile, stat } from "node:fs/promises";
import path from "node:path";

import {
    leerAsuntosDeMain,
    leerColas,
    leerLatidos,
    leerCommitsDeOlas,
    leerLatidosDelBus,
    leerProgreso,
} from "@/lib/mando/lector-local";
import { idEnAsuntos } from "@/lib/mando/medidores";
import { clasificar } from "@/lib/mando/reintento-inteligente";
import type { FotoEnjambre, LatidoTarea, TareaOla } from "@/lib/mando/tipos";
import { raizDelProyecto } from "@/lib/mando/raiz";
import { crearCacheArchivos, leerTextoRecordado, porTandas } from "@/lib/mando/cache-archivos";
import { filasRecientes } from "@/lib/mando/bus-remoto";

/**
 * Segundos sin avance a partir de los cuales un latido deja de contar como «en curso».
 * Cinco minutos: el orquestador refresca cada ~2 min, así que dos refrescos perdidos ya
 * significan que ese agente no está vivo.
 */
export const LATIDO_FRESCO_S = 300;

/**
 * Los latidos que cuentan como «en curso». PURA.
 *
 * (VIS1223A, 2026-12-23) Los de ESTA máquina ya pasaron su prueba en `leerLatidos`: su archivo se reescribió hace
 * menos de 3 min, así que el orquestador vive y es él quien corta lo colgado. `claude -p` no escribe en su registro
 * hasta acabar (659 bytes en 21 min, medido): por silencio, sus tareas desaparecían de la pantalla a los 5 min.
 */
export function latidosFrescos<T extends { cola?: string; tarea: string; quietoSegundos?: number }>(
    todos: T[],
    clavesDeAqui: Set<string>,
): T[] {
    return todos.filter(
        (l) => clavesDeAqui.has(claveLatido(l.cola ?? "", l.tarea)) || (l.quietoSegundos ?? 0) <= LATIDO_FRESCO_S,
    );
}

/** Un paso registrado de una tarea (escritura, tsc, tests, revision, integracion). */
export interface PasoRama {
    t: string;
    paso: string;
    donde: string;
    datos: Record<string, string | number | boolean>;
}

/** Un evento del bus relacionado con la tarea (inicio, aviso, reenrutado, proveedor…). */
export interface EventoRama {
    t: string;
    tipo: string;
    texto: string;
    donde: string;
}

/** Una tarea dentro del árbol de su ola, con todo lo que se sabe de ella. */
export interface RamaTarea {
    id: string;
    ola: string;
    /** Cola de la que salió (sin `cola-`), para poder reasignarla o moverla. */
    cola: string;
    titulo: string;
    dependencias: string[];
    /** pendiente · en_curso · commit · sin_cambios · fallo · fallo_tsc · fallo_tests · conflicto · bloqueante · bloqueada · informe (imaginación profunda) */
    estado: string;
    /** (2026-09-29) `analisis` si es una sesión de imaginación profunda: lee y escribe un informe, no integra código. */
    tipo?: "analisis";
    /** Profundidad por dependencias (0 = sin dependencias). */
    nivel: number;
    /** Dónde corrió o corre: mac · nube · null si nunca empezó. */
    donde: string | null;
    /** Desde qué medio se usaron las APIs: hermes · claude · terminal · mando · cron… */
    medio: string | null;
    modelo: string;
    proveedor: string;
    revisor: string;
    sha: string;
    nota: string;
    segundos: number;
    modelosFallidos: string[];
    pasos: PasoRama[];
    eventos: EventoRama[];
    /** Latido si un agente la tiene entre manos ahora mismo. */
    vivo: LatidoTarea | null;
    /** Alcance (2026-09-07, Ola 269 · paso `alcance` del orquestador): qué archivos se pidieron, cuántos se tocaron, cuáles faltan. */
    alcance: AlcanceRama | null;
    /** Resumen de la pasada de revisión (revisor, segundos, intentos, bloqueante). */
    revision: RevisionRama | null;
    /** Por qué la tarea espera el visto bueno (del evento `esperando_aprobacion`, `datos.motivo`). */
    motivoAprobacion: string | null;
    /** Nota del evento `bloqueada`: «dependencia no integrada: J1 (sin_cambios)» o similar. */
    bloqueadaPor: string | null;
    /**
     * Qué hacer con ella según la revisión escrita: `reintentar` con la objeción literal,
     * `esperar` o `descartar`. Se calcula AQUÍ, en el servidor, porque la objeción vive en
     * `olas/revisiones.md` y el navegador no puede leer ese archivo.
     *
     * (2026-09-22) Antes lo calculaba el componente con `clasificar(tarea, {}, "")` — con el
     * progreso y las revisiones VACÍOS — así que absolutamente toda tarea rechazada salía
     * como «descartar: rechazo sin razón escrita», aunque su revisión dijese «sí, bloqueante»
     * y explicase el arreglo en tres líneas. El panel ofrecía descartar 24 trabajos por falta
     * de una razón que sí estaba escrita.
     */
    veredicto: { accion: string; motivo: string } | null;
    /** Si espera el visto bueno humano: la rama lista, su diff y lo que dijo el revisor. */
    aprobacion: { rama: string; sha: string; diffstat: string; revision: string; bloqueante: boolean; modelo: string; desde: string; impacto: ImpactoRama | null } | null;
    /** Radio de impacto del diff según el grafo del código (GitNexus), si la máquina lo tiene. */
    impacto: ImpactoRama | null;
}

/** Lo que `gitnexus detect-changes` dice de un diff: cuántos flujos de ejecución toca y con qué riesgo. */
export interface ImpactoRama {
    archivos: number;
    simbolos: number;
    flujos: number;
    /** low · medium · high · critical. */
    riesgo: string;
    detalle: string[];
}

/** Alcance de una tarea (paso `alcance` del orquestador, Olas 259-261 · 2026-09-07). */
export interface AlcanceRama {
    pedidos: number;
    tocados: number;
    /** Archivos pedidos que NO se tocaron (ya como array, sin vacíos). */
    faltan: string[];
    /** true si el orquestador hizo la pasada de compleción. */
    completado: boolean;
}

/** Resumen de la pasada de revisión de una tarea (paso `revision` del orquestador). */
export interface RevisionRama {
    revisor: string;
    segundos: number | null;
    intentos: number | null;
    bloqueante: boolean;
}

/** Una ola con su árbol de tareas y el recuento. */
export interface RamaOla {
    id: string;
    numero: number;
    tareas: RamaTarea[];
    total: number;
    hechas: number;
    enCurso: number;
    fallidas: number;
    sinCambios: number;
    pendientes: number;
    esperandoAprobacion: number;
    /** Cuántas quedaron bloqueadas por una dependencia no integrada (evento `bloqueada`, Ola 269). */
    bloqueadas: number;
    /** (2026-09-29) Sesiones de imaginación profunda con su informe escrito: terminadas sin código que integrar. */
    informes?: number;
    /** true si algún agente está latiendo en esta ola. */
    viva: boolean;
}

/** Lo que devuelve `GET /api/mando/ramificacion`. */
export interface Ramificacion {
    generadoEn: string;
    olas: RamaOla[];
    latidos: LatidoTarea[];
    enjambres: FotoEnjambre[];
    /** Cuántas olas hay en total en disco (por si el cliente quiere pedir más). */
    olasEnDisco: number;
}

const RAÍZ = raizDelProyecto();
const TIPOS_BUS = [
    "inicio", "paso", "commit", "bloqueante", "fallo", "sin_cambios", "conflicto",
    "reintento", "reenrutado", "proveedor", "aviso", "estancado", "cola_terminada", "arranque",
    "reasignado", "reasignada", "esperando_aprobacion", "aprobacion", "rechazada", "pendiente_aprobacion",
    "bloqueada", "informe",
];
// `bloqueada` es terminal: la tarea se queda parada por una dependencia que no se integró.
// `informe` (2026-09-29) cierra una sesión de imaginación profunda: terminó bien sin código que integrar.
const TERMINALES = new Set(["commit", "bloqueante", "sin_cambios", "sustituida", "fallo", "conflicto", "reasignada", "rechazada", "pendiente_aprobacion", "bloqueada", "informe"]);
const PREFIJO_PROVEEDOR: Record<string, string> = { nvidia: "nim" };

/** `impacto` tal como lo publica el orquestador (paso `impacto` o datos de `esperando_aprobacion`). */
function leerImpacto(v: unknown): ImpactoRama | null {
    const d = objeto(v);
    if (typeof d.riesgo !== "string" && typeof d.simbolos !== "number") return null;
    return {
        archivos: número(d.archivos, 0),
        simbolos: número(d.simbolos, 0),
        flujos: número(d.flujos, 0),
        riesgo: texto(d.riesgo) || "?",
        detalle: Array.isArray(d.detalle) ? (d.detalle as unknown[]).map(String).filter(Boolean).slice(0, 8) : [],
    };
}

function texto(v: unknown): string {
    return typeof v === "string" ? v : "";
}
function número(v: unknown, alternativo: number): number {
    return typeof v === "number" && Number.isFinite(v) ? v : alternativo;
}
function objeto(v: unknown): Record<string, unknown> {
    return typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}
function plano(v: Record<string, unknown>): Record<string, string | number | boolean> {
    const salida: Record<string, string | number | boolean> = {};
    for (const [k, val] of Object.entries(v)) {
        if (typeof val === "string" || typeof val === "number" || typeof val === "boolean") salida[k] = val;
    }
    return salida;
}

/** Proveedor a partir del id del modelo (`nvidia/…` → nim, `xkiro/…` → xkiro). */
export function proveedorDe(modelo: string): string {
    const p = modelo.split("/", 1)[0] ?? "";
    return PREFIJO_PROVEEDOR[p] ?? p;
}

/** Número de ola extraído de su etiqueta («Ola 240 · estudio de voces» → 240). */
export function numeroOla(etiqueta: string): number {
    const m = /(\d{2,4})/.exec(etiqueta);
    return m ? Number.parseInt(m[1], 10) : 0;
}

/**
 * Clave de identidad de una tarea: `ola|id`. Los ids se REPITEN entre olas (R1-R4 de la
 * Ola 227 y de la 247 no son las mismas), así que deduplicar solo por id hacía invisibles
 * las tareas del bus cuando esta máquina ya conocía una cola vieja con esos ids (2026-09-05).
 */
export function claveTarea(ola: string, id: string): string {
    return `${ola}|${id}`;
}

/** Nombre de cola normalizado: sin `cola-` ni `.json`, como hace `TareaOla.cola`. */
function normalizarCola(cola: string): string {
    return cola.replace(/^cola-/, "").replace(/\.json$/, "");
}

/**
 * Clave de un latido: `cola|tarea`. Los latidos llegan por el bus con otro formato de cola
 * que los locales (`cola-247-rito-fluido.json` vs `247-rito-fluido`), así que aquí se
 * normaliza; sin esto, el latido de «R2» de la Ola 247 se pegaba a la «R2» de la Ola 227.
 */
export function claveLatido(cola: string, tarea: string): string {
    return `${normalizarCola(cola)}|${tarea}`;
}

/**
 * Alcance de una tarea desde sus pasos (2026-09-07, Ola 269): el último paso `alcance`
 * manda. El orquestador publica `faltan` como CADENA separada por comas (vacía si no
 * falta nada); aquí se normaliza a array limpio para que la UI no reparsee.
 */
export function leerAlcance(pasos: PasoRama[]): AlcanceRama | null {
    for (let i = pasos.length - 1; i >= 0; i--) {
        const p = pasos[i];
        if (p.paso !== "alcance") continue;
        const d = p.datos;
        return {
            pedidos: typeof d.pedidos === "number" && Number.isFinite(d.pedidos) ? d.pedidos : 0,
            tocados: typeof d.tocados === "number" && Number.isFinite(d.tocados) ? d.tocados : 0,
            faltan: typeof d.faltan === "string" ? d.faltan.split(",").map((s) => s.trim()).filter(Boolean) : [],
            completado: d.completado === true,
        };
    }
    return null;
}

/**
 * Resumen de la revisión desde sus pasos: el último paso `revision` con revisor manda.
 * `segundos` e `intentos` son campos NUEVOS del orquestador: si no vienen, null (la UI
 * entonces no dibuja ese dato, no un «0» que mentiría).
 */
export function leerRevision(pasos: PasoRama[]): RevisionRama | null {
    for (let i = pasos.length - 1; i >= 0; i--) {
        const p = pasos[i];
        if (p.paso !== "revision" || typeof p.datos.revisor !== "string" || !p.datos.revisor) continue;
        const d = p.datos;
        return {
            revisor: typeof d.revisor === "string" ? d.revisor : "",
            segundos: typeof d.segundos === "number" && Number.isFinite(d.segundos) ? d.segundos : null,
            intentos: typeof d.intentos === "number" && Number.isFinite(d.intentos) ? d.intentos : null,
            bloqueante: d.bloqueante === true,
        };
    }
    return null;
}

/**
 * Motivo del visto bueno pendiente: `datos.motivo` del evento `esperando_aprobacion`
 * («revisión bloqueante…» · «alcance incompleto…» · «pedido por la cola…»), null si no viene.
 */
export function motivoDe(datos: unknown): string | null {
    const m = objeto(datos).motivo;
    return typeof m === "string" && m.trim() ? m.trim() : null;
}

/** Pasos locales: `olas/pasos/<id>.jsonl` (una línea JSON por paso). */
/**
 * `olas/revisiones.md`: donde los revisores dejan escrito por qué rechazaron algo.
 *
 * Vale "" si no está: el veredicto se degrada a «sin razón escrita», que es lo honesto
 * cuando de verdad no hay revisión — y ya no lo que se decía de TODAS.
 */
async function leerRevisionesMd(): Promise<string> {
    for (const rel of [path.join("starseed_memory_root", "olas", "revisiones.md"),
                       path.join("olas", "revisiones.md")]) {
        const md = await leerTextoRecordado(path.join(RAÍZ, rel));
        if (md !== null) return md;
    }
    return "";
}

/** Los estados en los que un veredicto significa algo: el resto no hay nada que decidir. */
const ESTADOS_CON_VEREDICTO = new Set([
    "bloqueada", "rechazada", "bloqueante", "fallo_tests", "sin_cambios", "interrumpida",
]);

export function necesitaVeredicto(estado: string, bloqueadaPor: string | null): boolean {
    const e = String(estado || "");
    return ESTADOS_CON_VEREDICTO.has(e) || e.startsWith("fallo") || Boolean(bloqueadaPor);
}

const leerPasosDeArchivo = crearCacheArchivos(async (ruta): Promise<PasoRama[]> => {
    const pasos: PasoRama[] = [];
    for (const linea of (await readFile(ruta, "utf-8")).split("\n")) {
        if (!linea.trim()) continue;
        try {
            const d = objeto(JSON.parse(linea));
            const { t, tarea: _tarea, paso, ...resto } = d;
            void _tarea;
            pasos.push({ t: texto(t), paso: texto(paso), donde: "mac", datos: plano(resto) });
        } catch {
            // línea corrupta: se salta
        }
    }
    return pasos;
}, 3_000);

/**
 * (2026-12-22, medido) Solo los pasos de las tareas que se van a enseñar: antes se leían los 5.632
 * archivos de la carpeta (23 MB) cada 10 s para usar unas decenas. Se recuerdan mientras no cambien.
 */
async function leerPasosLocales(ids: readonly string[]): Promise<Map<string, PasoRama[]>> {
    const salida = new Map<string, PasoRama[]>();
    for (const dir of ["starseed_memory_root/olas/pasos", "olas/pasos"]) {
        const abs = path.join(RAÍZ, dir);
        if (!(await stat(abs).catch(() => null))?.isDirectory()) continue;
        // Un id con «/» no es un archivo de esta carpeta (llega también del bus).
        const seguros = [...new Set(ids)].filter((id) => id && !/[/\\]/.test(id));
        await porTandas(seguros, 16, async (id) => {
            const pasos = await leerPasosDeArchivo(path.join(abs, `${id}.jsonl`));
            if (pasos?.length) salida.set(id, pasos);
        });
        break;
    }
    return salida;
}

interface FilaBus {
    id: number;
    t: string;
    quien: string;
    tipo: string;
    tarea: string;
    texto: string;
    datos: unknown;
}

/**
 * Eventos del bus de las últimas `horas` horas, más antiguos primero.
 * (2026-09-25) Sale de la memoria compartida del bus (`bus-remoto.ts`): antes cada llamada
 * pedía 30 días y 2000 filas a Supabase (~10 MB) y agotó la cuota de tráfico del proyecto.
 */
async function leerBus(horas: number): Promise<FilaBus[]> {
    const filas = await filasRecientes(TIPOS_BUS, horas * 3600 * 1000);
    return filas.slice(0, 2000).reverse();
}

/** Nivel de cada tarea por dependencias (0 = raíz); los ciclos se cortan en 0. */
function niveles(tareas: TareaOla[]): Map<string, number> {
    const porId = new Map(tareas.map((t) => [t.id, t]));
    const memo = new Map<string, number>();
    const visitando = new Set<string>();
    const nivel = (id: string): number => {
        const previo = memo.get(id);
        if (previo !== undefined) return previo;
        if (visitando.has(id)) return 0;
        visitando.add(id);
        const t = porId.get(id);
        let n = 0;
        for (const dep of t?.dependencias ?? []) {
            if (porId.has(dep)) n = Math.max(n, nivel(dep) + 1);
        }
        visitando.delete(id);
        memo.set(id, n);
        return n;
    };
    for (const t of tareas) nivel(t.id);
    return memo;
}

/**
 * Construye la ramificación de las `cuantas` olas más recientes (por número), leyendo disco,
 * bus y latidos. `horasBus` acota cuánto historial del bus se cruza (por defecto 72 h).
 */
export async function construirRamificacion(cuantas = 4, horasBus = 24 * 30): Promise<Ramificacion> {
    const [tareas, progreso, bus, latidosMac, delBus, commitsGit, asuntosDeMain, revisionesMd] = await Promise.all([
        leerColas(),
        leerProgreso(),
        leerBus(horasBus),
        leerLatidos(),
        leerLatidosDelBus(),
        leerCommitsDeOlas(),
        leerAsuntosDeMain(),
        leerRevisionesMd(),
    ]);

    // Latidos: lo local manda sobre el bus para la misma tarea; la nube se añade.
    const idsMac = new Set(latidosMac.map((l) => claveLatido(l.cola, l.tarea)));
    const todosLosLatidos = [
        ...latidosMac,
        ...delBus.latidos.filter((l) => l.donde !== "mac" || !idsMac.has(claveLatido(l.cola, l.tarea))),
    ];
    // FRESCURA (2026-09-09). Un latido lo escribe el orquestador mientras vive; cuando el
    // contenedor de la nube se recicla —cada ~35 minutos— el archivo se queda ahí, congelado,
    // y Genesis seguía contando esos agentes muertos como «en curso». Medido hoy: 12 latidos
    // en pantalla con 6 agentes reales, la mitad de una corrida que había muerto media hora
    // antes. `quietoSegundos` es lo que el propio orquestador anota como tiempo sin avance:
    // por encima del umbral, ese agente ya no está trabajando y no se cuenta.
    // Es la misma honestidad que el resto de Genesis: mejor decir 6 que inflar a 12.
    const latidos = latidosFrescos(todosLosLatidos, idsMac);
    // Indexado por `cola|tarea`: un id solo no basta, porque se repite entre olas.
    const vivoPor = new Map<string, LatidoTarea>();
    for (const l of latidos) vivoPor.set(claveLatido(l.cola, l.tarea), l);
    /**
     * Latido de una tarea: primero por su cola conocida; si esa clave no casa —o la tarea no
     * tiene cola— se busca por id a secas, aceptando la ambigüedad.
     *
     * EL RESPALDO POR ID NO ES UN LUJO (2026-09-09). Una cola relanzada copia tareas de colas
     * anteriores, así que el MISMO id vive en dos archivos `cola-*.json`. El árbol se queda con
     * una de las dos colas y, si elige la que no está corriendo, la clave `cola|id` no casa: la
     * tarea se pinta pendiente y la cabecera enseña «0 en curso» con los agentes escribiendo.
     * Es la queja que Alex ha repetido seis veces. Un latido fresco de la tarea X significa que
     * X está viva, esté en el archivo de cola que esté.
     */
    const latidoDe = (t: { id: string; cola?: string }): LatidoTarea | null => {
        if (t.cola) {
            const exacto = vivoPor.get(claveLatido(t.cola, t.id));
            if (exacto) return exacto;
        }
        return latidos.find((l) => l.tarea === t.id) ?? null;
    };

    // Bus por tarea, en orden cronológico. Los «arranque» traen la cola entera: si esta
    // máquina no tiene ese archivo (la ola corre en la otra), las tareas se toman de ahí.
    const busPor = new Map<string, FilaBus[]>();
    // Una tarea del bus solo se descarta si YA existe esa misma ola|id (no basta el id:
    // la Ola 227 local no puede ocultar las R1-R4 de la Ola 247 que llegan por el bus).
    const conocidas = new Set(tareas.map((t) => claveTarea(t.ola || t.id, t.id)));
    for (const f of bus) {
        if (f.tipo === "arranque") {
            const d = objeto(f.datos);
            const lista = Array.isArray(d.tareas) ? (d.tareas as unknown[]) : [];
            for (const bruto of lista) {
                const t = objeto(bruto);
                const id = texto(t.id);
                const cola = normalizarCola(texto(d.cola));
                const ola = texto(t.ola) || cola;
                if (!id || conocidas.has(claveTarea(ola, id))) continue;
                conocidas.add(claveTarea(ola, id));
                const deps = Array.isArray(t.depende) ? (t.depende as unknown[]) : [];
                tareas.push({
                    id,
                    ola,
                    titulo: texto(t.titulo),
                    dependencias: deps.map((x) => texto(x)).filter(Boolean),
                    cola,
                });
            }
            continue;
        }
        if (!f.tarea) continue;
        const lista = busPor.get(f.tarea) ?? [];
        lista.push(f);
        busPor.set(f.tarea, lista);
    }

    // Agrupar por ola y quedarse con las más recientes.
    // Una tarea movida de servidor existe en dos colas (la original y `cola-<n>-<id>`): en el
    // árbol es UNA sola; su cola es la que tenga un latido vivo o, si no, la derivada (más larga).
    const porOla = new Map<string, TareaOla[]>();
    for (const t of tareas) {
        const clave = t.ola || t.id;
        const lista = porOla.get(clave) ?? [];
        const previa = lista.find((x) => x.id === t.id);
        if (previa) {
            const viva = latidoDe(t)?.cola;
            const prefiereNueva = viva ? t.cola === viva : (t.cola ?? "").length > (previa.cola ?? "").length;
            if (prefiereNueva) previa.cola = t.cola;
            for (const d of t.dependencias) if (!previa.dependencias.includes(d)) previa.dependencias.push(d);
            continue;
        }
        lista.push({ ...t, dependencias: [...t.dependencias] });
        porOla.set(clave, lista);
    }
    // Dónde corre cada cola ahora mismo (para tareas pendientes, que aún no tienen historia).
    const dondeCola = new Map<string, string>();
    for (const e of delBus.enjambres) dondeCola.set(e.cola.replace(/^cola-/, ""), e.donde);
    for (const l of latidosMac) dondeCola.set(l.cola.replace(/^cola-/, ""), "mac");
    const etiquetas = [...porOla.keys()].sort((a, b) => numeroOla(a) - numeroOla(b) || a.localeCompare(b));
    // UNA OLA VIVA NUNCA SE QUEDA FUERA (2026-09-09). `cuantas` recorta a las últimas olas por
    // número, y eso escondía agentes que estaban escribiendo ahora mismo: una cola relanzada
    // mezcla tareas de olas antiguas, así que el recorte por número dejaba fuera justo a los que
    // había que ver. Medido hoy: 5 agentes vivos, la cabecera enseñaba 3. Primero se eligen las
    // últimas por número; después se añade, sin excepción, toda ola con al menos un latido fresco.
    const conLatido = new Set<string>();
    for (const [etiqueta, lista] of porOla) {
        if (lista.some((t) => latidoDe(t) !== null)) conLatido.add(etiqueta);
    }
    const recientes = etiquetas.slice(-Math.max(1, cuantas));
    const elegidas = [...new Set([...recientes, ...conLatido])]
        .sort((a, b) => numeroOla(a) - numeroOla(b) || a.localeCompare(b));

    const pasosLocales = await leerPasosLocales(elegidas.flatMap((e) => (porOla.get(e) ?? []).map((t) => t.id)));

    const olas: RamaOla[] = [];
    for (const etiqueta of elegidas) {
        const lista = porOla.get(etiqueta) ?? [];
        const nivelDe = niveles(lista);
        const ramas: RamaTarea[] = [];
        for (const t of lista) {
            const prog = objeto(progreso[t.id]);
            const eventos = busPor.get(t.id) ?? [];
            const vivo = latidoDe(t);

            // Estado: local si es terminal; si no, el último evento terminal del bus; si no,
            // en_curso si hay latido o un «inicio» reciente sin cierre; si no, pendiente.
            let estado = texto(prog.estado);
            let donde: string | null = Object.keys(prog).length ? "mac" : (t.cola && dondeCola.get(t.cola)) || null;
            let modelo = texto(prog.modelo);
            let nota = texto(prog.nota);
            let segundos = número(prog.segundos, 0);
            let sha = "";
            let revisor = "";
            const pasos: PasoRama[] = [...(pasosLocales.get(t.id) ?? [])];
            const eventosRama: EventoRama[] = [];

            let ultimoTerminal: FilaBus | null = null;
            let ultimoInicio: FilaBus | null = null;
            let medio: string | null = null;
            let aprobacion: RamaTarea["aprobacion"] = null;
            let motivoAprobacion: string | null = null;
            let bloqueadaPor: string | null = null;
            for (const e of eventos) {
                const d = objeto(e.datos);
                const dondeEv = texto(d.donde) || "mac";
                if (texto(d.medio)) medio = texto(d.medio);
                if (e.tipo === "esperando_aprobacion") {
                    aprobacion = { rama: texto(d.rama), sha: texto(d.sha), diffstat: texto(d.diffstat), revision: texto(d.revision), bloqueante: d.bloqueante === true, modelo: texto(d.modelo), desde: e.t, impacto: leerImpacto(d.impacto) };
                    motivoAprobacion = motivoDe(d);
                }
                // Cualquier cierre posterior (commit, rechazo, caducidad, bloqueo) apaga la espera.
                if (e.tipo === "commit" || e.tipo === "bloqueante" || e.tipo === "rechazada" || e.tipo === "pendiente_aprobacion" || e.tipo === "conflicto" || e.tipo === "bloqueada") {
                    aprobacion = null;
                    motivoAprobacion = null;
                }
                // Bloqueo por dependencia no integrada: la nota dice cuál y con qué estado cerró.
                if (e.tipo === "bloqueada") bloqueadaPor = texto(d.nota) || e.texto.trim() || bloqueadaPor;
                if (e.tipo === "paso") {
                    const nombre = e.texto.split(" · ")[0]?.trim() ?? "paso";
                    const { donde: _d, categoria: _c, ...resto } = d;
                    void _d; void _c;
                    const datos = plano(resto);
                    // Un paso local ya registrado no se duplica desde el bus.
                    const yaLocal = pasos.some((p) => p.paso === nombre && p.t.slice(0, 16) === e.t.slice(0, 16));
                    if (!yaLocal) pasos.push({ t: e.t, paso: nombre, donde: dondeEv, datos });
                    if (nombre === "escritura" && typeof datos.modelo === "string") modelo = datos.modelo;
                    if (nombre === "revision" && typeof datos.revisor === "string") revisor = datos.revisor;
                    if (nombre === "integracion" && typeof datos.sha === "string") sha = datos.sha;
                    if (typeof datos.segundos_total === "number") segundos = datos.segundos_total;
                    continue;
                }
                eventosRama.push({ t: e.t, tipo: e.tipo, texto: e.texto, donde: dondeEv });
                if (e.tipo === "inicio") ultimoInicio = e;
                if (TERMINALES.has(e.tipo)) ultimoTerminal = e;
            }
            // Pasos locales también aportan modelo/revisor/sha.
            for (const p of pasos) {
                if (p.paso === "escritura" && typeof p.datos.modelo === "string" && !modelo) modelo = p.datos.modelo;
                if (p.paso === "revision" && typeof p.datos.revisor === "string" && !revisor) revisor = p.datos.revisor;
                if (p.paso === "integracion" && typeof p.datos.sha === "string" && !sha) sha = p.datos.sha;
            }

            const localTerminal = TERMINALES.has(estado) || estado.startsWith("fallo");
            if (vivo) {
                // Un latido manda sobre cualquier cierre anterior: la tarea se está REHACIENDO ahora.
                estado = /aprobaci/.test(vivo.fase) ? "esperando_aprobacion" : "en_curso";
                donde = vivo.donde;
            } else if (ultimoTerminal && (!localTerminal || (ultimoTerminal.tipo === "commit" && estado !== "commit"))) {
                // El bus tiene un cierre y lo local no (o el bus dice «commit» y lo local no): el
                // cierre del bus manda, porque esa tarea la hizo un orquestador de otra máquina.
                estado = ultimoTerminal.tipo === "commit" ? "commit" : ultimoTerminal.tipo;
                donde = texto(objeto(ultimoTerminal.datos).donde) || donde || "mac";
                if (!nota) nota = ultimoTerminal.texto.slice(0, 160);
            } else if (localTerminal) {
                // lo local ya lo dice
            } else if (ultimoInicio && (!ultimoTerminal || ultimoInicio.id > ultimoTerminal.id)) {
                // Empezó y no hay cierre: solo cuenta como en curso si el inicio es reciente (<3 h);
                // si no, el orquestador murió y la tarea vuelve a estar pendiente.
                const hace = Date.now() - new Date(ultimoInicio.t).getTime();
                estado = hace < 3 * 3600 * 1000 ? "en_curso" : "pendiente";
                donde = texto(objeto(ultimoInicio.datos).donde) || donde;
            } else if (!estado) {
                estado = "pendiente";
            }
            // Git manda sobre lo que no sea un cierre: sin rastro, «en_curso» de un orquestador
            // muerto o un «fallo» viejo no valen si el commit de la tarea ya está en main (también
            // si se rehízo en una ola de recuperación con el mismo id y título).
            if (!vivo && !TERMINALES.has(estado) && estado !== "sustituida") {
                const enGit = commitsGit.get(`${numeroOla(etiqueta)}|${t.id}`) ?? commitsGit.get(`${t.id}|${t.titulo.trim()}`);
                if (enGit) {
                    estado = "commit";
                    sha = sha || enGit.sha;
                    donde = donde ?? "mac";
                    if (!nota) nota = `${enGit.sha} · integrada (según git)`;
                } else if (idEnAsuntos(t.id, asuntosDeMain)) {
                    // Los asuntos modernos («Ola · p323E: …») no caben en el índice de arriba,
                    // que exige número de ola e id en mayúsculas. Sin esto, todo lo integrado
                    // desde la ola 320 seguía figurando como pendiente.
                    estado = "commit";
                    donde = donde ?? "mac";
                    if (!nota) nota = "integrada (según git)";
                }
            }
            // Un commit cuya revisión fue bloqueante se marca así (lo dice la nota o el evento).
            if (estado === "commit" && /bloqueante/.test(nota) && !/no bloqueante|revisión ok/.test(nota)) estado = "bloqueante";
            // «en_curso» sin latido: el orquestador murió a medias; hay que rehacerla.
            if (estado === "en_curso" && !vivo) estado = "interrumpida";
            if (estado === "esperando_aprobacion" && !vivo) estado = "pendiente_aprobacion";
            if (estado !== "esperando_aprobacion") aprobacion = aprobacion && estado === "pendiente_aprobacion" ? aprobacion : null;
            if (!aprobacion) motivoAprobacion = null;
            // Si la tarea rehízo y cerró con éxito, el bloqueo viejo ya no vale.
            if (estado !== "bloqueada") bloqueadaPor = null;
            if (vivo && !modelo) modelo = vivo.modelo;
            if (vivo?.medio) medio = vivo.medio;
            if (!sha && estado === "commit") {
                const m = /^([0-9a-f]{7,10})\b/.exec(nota);
                if (m) sha = m[1];
            }

            const fallidosBruto = Array.isArray(prog.modelos_fallidos) ? (prog.modelos_fallidos as unknown[]) : [];
            // Radio de impacto: el de la espera de aprobación o el último paso «impacto» del orquestador.
            const pasoImpacto = [...pasos].reverse().find((p) => p.paso === "impacto");
            const impacto = aprobacion?.impacto ?? (pasoImpacto
                ? leerImpacto({ ...pasoImpacto.datos, detalle: typeof pasoImpacto.datos.detalle === "string" && pasoImpacto.datos.detalle ? pasoImpacto.datos.detalle.split(" | ") : [] })
                : null);
            // Alcance y revisión: el último paso de cada tipo manda (los pasos ya mezclan local + bus).
            const alcance = leerAlcance(pasos);
            const revisionResumen = leerRevision(pasos);
            ramas.push({
                id: t.id,
                ola: etiqueta,
                cola: t.cola ?? "",
                titulo: t.titulo,
                ...(t.tipo === "analisis" ? { tipo: "analisis" as const } : {}),
                dependencias: t.dependencias,
                estado,
                nivel: nivelDe.get(t.id) ?? 0,
                donde,
                medio,
                modelo,
                proveedor: modelo ? proveedorDe(modelo) : "",
                revisor,
                sha,
                nota,
                segundos,
                modelosFallidos: fallidosBruto.map((m) => texto(m)).filter(Boolean),
                pasos: pasos.sort((a, b) => a.t.localeCompare(b.t)),
                eventos: eventosRama.slice(-12),
                vivo,
                aprobacion,
                alcance,
                revision: revisionResumen,
                motivoAprobacion,
                bloqueadaPor,
                veredicto: necesitaVeredicto(estado, bloqueadaPor)
                    ? clasificar(
                          {
                              id: t.id,
                              ola: etiqueta,
                              titulo: t.titulo,
                              estado,
                              nota,
                              motivo: motivoAprobacion ?? nota ?? "",
                              depende: t.dependencias,
                              archivos: [],
                              modelo,
                          },
                          progreso,
                          revisionesMd,
                      )
                    : null,
                impacto,
            });
        }
        ramas.sort((a, b) => a.nivel - b.nivel || a.id.localeCompare(b.id, undefined, { numeric: true }));
        const cuenta = (pred: (r: RamaTarea) => boolean): number => ramas.filter(pred).length;
        olas.push({
            id: etiqueta,
            numero: numeroOla(etiqueta),
            tareas: ramas,
            total: ramas.length,
            hechas: cuenta((r) => r.estado === "commit" || r.estado === "bloqueante"),
            enCurso: cuenta((r) => r.estado === "en_curso"),
            fallidas: cuenta((r) => r.estado.startsWith("fallo") || r.estado === "conflicto"),
            sinCambios: cuenta((r) => r.estado === "sin_cambios" || r.estado === "sustituida"),
            pendientes: cuenta((r) => r.estado === "pendiente" || r.estado === "interrumpida"),
            esperandoAprobacion: cuenta((r) => r.estado === "esperando_aprobacion" || r.estado === "pendiente_aprobacion"),
            bloqueadas: cuenta((r) => r.estado === "bloqueada"),
            informes: cuenta((r) => r.estado === "informe"),
            viva: ramas.some((r) => r.vivo !== null),
        });
    }
    // Las olas vivas primero; después, las más recientes.
    olas.sort((a, b) => Number(b.viva) - Number(a.viva) || b.numero - a.numero);

    return {
        generadoEn: new Date().toISOString(),
        olas,
        latidos,
        enjambres: delBus.enjambres,
        olasEnDisco: etiquetas.length,
    };
}
