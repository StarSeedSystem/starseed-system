/**
 * Lectura del estado real del desarrollo (Ola 231 · solo servidor)
 * ─────────────────────────────────────────────────────────────────────────────
 * Lee y normaliza los archivos donde vive el estado del desarrollo y la
 * orquestación multiagéntica. Cada función es TOLERANTE: si el archivo o el
 * directorio no existen, o el JSON está mal formado, devuelve un valor neutral
 * (nunca lanza) para que la consola de mando siga funcionando.
 *
 * ⚠️ Seguridad: este módulo solo debe importarse desde rutas de servidor. Las
 * salidas que llegan al cliente se recortan a rutas RELATIVAS al repositorio y
 * jamás incluyen claves, tokens ni rutas absolutas del disco del usuario.
 */

import { execFile } from "node:child_process";
import { readFile, readdir, stat } from "node:fs/promises";
import { promisify } from "node:util";
import path from "node:path";

import type {
    FotoEnjambre,
    LatidoTarea,
    MedidorAgentes,
    TareaEnFila,
    EventoRelevo,
    InformeOla,
    OlaResumen,
    ProveedorUso,
    RelevoEvento,
    RelevoInfo,
    RevisionRef,
    TareaOla,
} from "@/lib/mando/tipos";
import { idEnAsuntos } from "@/lib/mando/medidores";
import { estadoDeDependencia, indexarCadenas } from "@/lib/mando/cadenas";
import { raizDelProyecto } from "@/lib/mando/raiz";
import { crearCacheArchivos, leerTextoRecordado, porTandas, suelto } from "@/lib/mando/cache-archivos";
import { filasRecientes } from "@/lib/mando/bus-remoto";
import { parsearVeredictos, type ListaVeredictos } from "@/lib/mando/veredictos";

/** Raíz del repositorio (en Next.js `process.cwd()` apunta al proyecto). */
const RAÍZ = raizDelProyecto();

/**
 * Veredictos de las tareas atascadas (Ola 343 · JV3). Lee
 * `starseed_memory_root/olas/veredictos.json` con el módulo puro: sin archivo o JSON
 * corrupto → lista vacía, nunca lanza. Es solo lectura de disco local: no llama a Jev
 * ni a ninguna red, y jamás devuelve claves ni rutas absolutas.
 */
export async function leerVeredictos(): Promise<ListaVeredictos> {
    return parsearVeredictos(await leerJson("starseed_memory_root/olas/veredictos.json"));
}

/** Texto vacío por defecto cuando falta el archivo. */
const VACÍO = "";

/** Lee un JSON tolerante a que el archivo no exista o esté corrupto. */
async function leerJson(rutaRelativa: string): Promise<unknown | null> {
    try {
        const contenido = await readFile(path.join(RAÍZ, rutaRelativa), "utf-8");
        return JSON.parse(contenido) as unknown;
    } catch {
        return null;
    }
}

/** Lista los archivos que empiezan por un prefijo en un directorio (si existe). */
async function listarArchivos(dirRelativa: string, prefijo: string): Promise<string[]> {
    try {
        const entradas = await readdir(path.join(RAÍZ, dirRelativa), { withFileTypes: true });
        return entradas
            .filter((e) => e.isFile() && e.name.startsWith(prefijo))
            .map((e) => e.name);
    } catch {
        return [];
    }
}

/**
 * Dónde vive la carpeta de olas. En este repositorio es `starseed_memory_root/olas`, pero el
 * lector buscaba en `olas/` a secas y por eso las colas, el progreso y los latidos llegaban
 * vacíos a Genesis mientras los informes —que sí probaban las dos rutas— sí aparecían.
 */
let olasResuelta: string | null = null;
async function directorioOlas(): Promise<string> {
    if (olasResuelta) return olasResuelta;
    for (const candidata of ["starseed_memory_root/olas", "olas"]) {
        try {
            await readdir(path.join(RAÍZ, candidata));
            olasResuelta = candidata;
            return candidata;
        } catch {
            // se prueba la siguiente
        }
    }
    olasResuelta = "starseed_memory_root/olas";
    return olasResuelta;
}

/** Valor numérico seguro: devuelve `alternativo` si `v` no es finito. */
function número(v: unknown, alternativo: number): number {
    return typeof v === "number" && Number.isFinite(v) ? v : alternativo;
}

/** Convierte un valor en texto seguro (nunca `any`). */
function texto(v: unknown): string {
    return typeof v === "string" ? v : "";
}

/** Lee un objeto plano de forma tolerante. */
function objeto(v: unknown): Record<string, unknown> {
    return typeof v === "object" && v !== null && !Array.isArray(v)
        ? (v as Record<string, unknown>)
        : {};
}

/**
 * Estado de relevo: `starseed_memory_root/relevo/estado.json` más la bitácora
 * `bitacora.jsonl` del mismo directorio (si existe).
 */
export async function leerEstadoRelevo(): Promise<RelevoInfo> {
    const datos = objeto(await leerJson("starseed_memory_root/relevo/estado.json"));

    const git = objeto(datos.git);
    const ultimo = objeto(datos.ultimoRelevo ?? objeto(datos.handoff ?? null));

    const evento: RelevoEvento = {
        de: texto(ultimo.de),
        a: texto(ultimo.a),
        fecha: texto(ultimo.fecha),
        resumen: texto(ultimo.resumen),
    };

    return {
        ultimoRelevo: tieneTexto(evento.de) || tieneTexto(evento.a) ? evento : null,
        actualizado: texto(datos.actualizado),
        adenda: texto(datos.adenda),
        descripcion: texto(datos.descripcion),
        git: {
            head: texto(git.head),
            sinPush: "sinPush" in git ? número(git.sinPush, null as never) : null,
        },
        enjambreActivo: Boolean(datos.enjambreActivo),
        eventos: await leerBitacora(),
    };
}

/** True si un texto tiene contenido más allá de espacios. */
function tieneTexto(s: string): boolean {
    return s.trim().length > 0;
}

/** Lee la bitácora de relevo (`bitacora.jsonl`), una línea JSON por evento. */
async function leerBitacora(): Promise<EventoRelevo[]> {
    let contenido: string;
    try {
        contenido = await readFile(path.join(RAÍZ, "starseed_memory_root/relevo/bitacora.jsonl"), "utf-8");
    } catch {
        return [];
    }

    const eventos: EventoRelevo[] = [];
    // `bitacora.jsonl` no trae `id` en sus líneas: sin esto todos los eventos salían con
    // id "" y React recibía doce hijos con la misma clave. El número de línea es estable
    // (la bitácora solo crece por el final) y único.
    let numeroDeLinea = 0;
    for (const linea of contenido.split("\n")) {
        if (!linea.trim()) continue;
        numeroDeLinea += 1;
        try {
            const bruto = JSON.parse(linea) as unknown;
            const e = objeto(bruto);
            const evento: EventoRelevo = {
                id: texto(e.id ?? e.nodo ?? e.linea) || `bit-${numeroDeLinea}`,
                t: texto(e.t ?? e.fecha ?? e.timestamp),
                quien: texto(e.quien ?? e.de ?? e.agente),
                tipo: texto(e.tipo),
                tarea: texto(e.tarea),
                texto: texto(e.texto ?? e.resumen ?? e.nota),
            };
            if (tieneTexto(evento.tipo) || tieneTexto(evento.texto)) eventos.push(evento);
        } catch {
            // Línea corrupta: se ignora para no romper el mando.
        }
    }
    return eventos;
}

/**
 * Progreso de olas: `olas/progreso.json`. (2026-12-12) Pesa ~3 MB y lo piden a la vez estado,
 * medidores, latido, grafo, oficina…: cada una lo leía y parseaba entero. Ahora se recuerda por
 * mtime + tamaño (como las colas) y se devuelve una copia superficial.
 */
let CACHE_PROGRESO: { ruta: string; mtimeMs: number; size: number; datos: Record<string, unknown> } | null = null;

export async function leerProgreso(): Promise<Record<string, unknown>> {
    const ruta = `${await directorioOlas()}/progreso.json`;
    try {
        const s = await stat(path.join(RAÍZ, ruta));
        const c = CACHE_PROGRESO;
        if (c && c.ruta === ruta && c.mtimeMs === s.mtimeMs && c.size === s.size) return { ...c.datos };
        const datos = await leerJson(ruta);
        if (typeof datos === "object" && datos !== null) {
            CACHE_PROGRESO = { ruta, mtimeMs: s.mtimeMs, size: s.size, datos: datos as Record<string, unknown> };
            return { ...(datos as Record<string, unknown>) };
        }
        return {};
    } catch {
        CACHE_PROGRESO = null;
        return {};
    }
}

/** Colas de olas: todos los `olas/cola-*.json` → `TareaOla[]`. */
/**
 * (1103 · R) Tareas de cada cola, recordadas por su mtime y su tamaño: los medidores refrescan cada pocos segundos y
 * antes parseaban TODAS las colas (28, una de 7 MB) en cada refresco. Se devuelven copias: nadie toca la caché.
 */
const CACHE_COLAS = new Map<string, { mtimeMs: number; size: number; tareas: TareaOla[] }>();

export async function leerColas(): Promise<TareaOla[]> {
    const dirOlas = await directorioOlas();
    const nombres = await listarArchivos(dirOlas, "cola-");
    const tareas: TareaOla[] = [];
    const vistas = new Set<string>();

    for (const nombre of nombres) {
        const relativa = `${dirOlas}/${nombre}`;
        vistas.add(relativa);
        let marca: { mtimeMs: number; size: number } | null = null;
        try {
            const s = await stat(path.join(RAÍZ, relativa));
            marca = { mtimeMs: s.mtimeMs, size: s.size };
        } catch {
            marca = null;
        }
        const previa = CACHE_COLAS.get(relativa);
        if (marca && previa && previa.mtimeMs === marca.mtimeMs && previa.size === marca.size) {
            tareas.push(...previa.tareas.map((t) => ({ ...t })));
            continue;
        }
        const crudo = await leerJson(relativa);
        const deCola = tareasDeCola(crudo, nombre);
        if (marca && crudo !== null) CACHE_COLAS.set(relativa, { ...marca, tareas: deCola.map((t) => ({ ...t })) });
        else CACHE_COLAS.delete(relativa);
        tareas.push(...deCola);
    }
    for (const r of [...CACHE_COLAS.keys()]) if (!vistas.has(r)) CACHE_COLAS.delete(r);

    return tareas;
}

/**
 * El encargo de una tarea en una o dos frases: el primer párrafo del prompt que dice QUÉ
 * hacer. Se saltan los preámbulos que cuentan de dónde viene el encargo («ORIGEN: esto lo
 * escribió el Dream…») o avisos de método («ANTES DE ESCRIBIR NADA…»): son útiles para el
 * agente, pero como descripción en Genesis no dicen qué se está haciendo. PURA.
 */
export function descripcionDePrompt(prompt: unknown, tope = 280): string {
    const bruto = typeof prompt === "string" ? prompt : "";
    const parrafos = bruto
        .split(/\n\s*\n/)
        .map((p) => p.replace(/\s+/g, " ").trim())
        .filter(Boolean);
    // (2026-09-23) Visto en Genesis: la descripción de DEDUPE salía «NO explores el
    // repositorio entero: abre SOLO…», que es una regla de método para el agente, no el
    // encargo. Los párrafos de método empiezan por una palabra en MAYÚSCULAS («ORIGEN:»,
    // «NO explores», «ANTES DE…», «POR QUÉ VUELVE:»); el encargo, no.
    const esDeMetodo = (p: string) =>
        /^(?:[A-ZÁÉÍÓÚÑ]{2,}(?:\s+[A-ZÁÉÍÓÚÑ]{2,})*\s*:|[A-ZÁÉÍÓÚÑ]{2,}\s+[A-ZÁÉÍÓÚÑ]{2,}|NO\s)/.test(p);
    const util = parrafos.find((p) => !esDeMetodo(p)) ?? parrafos[0] ?? "";
    return util.length > tope ? `${util.slice(0, tope - 1).trimEnd()}…` : util;
}

/**
 * Las tareas de UNA cola ya leída. Las colas del enjambre son ARRAYS de tareas
 * ([{id, ola, titulo, archivos, prompt, depende}]) o un objeto `{ola, tareas}`; leerlas como
 * un objeto suelto es lo que dejaba Genesis en «0 tareas» con 11 colas en disco. Se exporta
 * porque las colas de la NUBE viven en otro directorio y el medidor de olas las lee sueltas,
 * con esta misma función: dos lectores de colas acabarían contando distinto. PURA.
 */
export function tareasDeCola(crudo: unknown, nombreArchivo: string): TareaOla[] {
    const lista: unknown[] = Array.isArray(crudo)
        ? crudo
        : Array.isArray((objeto(crudo) as { tareas?: unknown }).tareas)
          ? ((objeto(crudo) as { tareas: unknown[] }).tareas)
          : [crudo];
    const nombreCola = nombreArchivo.replace(/^.*\//, "").replace(/^cola-/, "").replace(/\.json$/, "");
    const olaDeCola = texto((objeto(crudo) as { ola?: unknown }).ola);
    const fuera: TareaOla[] = [];
    for (const bruto of lista) {
        const datos = objeto(bruto);
        const id = texto(datos.id);
        if (!tieneTexto(id)) continue;
        const deps = Array.isArray(datos.depende)
            ? (datos.depende as unknown[])
            : Array.isArray(datos.dependencias)
              ? (datos.dependencias as unknown[])
              : [];
        const archivos = Array.isArray(datos.archivos)
            ? (datos.archivos as unknown[]).map((a) => texto(a)).filter((a) => tieneTexto(a))
            : [];
        fuera.push({
            id,
            ola: texto(datos.ola) || olaDeCola || nombreCola,
            titulo: texto(datos.titulo ?? datos.título ?? datos.nombre ?? datos.descripcion),
            dependencias: deps.map((d) => texto(d)).filter((d) => tieneTexto(d)),
            cola: nombreCola,
            archivos,
            descripcion: descripcionDePrompt(datos.prompt ?? datos.descripcion),
            ...(datos.tipo === "analisis" ? { tipo: "analisis" as const } : {}),
        });
    }
    return fuera;
}

/**
 * ¿Hay alguna ola en marcha AHORA? No se pregunta a un archivo de estado que alguien tiene que
 * acordarse de actualizar, sino a la máquina: si no hay proceso, no hay ola.
 */
export async function enjambreEnMarcha(): Promise<boolean> {
    try {
        const { stdout } = await promisify(execFile)("ps", ["ax", "-o", "command="], {
            timeout: 5000,
            maxBuffer: 4 * 1024 * 1024,
        });
        return stdout.split("\n").some((l) => l.includes("starseed-enjambre.py"));
    } catch {
        return false;
    }
}

/**
 * Medidor de agentes: cuántos están escribiendo AHORA, cuántos caben y cuánta memoria queda.
 * El techo real de este enjambre no son las APIs, es la RAM: cada `opencode run` pesa, y por
 * debajo del umbral los agentes arrancan igual pero se arrastran.
 */
export async function medirAgentes(): Promise<MedidorAgentes> {
    let activos = 0;
    let orquestadores = 0;
    try {
        const { stdout } = await promisify(execFile)("ps", ["ax", "-o", "command="], {
            timeout: 5000,
            maxBuffer: 4 * 1024 * 1024,
        });
        for (const linea of stdout.split("\n")) {
            if (linea.includes("starseed-enjambre.py") && !linea.includes("opencode run")) orquestadores += 1;
        }
    } catch {
        // sin ps no se puede medir; se devuelve lo que haya
    }
    activos = Object.keys((await leerEscritores()) ?? {}).length;

    let memoriaLibreMb: number | null = null;
    try {
        const { stdout } = await promisify(execFile)("vm_stat", [], { timeout: 5000 });
        let pagina = 4096;
        let libres = 0;
        for (const linea of stdout.split("\n")) {
            const tam = /page size of (\d+) bytes/.exec(linea);
            if (tam) pagina = Number(tam[1]);
            const libre = /^Pages (free|inactive):\s+(\d+)/.exec(linea);
            if (libre) libres += Number(libre[2]);
        }
        memoriaLibreMb = Math.round((libres * pagina) / 1048576);
    } catch {
        // en Linux no hay vm_stat: se queda en null y el panel no lo pinta
    }

    // Cuántos caben: uno por cada ~700 MB libres, con el umbral del enjambre (1400 MB) como
    // suelo. No es una cifra teórica: sale de ver la Mac ahogarse con tres a la vez.
    const capacidad =
        memoriaLibreMb === null ? activos : Math.max(activos, Math.floor(memoriaLibreMb / 700));

    return { activos, orquestadores, capacidad, memoriaLibreMb, holgado: (memoriaLibreMb ?? 0) > 1400 };
}

/**
 * Fila de tareas en orden inteligente: qué debería tocarle al siguiente agente y POR QUÉ.
 * El orden no es el del archivo: primero lo que está listo para empezar (sin dependencias
 * pendientes), después lo que ya falló menos veces, y al final lo bloqueado.
 */
export function colaInteligente(
    tareas: TareaOla[],
    progreso: Record<string, unknown>,
    latidos: LatidoTarea[],
    commitsGit: Map<string, { sha: string; titulo: string }> = new Map(),
    asuntosDeMain = "",
): TareaEnFila[] {
    const olaDe = new Map(tareas.map((t) => [t.id, (/(\d{2,4})/.exec(t.ola) ?? [])[1] ?? ""]));
    const tituloDe = new Map(tareas.map((t) => [t.id, t.titulo.trim()]));
    const estados = new Map<string, string>();
    const estadoDe = (id: string): string => {
        const guardado = estados.get(id);
        if (guardado !== undefined) return guardado;
        const local = texto(objeto(progreso[id]).estado);
        let res = local;
        if (!["commit", "sin_cambios", "sustituida", "reasignada", "rechazada", "informe"].includes(local)) {
            const enGit =
                commitsGit.has(`${olaDe.get(id) ?? ""}|${id}`) ||
                commitsGit.has(`${id}|${tituloDe.get(id) ?? ""}`) ||
                idEnAsuntos(id, asuntosDeMain);
            if (enGit) res = "commit";
        }
        estados.set(id, res);
        return res;
    };
    const terminada = (id: string): boolean =>
        ["commit", "sin_cambios", "sustituida", "reasignada", "informe"].includes(estadoDe(id));
    const enMarcha = new Set(latidos.map((l) => l.tarea));
    const indiceCadenas = indexarCadenas([...Object.keys(progreso), ...tareas.map((t) => t.id)]);

    const fila: TareaEnFila[] = [];
    for (const tarea of tareas) {
        if (terminada(tarea.id)) continue;
        // «en_curso» en progreso.json sin ningún latido vivo = el orquestador murió a medias:
        // la tarea está interrumpida, no en curso.
        const bruto = estadoDe(tarea.id);
        const estado = bruto === "en_curso" && !enMarcha.has(tarea.id) ? "interrumpida" : bruto;
        // (2026-10-08) Una dependencia frena hasta que ELLA o una sucesora de su cadena está
        // integrada: la regla del orquestador (`cadenas.ts`). Antes bastaba con «terminada»
        // (sustituida, reasignada, sin_cambios) y RM7 salía «lista» con RM6 rehaciéndose en RM6b.
        const pendientes = tarea.dependencias.length
            ? tarea.dependencias.filter(
                  (d) => !estadoDeDependencia(d, estadoDe, indiceCadenas, () => false).cumplida,
              )
            : [];
        const fallidos = Array.isArray(objeto(progreso[tarea.id]).modelos_fallidos)
            ? (objeto(progreso[tarea.id]).modelos_fallidos as unknown[]).length
            : 0;

        let prioridad: number;
        let motivo: string;
        if (enMarcha.has(tarea.id)) {
            prioridad = 0;
            motivo = "un agente la está escribiendo ahora";
        } else if (pendientes.length > 0) {
            prioridad = 40;
            motivo = `espera a ${pendientes.join(", ")}`;
        } else if (estado.startsWith("fallo") || estado === "conflicto") {
            prioridad = 20;
            motivo = `quedó en ${estado}; reintento con otro modelo`;
        } else if (estado === "interrumpida") {
            prioridad = 12;
            motivo = "quedó a medias cuando murió su orquestador; se vuelve a hacer desde cero";
        } else if (fallidos > 0) {
            prioridad = 15;
            motivo = `${fallidos} modelo(s) ya fallaron aquí; empieza por otro`;
        } else {
            prioridad = 10;
            motivo = "lista para empezar";
        }

        fila.push({
            id: tarea.id,
            ola: tarea.ola,
            titulo: tarea.titulo,
            estado: estado || "pendiente",
            dependenciasPendientes: pendientes,
            modelosFallidos: fallidos,
            prioridad,
            motivo,
        });
    }

    return fila.sort((a, b) => a.prioridad - b.prioridad || a.id.localeCompare(b.id, undefined, { numeric: true }));
}

/**
 * Latidos del BUS: los orquestadores —de esta Mac y del contenedor de Cowork— publican cada
 * 2 min un evento `latido` en `relevo_eventos` con la foto completa en `datos`: tareas, fase,
 * modelo, tokens reales, proveedores y memoria. Sin esto Genesis solo veía la máquina donde
 * corre, y los agentes de la nube «no aparecían».
 */
/**
 * (PDA1012) Ventana de los latidos del bus: 12 min, la misma que «en línea» en todo el OS. Era de
 * 4 min y el A1 de Oracle, que con el freno de consumo publica su latido cada 10 min, desaparecía
 * del medidor «Agentes» más de la mitad del tiempo con sus agentes escribiendo.
 */
export const VENTANA_LATIDOS_BUS_MS = 12 * 60 * 1000;

export async function leerLatidosDelBus(ahora = Date.now()): Promise<{ latidos: LatidoTarea[]; enjambres: FotoEnjambre[] }> {
    // También `cola_terminada` y `detenida`: un latido de hace 3 min con «P2 escribiendo»
    // ya no vale si después la cola terminó o la pararon (el orquestador muerto no
    // publica más latidos, y la ventana de 4 min lo dejaba «en curso» hasta caducar).
    // (2026-09-25) Desde la memoria compartida del bus: solo se piden a Supabase las filas nuevas.
    const filas = (await filasRecientes(["latido", "cola_terminada", "detenida"], VENTANA_LATIDOS_BUS_MS, ahora)).slice(0, 60);
    // Un latido por (donde, cola): el más reciente manda; si lo más reciente de esa cola es
    // su cierre, no hay nada vivo que mostrar.
    const vistos = new Set<string>();
    const latidos: LatidoTarea[] = [];
    const enjambres: FotoEnjambre[] = [];
    for (const fila of filas) {
        const d = objeto(fila.datos);
        const donde = texto(d.donde) || "nube";
        const cola = texto(d.cola).replace(/\.json$/, "");
        const clave2 = `${donde}|${cola}`;
        if (!cola || vistos.has(clave2)) continue;
        vistos.add(clave2);
        if (fila.tipo !== "latido") continue;
        // El último latido de un orquestador («cola terminada · sin tareas activas») solo sirve
        // para apagar el anterior: no es un enjambre vivo que mostrar.
        if (/^cola terminada/.test(fila.texto) && !(Array.isArray(d.tareas) && (d.tareas as unknown[]).length)) continue;
        const medio = texto(d.medio) || undefined;
        enjambres.push({
            donde,
            cola,
            agentesActivos: número(d.agentesActivos, 0),
            memoriaMb: typeof d.memoriaMb === "number" ? d.memoriaMb : null,
            integradas: número(d.integradas, 0),
            proveedores: (objeto(d.proveedores) as FotoEnjambre["proveedores"]) ?? {},
            t: fila.t,
            medio,
        });
        const tareas = Array.isArray(d.tareas) ? (d.tareas as unknown[]) : [];
        for (const bruto of tareas) {
            const tk = objeto(bruto);
            const tokens = objeto(tk.tokens);
            latidos.push({
                tarea: texto(tk.id),
                cola,
                fase: texto(tk.fase),
                modelo: texto(tk.modelo),
                minutos: número(tk.minutos, 0),
                quietoSegundos: número(tk.quietoS, 0),
                donde,
                proveedor: texto(tk.proveedor),
                ventana: typeof tk.ventana === "number" ? tk.ventana : null,
                tokens: Object.keys(tokens).length
                    ? {
                          entrada: número(tokens.entrada, 0),
                          salida: número(tokens.salida, 0),
                          razonamiento: número(tokens.razonamiento, 0),
                          cacheLeida: número(tokens.cacheLeida, 0),
                          llamadas: número(tokens.llamadas, 0),
                      }
                    : null,
                bytesLog: número(tk.bytesLog, 0),
                intento: número(tk.intento, 1),
                medio: texto(tk.medio) || medio,
                latidoHaceS: Number.isFinite(Date.parse(fila.t)) ? Math.max(0, Math.round((ahora - Date.parse(fila.t)) / 1000)) : undefined,
            });
        }
    }
    return { latidos, enjambres };
}

/**
 * Eventos del BUS (no latidos): lo que los orquestadores de la Mac y de la nube, Hermes y
 * Claude van anotando en `relevo_eventos`. La bitácora local solo ve esta máquina; sin esto
 * «Últimos eventos» se quedaba en las notas de hace dos días mientras la nube integraba.
 */
export async function leerEventosDelBus(limite = 20): Promise<EventoRelevo[]> {
    try {
        // (2026-09-25) Desde la memoria compartida del bus (dieta de tráfico de Supabase).
        const filas = (await filasRecientes(null, 24 * 3600 * 1000))
            .filter((f) => f.tipo !== "latido" && f.tipo !== "tunel" && f.tipo !== "paso")
            .slice(0, Math.max(1, Math.min(100, limite)));
        return filas.map((f) => {
            const d = objeto(f);
            const datos = objeto(d.datos);
            const donde = texto(datos.donde);
            return {
                id: `bus-${número(d.id, 0)}`,
                t: texto(d.t),
                quien: texto(d.quien) + (donde ? ` · ${donde}` : ""),
                tipo: texto(d.tipo),
                tarea: texto(d.tarea),
                texto: texto(d.texto),
                datos: d.datos,
            };
        });
    } catch {
        return [];
    }
}

/**
 * Latidos: qué está haciendo CADA tarea ahora mismo. Los escribe el vigilante del enjambre en
 * `olas/latidos-<cola>.json` cada 20 s, con la fase real y el modelo que la está escribiendo.
 */
export async function leerLatidos(): Promise<LatidoTarea[]> {
    const dirOlas = await directorioOlas();
    const nombres = await listarArchivos(dirOlas, "latidos-");
    const ahora = Date.now();
    const latidos: LatidoTarea[] = [];

    for (const nombre of nombres) {
        // Un orquestador que muere de golpe deja su archivo de latidos con la última tarea
        // marcada como «escribiendo» para siempre. El vigilante lo reescribe cada 20 s, así que
        // si el archivo no se ha tocado en 3 minutos, esa ola ya no está viva: se ignora.
        // (2026-09-25) Los agentes EXTERNOS (Claude en Cowork y sus subagentes, Hermes…)
        // escriben `latidos-externo-*.json` con `scripts/puente/latido_externo.py`. No laten
        // cada 20 s como el orquestador: cada tarea dice hasta cuándo sigue viva (`hasta`),
        // así que su archivo se acepta hasta 45 min sin tocar.
        const externo = nombre.startsWith("latidos-externo-");
        try {
            const info = await stat(path.join(RAÍZ, dirOlas, nombre));
            if (ahora - info.mtimeMs > (externo ? 45 : 3) * 60 * 1000) continue;
        } catch {
            continue;
        }
        const datos = objeto(await leerJson(`${dirOlas}/${nombre}`));
        const dondeArchivo = texto(datos.donde) || "mac";
        const cola = (texto(datos.cola) || nombre.replace(/^latidos-/, "")).replace(/\.json$/, "");
        const medioArchivo = texto(datos.medio) || undefined;
        const porTarea = objeto(datos.tareas);
        for (const [tarea, bruto] of Object.entries(porTarea)) {
            const d = objeto(bruto);
            const fase = texto(d.fase);
            if (!tieneTexto(fase) || fase === "hecho") continue;
            const hasta = número(d.hasta, 0) * 1000;
            if (externo && hasta > 0 && hasta < ahora) continue; // el externo dejó de latir
            const desde = número(d.desde, 0) * 1000;
            const avance = número(d.avance, 0) * 1000;
            latidos.push({
                tarea,
                cola,
                fase,
                modelo: texto(d.modelo),
                minutos: desde > 0 ? Math.max(0, Math.round((ahora - desde) / 60000)) : 0,
                quietoSegundos: avance > 0 ? Math.max(0, Math.round((ahora - avance) / 1000)) : 0,
                donde: texto(d.donde) || dondeArchivo,
                medio: texto(d.medio) || medioArchivo,
                bytesLog: número(d.bytes, 0),
                ...(tieneTexto(texto(d.titulo)) ? { titulo: texto(d.titulo) } : {}),
                ...(tieneTexto(texto(d.proveedor)) ? { proveedor: texto(d.proveedor) } : {}),
                // (2026-09-29) Los sueños profundos traen sus tokens (estimados) y su subfase en el
                // propio latido: no escriben con opencode, así que su base de datos no los tiene.
                ...(tieneTexto(texto(d.subfase)) ? { subfase: texto(d.subfase).slice(0, 80) } : {}),
                ...(Object.keys(objeto(d.tokens)).length
                    ? {
                          tokens: {
                              entrada: número(objeto(d.tokens).entrada, 0),
                              salida: número(objeto(d.tokens).salida, 0),
                              razonamiento: número(objeto(d.tokens).razonamiento, 0),
                              cacheLeida: número(objeto(d.tokens).cacheLeida, 0),
                              llamadas: número(objeto(d.tokens).llamadas, 0),
                          },
                      }
                    : {}),
            });
        }
    }

    return unLatidoPorTarea(latidos).sort((a, b) => a.tarea.localeCompare(b.tarea));
}

/**
 * Procesos que ESCRIBEN ahora, por tarea. PURA sobre la salida de `ps -axo pid=,etime=,args=`.
 *
 * (2026-10-09) Para no enseñar fantasmas: un agente «escribiendo» tiene un `opencode run` (o
 * `codex exec`) vivo sobre su worktree `starseed-wt/<id>`. Se mira el EJECUTABLE y su primer
 * argumento, nunca palabras sueltas del prompt (la comprobación vieja descartaba cualquier
 * línea que contuviera «cat» o «grep», y el prompt de un agente las contiene siempre). El
 * ayudante `opencode … eslintServer.js --stdio` no es un escritor.
 *
 * (VIS1223A, 2026-12-23) `claude -p` recibe el prompt por la entrada estándar: su línea de `ps` no nombra la
 * tarea. Su carpeta de trabajo sí es el worktree, y llega en `carpetas` (pid → carpeta, ver `leerEscritores`).
 * Sin esto, con los escritores Claude trabajando, Genesis los tomaba por fantasmas y decía «0 agentes».
 */
export function escritoresDePs(
    salida: string,
    carpetas: Record<number, string> = {},
): Record<string, { pid: number; minutos: number }> {
    const fuera: Record<string, { pid: number; minutos: number }> = {};
    for (const linea of salida.split("\n")) {
        const m = /^\s*(\d+)\s+(\S+)\s+(\S+)(?:\s+(\S+))?(.*)$/.exec(linea);
        if (!m) continue;
        const [, pid, etime, exe, primero = "", resto = ""] = m;
        const nombre = exe.split("/").pop() ?? "";
        const esClaude = nombre === "claude" && primero === "-p";
        const escribe = esClaude || (nombre === "opencode" && primero === "run") || (nombre === "codex" && primero === "exec");
        if (!escribe) continue;
        const donde = esClaude ? (carpetas[Number(pid)] ?? "") : `${primero} ${resto}`;
        const tarea = /starseed-wt\/([A-Za-z0-9_.-]+)/.exec(donde)?.[1];
        if (!tarea) continue;
        const partes = etime.split(/[-:]/).map(Number);
        let segundos = 0;
        if (etime.includes("-")) segundos = partes[0] * 86400 + (partes[1] ?? 0) * 3600 + (partes[2] ?? 0) * 60 + (partes[3] ?? 0);
        else if (partes.length === 3) segundos = partes[0] * 3600 + partes[1] * 60 + partes[2];
        else segundos = (partes[0] ?? 0) * 60 + (partes[1] ?? 0);
        const minutos = Math.round(segundos / 60);
        if (!fuera[tarea] || fuera[tarea].minutos > minutos) fuera[tarea] = { pid: Number(pid), minutos };
    }
    return fuera;
}

/** Los `claude -p` vivos de una salida de `ps -axo pid=,etime=,args=`. PURA. */
export function pidsDeClaude(salida: string): number[] {
    return salida
        .split("\n")
        .map((l) => /^\s*(\d+)\s+\S+\s+(?:\S*\/)?claude\s+-p(?:\s|$)/.exec(l)?.[1])
        .filter((pid): pid is string => Boolean(pid))
        .map(Number);
}

/** pid → carpeta de trabajo, de la salida de `lsof -a -d cwd -Fpn`. PURA. */
export function carpetasDeLsof(salida: string): Record<number, string> {
    const fuera: Record<number, string> = {};
    let pid = 0;
    for (const linea of salida.split("\n")) {
        if (linea.startsWith("p")) pid = Number(linea.slice(1));
        else if (linea.startsWith("n") && pid) fuera[pid] = linea.slice(1);
    }
    return fuera;
}

/**
 * `escritoresDePs` sobre el `ps` de esta máquina; `null` si no se pudo leer. Con agentes Claude vivos y su
 * carpeta sin leer también es `null`: sin medida no se llama fantasma a nadie.
 */
export async function leerEscritores(): Promise<Record<string, { pid: number; minutos: number }> | null> {
    try {
        const { stdout } = await promisify(execFile)("ps", ["-axo", "pid=,etime=,args="], {
            timeout: 8000,
            maxBuffer: 16 * 1024 * 1024,
        });
        const claudes = pidsDeClaude(stdout);
        if (claudes.length === 0) return escritoresDePs(stdout);
        // `lsof` sale con error si uno de los procesos acabó entre medias, pero trae los demás.
        const lsof = await promisify(execFile)("lsof", ["-a", "-d", "cwd", "-Fpn", "-p", claudes.join(",")], {
            timeout: 5000,
        }).catch((e: { stdout?: string }) => ({ stdout: e.stdout ?? "" }));
        const carpetas = carpetasDeLsof(lsof.stdout);
        if (Object.keys(carpetas).length === 0) return null;
        return escritoresDePs(stdout, carpetas);
    } catch {
        return null;
    }
}

/**
 * Un latido por tarea: el más reciente. PURA.
 *
 * (2026-10-09, medido) «Agentes trabajando» enseñaba TRES tarjetas «callado · trabaja en
 * CPA1007Kb» y la cabecera decía «3 en total» con cinco tarjetas debajo: la misma tarea
 * estaba en los archivos de latidos de tres tandas (`latidos-cola-auto-1008-140757`,
 * `-160157` y `-163740`) que alguien seguía tocando, y cada una contaba como un agente.
 * Un agente es una tarea viva, no un archivo: manda el latido que avanzó más tarde.
 */
export function unLatidoPorTarea<T extends { tarea: string; quietoSegundos?: number; minutos?: number }>(latidos: T[]): T[] {
    const porTarea = new Map<string, T>();
    for (const l of latidos) {
        const previo = porTarea.get(l.tarea);
        if (!previo) {
            porTarea.set(l.tarea, l);
            continue;
        }
        const quietoL = l.quietoSegundos ?? Number.POSITIVE_INFINITY;
        const quietoP = previo.quietoSegundos ?? Number.POSITIVE_INFINITY;
        if (quietoL < quietoP || (quietoL === quietoP && (l.minutos ?? 0) < (previo.minutos ?? 0))) porTarea.set(l.tarea, l);
    }
    return [...porTarea.values()];
}

/**
 * Lee TODOS los latidos de todas las colas locales SIN filtrar por mtime.
 * El Director la usa para mostrar los mismos agentes que Genesis,
 * que lee el archivo de colas directamente sin descartar por inactividad.
 */
export async function leerLatidosCompletos(): Promise<LatidoTarea[]> {
    const dirOlas = "starseed_memory_root/olas";
    const ahora = Date.now();
    const latidos: LatidoTarea[] = [];
    let nombres: string[] = [];
    try {
        nombres = (await readdir(path.join(RAÍZ, dirOlas))).filter((n) => n.startsWith("latidos-") && n.endsWith(".json"));
    } catch {
        return [];
    }
    for (const nombre of nombres) {
        try {
            const datos = objeto(await leerJson(`${dirOlas}/${nombre}`));
            const cola = (texto(datos.cola) || nombre.replace(/^latidos-/, "")).replace(/\.json$/, "");
            const medioArchivo = texto(datos.medio) || undefined;
            const porTarea = objeto(datos.tareas);
            for (const [tarea, bruto] of Object.entries(porTarea)) {
                const d = objeto(bruto);
                const fase = texto(d.fase);
                if (!tieneTexto(fase) || fase === "hecho") continue;
                const desde = número(d.desde, 0) * 1000;
                const avance = número(d.avance, 0) * 1000;
                latidos.push({
                    tarea,
                    cola,
                    fase,
                    modelo: texto(d.modelo),
                    minutos: desde > 0 ? Math.max(0, Math.round((ahora - desde) / 60000)) : 0,
                    quietoSegundos: avance > 0 ? Math.max(0, Math.round((ahora - avance) / 1000)) : 0,
                    donde: "mac",
                    medio: medioArchivo,
                    bytesLog: número(d.bytes, 0),
                });
            }
        } catch {
            continue;
        }
    }
    return latidos.sort((a, b) => a.tarea.localeCompare(b.tarea));
}

const execFileAsync = promisify(execFile);

/**
 * Commits del enjambre en la historia de git («Ola 226 · X4F2: …» → `226|X4F2` → sha).
 * Es el último recurso para saber que una tarea se hizo: las olas 221-226 se integraron
 * con el orquestador anterior y `progreso.json` ya no las recuerda, así que Genesis las
 * contaba como «pendientes» (64 en la cabecera el 2026-09-05) cuando llevan días en main.
 */
export async function leerCommitsDeOlas(): Promise<Map<string, { sha: string; titulo: string }>> {
    const salida = new Map<string, { sha: string; titulo: string }>();
    try {
        const { stdout } = await execFileAsync("git", ["log", "--format=%h%x09%s", "-n", "1500"], { cwd: RAÍZ, timeout: 8000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 });
        for (const linea of stdout.split("\n")) {
            const [sha, asunto = ""] = linea.split("\t");
            const m = /^Ola (\d{2,4})(?: · [^:]*?)? · ([A-Z][A-Z0-9]{0,8}): (.*)$/.exec(asunto);
            if (!m || !sha) continue;
            const clave = `${m[1]}|${m[2]}`;
            // El más reciente manda (git log va de nuevo a viejo).
            if (!salida.has(clave)) salida.set(clave, { sha, titulo: m[3] });
            // Una tarea rehecha en una ola de recuperación («Ola 232 · recuperación · L6: …») es la
            // misma tarea de la ola original: se indexa también por id + título exacto.
            const porTitulo = `${m[2]}|${m[3].trim()}`;
            if (!salida.has(porTitulo)) salida.set(porTitulo, { sha, titulo: m[3] });
        }
    } catch {
        // sin git: no pasa nada
    }
    return salida;
}

/**
 * Los asuntos de los commits de `main`, en crudo, para preguntar «¿este id ya está dentro?»
 * como lo pregunta el vigilante: como palabra entera, sin exigir un formato de asunto.
 *
 * `leerCommitsDeOlas` indexa por `«Ola 226 · X4F2: …»`, y desde la ola 320 los asuntos se
 * escriben `«Ola · p323E: …»` —sin número y con el id en minúscula—, así que ese índice ya
 * no reconocía NADA moderno: 74 tareas hechas y publicadas seguían contando como listas.
 */
export async function leerAsuntosDeMain(): Promise<string> {
    try {
        const { stdout } = await execFileAsync("git", ["log", "main", "--format=%s", "-n", "1500"], {
            cwd: RAÍZ,
            timeout: 8000,
            windowsHide: true,
            maxBuffer: 4 * 1024 * 1024,
        });
        return stdout;
    } catch {
        return "";
    }
}

/** Estados de `progreso.json` que cierran una tarea sin commit propio. */
const CERRADAS_SIN_CAMBIOS = ["sin_cambios", "sustituida", "descartada"];
/** Estados que piden a una persona o un reintento con un cambio: no avanzan solos. */
const ATASCADAS = ["conflicto", "bloqueante", "bloqueada", "rechazada"];

export function resumirOlas(
    tareas: TareaOla[],
    progreso: Record<string, unknown> = {},
    commitsGit: Map<string, { sha: string; titulo: string }> = new Map(),
    asuntosDeMain = "",
    latidos: Pick<LatidoTarea, "tarea" | "donde">[] = [],
): OlaResumen[] {
    // (2026-09-24) Alex: «en Olas e informes aún aparecen muchas como en curso cuando ya no
    // hay en curso». Eran 89 olas con CERO agentes: `restantes` metía en el mismo saco lo
    // rechazado, lo que pide una persona («bloqueante»), lo descartado y lo pendiente, y el
    // panel pintaba «En curso» con que quedara una. Ahora «en curso» es solo lo que tiene un
    // agente latiendo; lo atascado cuenta como bloqueo y lo demás como «en espera».
    const vivas = new Set(latidos.map((l) => l.tarea));
    const nubeViva = latidos.some((l) => Boolean(l.donde) && l.donde !== "mac");
    const porOla = new Map<string, TareaOla[]>();
    for (const tarea of tareas) {
        const clave = tarea.ola || tarea.id;
        const actual = porOla.get(clave) ?? [];
        actual.push(tarea);
        porOla.set(clave, actual);
    }

    const numero = (etiqueta: string): string => (/(\d{2,4})/.exec(etiqueta) ?? [])[1] ?? "";
    const tituloDe = new Map(tareas.map((t) => [t.id + "|" + (t.ola || ""), t.titulo.trim()]));
    // Git manda sobre un estado local que no sea un cierre: «en_curso» de un orquestador muerto
    // o un «fallo» antiguo no valen si el commit de esa tarea ya está en main.
    const estadoDe = (id: string, ola: string): string => {
        const local = texto(objeto(progreso[id]).estado);
        if (["commit", "sin_cambios", "sustituida", "reasignada", "rechazada", "informe"].includes(local)) return local;
        const enGit =
            commitsGit.has(`${numero(ola)}|${id}`) ||
            commitsGit.has(`${id}|${tituloDe.get(id + "|" + ola) ?? ""}`) ||
            idEnAsuntos(id, asuntosDeMain);
        return enGit ? "commit" : local;
    };

    const resúmenes: OlaResumen[] = [];
    for (const [ola, lista] of porOla) {
        // Antes se daba todo por procesado y `restantes` era 0 fijo, así que Genesis decía
        // «0 tareas en curso» aunque hubiera una ola escribiendo. Ahora se cruza con progreso.json.
        let procesadas = 0;
        let sinCambios = 0;
        let bloqueantes = 0;
        let enCurso = 0;
        let pendientes = 0;
        for (const tarea of lista) {
            const estado = estadoDe(tarea.id, tarea.ola);
            // (2026-09-29) Un sueño con su informe está procesado: no hay código que integrar.
            if (estado === "commit" || estado === "informe") procesadas += 1;
            else if (CERRADAS_SIN_CAMBIOS.includes(estado)) sinCambios += 1;
            // Un agente latiendo manda sobre el estado guardado (un reintento de algo rechazado
            // está en curso aunque progreso aún diga «rechazada»). «reasignada» es de la nube:
            // en curso solo si la nube tiene agentes latiendo.
            else if (vivas.has(tarea.id) || (estado === "reasignada" && nubeViva)) enCurso += 1;
            else if (estado.startsWith("fallo") || ATASCADAS.includes(estado)) bloqueantes += 1;
            // pendiente, sin estado, reasignada sin nube viva, o un «en_curso» sin latido
            // (orquestador muerto): nadie la está haciendo.
            else pendientes += 1;
        }
        resúmenes.push({
            id: ola,
            titulo: lista[0]?.titulo ?? ola,
            seccion: ola,
            procesadas,
            sinCambios,
            bloqueantes,
            restantes: enCurso + pendientes,
            total: lista.length,
            enCurso,
            pendientes,
        });
    }
    return resúmenes.sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }))
}

/** (2026-12-22) Un informe ya leído no se relee: eran ~960 archivos en cada cálculo del estado. */
const leerInformeDeArchivo = crearCacheArchivos(async (ruta, { mtimeMs }): Promise<InformeOla | null> => {
    const markdown = await readFile(ruta, "utf-8");
    if (!markdown.trim()) return null;
    const nombre = path.basename(ruta);
    return {
        nombre,
        titulo: suelto(extraerTitulo(markdown, nombre)),
        markdown: suelto(recortar(markdown, 12000)),
        fecha: new Date(mtimeMs || Date.now()).toISOString().slice(0, 16).replace("T", " "),
    };
}, 4_000);

/** Informes de ola: `relevo/informe-*.md`. */
export async function leerInformes(): Promise<InformeOla[]> {
    const directorios = ["relevo", "starseed_memory_root/relevo"];
    const informes: InformeOla[] = [];

    // El más nuevo primero, por la FECHA REAL del archivo (2026-09-15).
    //
    // Antes se ordenaba por nombre con `localeCompare` y se daba la vuelta. Los nombres
    // mezclan dos formas —`informe-cola-auto-0914-180046.md` y `informe-Ola-227-…md`— y
    // `localeCompare` ignora mayúsculas, así que «Ola» ganaba a «cola» siempre: Genesis
    // enseñaba como «informe más reciente» uno del 3 de septiembre teniendo 54 informes,
    // el último de hace un rato. Ordenar por mtime no se puede confundir con nada.
    const conFecha: { informe: InformeOla; ms: number }[] = [];
    for (const dir of directorios) {
        const nombres = await listarArchivos(dir, "informe-");
        await porTandas(nombres, 16, async (nombre) => {
            const abs = path.join(RAÍZ, dir, nombre);
            const informe = await leerInformeDeArchivo(abs);
            if (!informe) return;
            const ms = (await stat(abs).catch(() => null))?.mtimeMs ?? 0;
            conFecha.push({ ms, informe });
        });
    }

    conFecha.sort((a, b) => b.ms - a.ms);
    informes.push(...conFecha.map((c) => c.informe));
    return informes;
}

/** Extrae el primer encabezado `# …` del markdown como título. */
function extraerTitulo(markdown: string, nombre: string): string {
    const cabeza = markdown.split("\n").find((l) => l.trim().startsWith("# "));
    if (cabeza) return cabeza.replace(/^#\s+/, "").trim();
    return nombre;
}

/** Uso diario por proveedor: `starseed_memory_root/subagentes-libres/uso-diario.json`. */
export async function leerUsoDiario(): Promise<ProveedorUso[]> {
    const datos = await leerJson("starseed_memory_root/subagentes-libres/uso-diario.json");
    const hoy = new Date().toISOString().slice(0, 10);
    const uso: ProveedorUso[] = [];

    const porDia = objeto(objeto(datos).porDia);
    const raízHoy = porDia[hoy] !== undefined ? objeto(porDia[hoy]) : objeto(datos);
    for (const [proveedor, valor] of Object.entries(raízHoy)) {
        if (typeof valor === "number") {
            uso.push({ proveedor, model: VACÍO, usado: valor, limite: null, dia: hoy });
        } else if (typeof valor === "object" && valor !== null) {
            const v = valor as Record<string, unknown>;
            uso.push({
                proveedor,
                model: texto(v.model ?? v.modelo),
                usado: número(v.usado ?? v.tokens ?? v.llamadas, 0),
                limite: "limite" in v ? número(v.limite, null as never) : null,
                dia: texto(v.dia) || hoy,
            });
        }
    }
    return uso;
}

/**
 * Revisiónes: últimas 20 secciones de `olas/revisiones.md`, cada una con su
 * veredicto de seguimiento (sí/no + bloqueante si procede).
 */
export async function leerRevisiones(): Promise<RevisionRef[]> {
    const markdown = (await leerTextoRecordado(path.join(RAÍZ, "olas/revisiones.md"))) ?? VACÍO;
    if (!markdown.trim()) return [];

    const secciones = partirSecciones(markdown).slice(0, 20);
    return secciones.map((sección) => {
        const título = sección.líneas[0] ?? "";
        return {
            titulo: título.trim(),
            fecha: extraerFecha(secciones.indexOf(sección), sección.líneas),
            seguimiento: extraerSeguimiento(sección.líneas),
            markdown: recortar(sección.texto, 8000),
        };
    });
}

interface SecciónMd {
    líneas: string[];
    texto: string;
}

/** Divide un markdown en secciones por encabezados `##` (o `#`/`###`). */
function partirSecciones(markdown: string): SecciónMd[] {
    const líneas = markdown.split("\n");
    const secciones: SecciónMd[] = [];
    let actual: string[] = [];

    const esEncabezado = (l: string): boolean => /^#{1,3}\s+/.test(l.trim());

    for (const línea of líneas) {
        if (esEncabezado(línea)) {
            if (actual.length > 0) {
                secciones.push({ líneas: actual, texto: actual.join("\n") });
            }
            actual = [línea];
        } else {
            actual.push(línea);
        }
    }
    if (actual.length > 0) secciones.push({ líneas: actual, texto: actual.join("\n") });
    return secciones;
}

/** Extrae la fecha de una sección buscando la fecha en su título o primeras líneas. */
function extraerFecha(_índice: number, líneas: string[]): string {
    const unión = líneas.slice(0, 3).join(" ");
    const coincide = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(unión);
    return coincide ? coincide[0] : "";
}

/** Extrae el veredicto de seguimiento de una sección (busca "Sí", "No", "bloqueante"). */
function extraerSeguimiento(líneas: string[]): string {
    const textoCompleto = líneas.join("\n");
    const coincide = /Seguimiento[:：]\s*(.*)/i.exec(textoCompleto);
    return coincide ? coincide[1].trim() : "";
}

/** Recorta un texto a un máximo de caracteres añadiendo elipsis. */
function recortar(textoCompleto: string, máximo: number): string {
    if (textoCompleto.length <= máximo) return textoCompleto;
    return `${textoCompleto.slice(0, máximo)}…`;
}