/**
 * Reparto de modelos entre procesadores, almacenes y nodos (REP1222A · 2026-12-22).
 * Contrato: `architecture/reparto-modelos-malla-1222.md`.
 *
 * Decide, para UN modelo y lo que hay disponible, cómo se procesa:
 *  1. `entero`: cabe en la memoria de un nodo (motor llama.cpp, Ollama, BitNet o Magnitude).
 *  2. `expertos-disco`: un solo nodo con Magnitude; el núcleo en memoria y los expertos (MoE) en el SSD.
 *  3. `repartido`: las capas del modelo entre varios nodos PROPIOS con el RPC de llama.cpp.
 *  4. `ninguno`, con el motivo de cada nodo.
 * Un nodo siempre gana a varios si va igual de bien: la red es mucho más lenta que la memoria.
 *
 * Seguridad: el RPC de llama.cpp no cifra ni pide clave (su README avisa de no abrirlo nunca), así
 * que los trozos de un modelo solo van a nodos de la propia cuenta y por túnel. A la capa pública
 * se le reparten SOLICITUDES ENTERAS, nunca trozos. PURO: sin red, sin `node:*`, determinista.
 */
import { MARGEN_DISCO_GB, bonoBits, estimarTokS, familiaSo, numeroEs, potenciaB } from "./compatibilidad";
import {
    VIA_REFERENCIA,
    type Alcance,
    type InventarioRecursos,
    type MedioAlmacen,
    type Procesador,
    type RequisitosModelo,
    type Via,
} from "./tipos";

export type ModoReparto = "entero" | "expertos-disco" | "repartido" | "ninguno";

/** Quién puede tocar los datos de la solicitud. `compartida` = un grupo o comunidad. */
export type AmbitoReparto = "privada" | "compartida" | "publica";

export const NOMBRE_MODO: Record<ModoReparto, string> = {
    entero: "Entero en un nodo",
    "expertos-disco": "Memoria y disco de un nodo",
    repartido: "Repartido entre tus nodos",
    ninguno: "Sin sitio",
};

/** Un aparato o servidor visto por el planificador. */
export interface NodoReparto {
    id: string;
    nombre: string;
    esEsta: boolean;
    /** De la propia cuenta. */
    propio: boolean;
    /** Su dueño lo presta a la capa pública. */
    publico: boolean;
    /** Grupos o comunidades a los que se presta. */
    grupos: string[];
    /** Memoria que se le puede pedir ahora (GB), con su margen ya restado. */
    memoriaGb: number;
    /** De esa memoria, la que está en una GPU con memoria propia. */
    vramGb: number;
    memoriaEstimada: boolean;
    cpu?: Procesador;
    gpu?: Procesador;
    almacenes: MedioAlmacen[];
    via: Via;
    /** Ida y vuelta hasta esta neurona (ms). */
    latenciaMs: number;
    /** Modelos que ya tiene (no hay que descargarlos). */
    modelos: string[];
    /** Puede ejecutar el motor RPC de llama.cpp. */
    puedeRepartir: boolean;
    /** Puede ejecutar Magnitude (suelos publicados por el proyecto). */
    puedeMagnitude: boolean;
}

export interface ParteReparto {
    nodoId: string;
    nombre: string;
    papel: "principal" | "ayuda";
    /** Porción del modelo, 0–1. */
    fraccion: number;
    gb: number;
}

export interface PlanReparto {
    modo: ModoReparto;
    modeloId: string;
    /** Motor que lo sirve en el nodo principal. */
    motor?: "llama-cpp" | "magnitude" | "bitnet-cpp";
    partes: ParteReparto[];
    /** Dónde vive el archivo del modelo. */
    almacenId?: string;
    descargaGb: number;
    /** Siempre estimado, nunca medido. */
    tokSEstimado?: number;
    motivo: string;
    /** Por qué cada nodo no se usó. */
    descartados: { nodoId: string; nombre: string; motivo: string }[];
}

/** Por debajo de esto un reparto no se propone: sería inservible para conversar. */
export const TOK_S_MINIMO = 1;
/** Lectura de disco mínima para traer expertos en cada token (MB/s). */
export const LECTURA_MIN_EXPERTOS_MBS = 500;
/** Nodos como mucho en un reparto: cada uno añade una ida y vuelta por token. */
export const MAX_NODOS_REPARTO = 4;
/** Contexto y caché del motor: llama.cpp con ~4K; Magnitude nunca baja de 32K. */
const EXTRA_LLAMA_GB = 0.4;
const EXTRA_MAGNITUDE_GB = 1.5;
const FACTOR_CARGA = 1.1;

const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;
const gbTxt = (n: number) => `${numeroEs(n)} GB`;

/** Quita el margen del sistema: 10 % de lo libre y 0,3 GB más. */
export function memoriaPrestable(libreGb: number): number {
    return Math.max(0, r2(libreGb * 0.9 - 0.3));
}

const MAC_MINIMO_MAGNITUDE = 15;

/** Suelos de Magnitude (docs del proyecto): macOS 15, Linux o Windows de escritorio, 64 bits. Teléfonos no. */
export function admiteMagnitude(p: Pick<Procesador, "so" | "arquitectura" | "tipo">): boolean {
    if (p.tipo === "webgpu" || p.tipo === "npu") return false;
    if (p.arquitectura !== "arm64" && p.arquitectura !== "x86_64") return false;
    const so = p.so ? familiaSo(p.so) : "";
    if (so === "macos") {
        const v = /(\d+)/.exec(p.so ?? "");
        return !v || Number(v[1]) >= MAC_MINIMO_MAGNITUDE;
    }
    return so === "linux" || so === "windows";
}

/** El RPC de llama.cpp se ejecuta en escritorio y servidores; en teléfonos no se instala. */
export function admiteRpc(p: Pick<Procesador, "so" | "arquitectura" | "tipo">): boolean {
    if (p.tipo === "webgpu" || p.tipo === "npu") return false;
    if (p.arquitectura !== "arm64" && p.arquitectura !== "x86_64") return false;
    return ["macos", "linux", "windows"].includes(p.so ? familiaSo(p.so) : "");
}

function nodoDe(e: {
    id: string;
    nombre: string;
    esEsta: boolean;
    vias: Via[];
    procesadores: Procesador[];
    almacenes: MedioAlmacen[];
    propio: boolean;
    modelos: string[];
}): NodoReparto | null {
    const vivos = e.procesadores.filter((p) => p.disponible && p.tipo !== "webgpu" && p.tipo !== "npu");
    const cpu = vivos.find((p) => p.tipo === "cpu") ?? vivos.find((p) => p.tipo === "servidor");
    const gpu = vivos.filter((p) => p.tipo === "gpu").sort((a, b) => (b.vramGb ?? 0) - (a.vramGb ?? 0) || a.id.localeCompare(b.id))[0];
    const base = cpu ?? gpu;
    if (!base) return null;
    const ram = base.ramLibreGb ?? (base.ramGb !== undefined ? base.ramGb * 0.5 : 0);
    const vramGb = gpu && gpu.memoriaUnificada !== true ? memoriaPrestable((gpu.vramGb ?? 0) * (gpu.gpus ?? 1)) : 0;
    const via: Via = e.esEsta ? "local" : (e.vias[0] ?? base.via);
    return {
        id: e.id,
        nombre: e.nombre,
        esEsta: e.esEsta,
        propio: e.propio,
        publico: !e.propio && vivos.some((p) => p.prestable === true),
        grupos: [],
        memoriaGb: r2(memoriaPrestable(ram) + vramGb),
        vramGb,
        memoriaEstimada: base.ramLibreGb === undefined,
        cpu,
        gpu,
        almacenes: e.almacenes.filter((a) => a.disponible && (a.tipo === "neurona-local" || a.tipo === "disco-externo")),
        via,
        latenciaMs: VIA_REFERENCIA[via].latenciaMs,
        modelos: e.modelos,
        puedeRepartir: admiteRpc(base),
        puedeMagnitude: admiteMagnitude(base),
    };
}

/** Inventario detectado → nodos del planificador. Los apagados no cuentan. PURA. */
export function nodosDeInventario(inv: InventarioRecursos): NodoReparto[] {
    const instalados = inv.modelosInstalados ?? [];
    const deNodo = (id: string) =>
        instalados
            .filter((m) => (m.procesadorId ?? m.almacenId ?? "").startsWith(`${id}:`) || m.procesadorId === id)
            .map((m) => m.modeloId);
    const nodos: (NodoReparto | null)[] = inv.neuronas
        .filter((n) => n.online || n.esEsta)
        .map((n) =>
            nodoDe({ id: n.id, nombre: n.nombre || n.id, esEsta: n.esEsta, vias: n.vias, procesadores: n.procesadores, almacenes: n.almacenes, propio: true, modelos: deNodo(n.id) }),
        );
    for (const p of inv.procesadoresSueltos) {
        nodos.push(
            nodoDe({
                id: p.neuronaId || p.id,
                nombre: p.nombre,
                esEsta: false,
                vias: [p.via],
                procesadores: [p],
                almacenes: inv.almacenesSueltos.filter((a) => a.neuronaId !== undefined && a.neuronaId === p.neuronaId),
                propio: p.propio === true,
                modelos: deNodo(p.id),
            }),
        );
    }
    const vistos = new Set<string>();
    return nodos.filter((n): n is NodoReparto => {
        if (!n || vistos.has(n.id)) return false;
        vistos.add(n.id);
        return true;
    });
}

export function ambitoDe(alcance: Pick<Alcance, "tipo" | "visibilidad">): AmbitoReparto {
    if (alcance.visibilidad === "publica") return "publica";
    return alcance.tipo === "perfil" ? "privada" : "compartida";
}

/** ¿Puede este nodo ver una solicitud entera de este ámbito? */
export function nodoPermitido(n: NodoReparto, ambito: AmbitoReparto, grupoId?: string): boolean {
    if (n.propio) return true;
    if (ambito === "publica") return n.publico;
    return ambito === "compartida" && grupoId !== undefined && n.grupos.includes(grupoId);
}

/* ───────────────────────────── cálculo ───────────────────────────── */

const esGguf = (m: RequisitosModelo) => m.formato === "gguf" && ["llama-cpp", "ollama", "magnitude"].includes(m.runtime);
const esMoE = (m: RequisitosModelo) => typeof m.activosB === "number" && m.activosB > 0 && m.activosB < m.parametrosB;

/** Segundos por token de procesar `gb` del modelo en este nodo (primero la GPU, el resto en CPU). */
function segundosDe(m: RequisitosModelo, n: NodoReparto, gb: number, totalGb: number): number {
    const tokCpu = n.cpu ? estimarTokS(m, n.cpu) : undefined;
    const tokGpu = n.gpu ? estimarTokS(m, n.gpu) : undefined;
    const lento = tokCpu ?? (tokGpu !== undefined ? tokGpu / 4 : 0);
    if (!lento && !tokGpu) return Infinity;
    if (tokGpu && n.gpu?.memoriaUnificada === true) return gb / totalGb / tokGpu;
    const enGpu = tokGpu ? Math.min(gb, n.vramGb) : 0;
    const resto = gb - enGpu;
    return (tokGpu ? enGpu / totalGb / tokGpu : 0) + (resto > 0 ? (lento ? resto / totalGb / lento : Infinity) : 0);
}

function sitioPara(n: NodoReparto, m: RequisitosModelo, gb: number, filtro: (a: MedioAlmacen) => boolean = () => true): MedioAlmacen | null {
    const lista = n.almacenes.filter(filtro);
    if (n.modelos.includes(m.id)) return lista[0] ?? n.almacenes[0] ?? null;
    return (
        lista
            .filter((a) => typeof a.libreGb === "number" && a.libreGb >= gb + MARGEN_DISCO_GB)
            .sort((a, b) => (b.lecturaMBs ?? 0) - (a.lecturaMBs ?? 0) || (b.libreGb ?? 0) - (a.libreGb ?? 0) || a.id.localeCompare(b.id))[0] ?? null
    );
}

export interface OpcionesReparto {
    ambito: AmbitoReparto;
    grupoId?: string;
    /** Memoria ya comprometida por otros modelos del mismo plan (nodoId → GB). */
    reservado?: Readonly<Record<string, number>>;
    /** Tamaño que confirmó la persona cuando el catálogo no lo sabe. */
    tamanoGb?: number;
    tokSMinimo?: number;
}

/** Cómo procesar `m` con estos nodos. PURA y determinista. */
export function planificarReparto(m: RequisitosModelo, nodos: readonly NodoReparto[], o: OpcionesReparto): PlanReparto {
    const descartados: PlanReparto["descartados"] = [];
    const fuera = (n: NodoReparto, motivo: string) => descartados.push({ nodoId: n.id, nombre: n.nombre, motivo });
    const nada = (motivo: string): PlanReparto => ({ modo: "ninguno", modeloId: m.id, partes: [], descargaGb: 0, motivo, descartados });
    const gb = m.disco.gb ?? o.tamanoGb ?? null;
    if (gb === null || gb <= 0) return nada("No se sabe cuánto ocupa este modelo: confirma su tamaño antes de repartirlo.");
    const gguf = esGguf(m);
    if (!gguf && m.runtime !== "bitnet-cpp") return nada(`Este modelo usa un motor propio (${m.runtime}) que no se reparte.`);
    const minimo = o.tokSMinimo ?? TOK_S_MINIMO;
    const libre = (n: NodoReparto) => Math.max(0, n.memoriaGb - (o.reservado?.[n.id] ?? 0));
    const permitidos = nodos.filter((n) => {
        if (nodoPermitido(n, o.ambito, o.grupoId)) return true;
        fuera(n, "no es tuyo ni está prestado a este ámbito");
        return false;
    });
    const necesita = gb * FACTOR_CARGA + EXTRA_LLAMA_GB;
    const descarga = (n: NodoReparto) => (n.modelos.includes(m.id) ? 0 : gb);
    const parte = (n: NodoReparto, papel: ParteReparto["papel"], g: number): ParteReparto => ({ nodoId: n.id, nombre: n.nombre, papel, fraccion: r2(g / gb), gb: r2(g) });

    interface Opcion { plan: PlanReparto; s: number; instalado: boolean; nodo: NodoReparto }
    const mejor = (ops: Opcion[]): Opcion | undefined =>
        [...ops].sort((a, b) => Number(b.instalado) - Number(a.instalado) || a.s - b.s || Number(b.nodo.esEsta) - Number(a.nodo.esEsta) || a.nodo.id.localeCompare(b.nodo.id))[0];

    // 1 · Entero en un nodo. La vía solo cuesta una ida y vuelta por solicitud, no por token.
    const enteros: Opcion[] = [];
    for (const n of permitidos) {
        if (n.via === "antena") continue;
        const sitio = sitioPara(n, m, gb);
        if (!sitio || libre(n) < necesita) continue;
        const s = segundosDe(m, n, gb, gb);
        if (!Number.isFinite(s) || 1 / s < minimo) continue;
        enteros.push({
            s,
            nodo: n,
            instalado: n.modelos.includes(m.id),
            plan: {
                modo: "entero", modeloId: m.id, motor: gguf ? "llama-cpp" : "bitnet-cpp", partes: [parte(n, "principal", gb)], almacenId: sitio.id,
                descargaGb: descarga(n), tokSEstimado: r1(1 / s), descartados,
                motivo: `Cabe entero en ${n.nombre}: es lo más rápido, nada viaja por la red mientras piensa.`,
            },
        });
    }
    const entero = mejor(enteros);
    if (entero) return entero.plan;

    if (!gguf) {
        for (const n of permitidos) fuera(n, `hacen falta ${gbTxt(r1(necesita))} de memoria y presta ${gbTxt(r1(libre(n)))}`);
        return nada("BitNet corre entero en un nodo y ninguno tiene sitio ahora.");
    }

    const opciones: Opcion[] = [];
    // 2 · Memoria y SSD de un nodo (Magnitude): solo modelos de expertos, que activan una parte por token.
    if (esMoE(m)) {
        for (const n of permitidos) {
            if (!n.puedeMagnitude || n.via === "antena") continue;
            const sitio = sitioPara(n, m, gb, (a) => (a.lecturaMBs ?? 0) >= LECTURA_MIN_EXPERTOS_MBS);
            const activoGb = (gb * (m.activosB ?? m.parametrosB)) / m.parametrosB;
            const enMemoria = libre(n) - EXTRA_MAGNITUDE_GB;
            if (!sitio || enMemoria < activoGb) continue;
            const fallo = Math.max(0, 1 - enMemoria / gb);
            const s = segundosDe(m, n, gb, gb) + (activoGb * fallo * 1000) / (sitio.lecturaMBs ?? LECTURA_MIN_EXPERTOS_MBS);
            if (!Number.isFinite(s) || 1 / s < minimo) continue;
            opciones.push({
                s,
                nodo: n,
                instalado: n.modelos.includes(m.id),
                plan: {
                    modo: "expertos-disco", modeloId: m.id, motor: "magnitude", partes: [parte(n, "principal", gb)], almacenId: sitio.id,
                    descargaGb: descarga(n), tokSEstimado: r1(1 / s), descartados,
                    motivo: `No cabe en la memoria de ${n.nombre}, pero Magnitude guarda ahí el núcleo y trae del disco solo los expertos de cada palabra.`,
                },
            });
        }
    }

    // 3 · Capas entre nodos propios (RPC de llama.cpp por túnel).
    const candidatos = permitidos
        .filter((n) => n.propio && n.puedeRepartir && n.via !== "antena" && libre(n) > EXTRA_LLAMA_GB + 0.2)
        .map((n) => ({ n, util: (libre(n) - EXTRA_LLAMA_GB) / FACTOR_CARGA }))
        .sort((a, b) => b.util - a.util || a.n.latenciaMs - b.n.latenciaMs || a.n.id.localeCompare(b.n.id));
    for (const { n: principal, util } of candidatos) {
        const sitio = sitioPara(principal, m, gb);
        if (!sitio) continue;
        const elegidos = [{ n: principal, util }];
        let suma = util;
        for (const c of candidatos) {
            if (suma >= gb || elegidos.length >= MAX_NODOS_REPARTO) break;
            if (c.n === principal) continue;
            elegidos.push(c);
            suma += c.util;
        }
        if (suma < gb || elegidos.length < 2) continue;
        let falta = gb;
        let s = 0;
        const partes: ParteReparto[] = [];
        for (const e of elegidos) {
            const g = Math.min(e.util, falta);
            falta -= g;
            // Cada ayudante cuesta una ida y vuelta por palabra (dos saltos si no es esta neurona ni la principal).
            s += segundosDe(m, e.n, g, gb) + (e.n === principal ? 0 : Math.max(e.n.latenciaMs, principal.latenciaMs) / 1000);
            partes.push(parte(e.n, e.n === principal ? "principal" : "ayuda", g));
        }
        if (!Number.isFinite(s) || 1 / s < minimo) continue;
        opciones.push({
            s,
            nodo: principal,
            instalado: principal.modelos.includes(m.id),
            plan: {
                modo: "repartido", modeloId: m.id, motor: "llama-cpp", partes, almacenId: sitio.id, descargaGb: descarga(principal), tokSEstimado: r1(1 / s), descartados,
                motivo: `No cabe en ningún nodo solo: ${principal.nombre} guarda el archivo y reparte las capas con ${partes.slice(1).map((p) => p.nombre).join(", ")}.`,
            },
        });
    }
    const elegida = [...opciones].sort((a, b) => a.s - b.s || a.plan.partes.length - b.plan.partes.length || a.nodo.id.localeCompare(b.nodo.id))[0];
    if (elegida) return elegida.plan;

    for (const n of permitidos) {
        if (n.via === "antena") fuera(n, "solo llega por antena, que no mueve modelos");
        else if (!sitioPara(n, m, gb)) fuera(n, `sin disco para ${gbTxt(r1(gb))}`);
        else if (libre(n) < necesita) fuera(n, `hacen falta ${gbTxt(r1(necesita))} de memoria y presta ${gbTxt(r1(libre(n)))}`);
        else fuera(n, "iría demasiado lento");
    }
    if (o.ambito === "publica") return nada("Ningún nodo público lo tiene entero, y a la capa pública solo se le mandan solicitudes enteras.");
    return nada("Ni un nodo solo ni todos los tuyos juntos tienen sitio para este modelo ahora.");
}

/* ───────────────────────────── varios modelos a la vez ───────────────────────────── */

export interface PlanConjunto {
    /** Modelos que responden a la vez, cada uno entero en su nodo. */
    miembros: { modeloId: string; nombre: string; nodoId: string; nodo: string; tokSEstimado?: number }[];
    /** El que une las respuestas: el más capaz. */
    sintetizador: string;
    motivo: string;
}

/**
 * Combina modelos YA INSTALADOS y de familias distintas (dos copias del mismo no aportan). Nunca
 * propone descargar para esto. `null` si no hay al menos dos. PURA.
 */
export function planConjunto(catalogo: readonly RequisitosModelo[], nodos: readonly NodoReparto[], o: OpcionesReparto & { maximo?: number }): PlanConjunto | null {
    const reservado: Record<string, number> = { ...o.reservado };
    const familias = new Set<string>();
    const miembros: PlanConjunto["miembros"] = [];
    const listos = catalogo
        .filter((m) => m.capacidades.includes("texto") && nodos.some((n) => n.modelos.includes(m.id)))
        .sort((a, b) => potenciaB(b) - potenciaB(a) || a.id.localeCompare(b.id));
    for (const m of listos) {
        if (miembros.length >= (o.maximo ?? 3)) break;
        if (familias.has(m.familia)) continue;
        const plan = planificarReparto(m, nodos.filter((n) => n.modelos.includes(m.id)), { ...o, reservado });
        if (plan.modo !== "entero") continue;
        const p = plan.partes[0];
        familias.add(m.familia);
        reservado[p.nodoId] = (reservado[p.nodoId] ?? 0) + p.gb * FACTOR_CARGA + EXTRA_LLAMA_GB;
        miembros.push({ modeloId: m.id, nombre: m.nombre, nodoId: p.nodoId, nodo: p.nombre, tokSEstimado: plan.tokSEstimado });
    }
    if (miembros.length < 2) return null;
    return {
        miembros,
        sintetizador: miembros[0].modeloId,
        motivo: `${miembros.length} modelos distintos responden a la vez y ${miembros[0].nombre}, el más capaz, une lo mejor de cada respuesta.`,
    };
}

/* ───────────────────────────── por agente y por bot ───────────────────────────── */

export type PapelEntidad = "astraura" | "agente" | "bot" | "segundo-plano";

export interface EntidadIA {
    id: string;
    nombre: string;
    papel: PapelEntidad;
    ambito: AmbitoReparto;
    grupoId?: string;
}

/** Velocidad mínima cómoda: un bot habla con gente; el trabajo de fondo puede esperar. */
export const TOK_S_POR_PAPEL: Record<PapelEntidad, number> = { astraura: 5, agente: 3, bot: 8, "segundo-plano": 1 };

export interface SugerenciaEntidad {
    entidad: EntidadIA;
    modelo: RequisitosModelo | null;
    plan: PlanReparto;
    /** Otra entidad ya usa este modelo: no gasta memoria de más. */
    compartido: boolean;
}

const PENALIZACION: Record<ModoReparto, number> = { entero: 0, "expertos-disco": 8, repartido: 12, ninguno: 999 };
/** A igualdad, mejor lo que ya está instalado que otra descarga. */
const BONO_INSTALADO = 8;
const BONO_COMPARTIDO = 10;

/**
 * Un modelo para cada entidad SIN prometer la misma memoria dos veces: las que comparten modelo lo
 * cargan una sola vez. El orden de `entidades` es la prioridad (Astraura primero). PURA.
 */
export function sugerirPorEntidad(entidades: readonly EntidadIA[], catalogo: readonly RequisitosModelo[], nodos: readonly NodoReparto[]): SugerenciaEntidad[] {
    const reservado: Record<string, number> = {};
    const cargados: { modeloId: string; plan: PlanReparto }[] = [];
    const candidatos = catalogo.filter(
        (m) => m.capacidades.includes("texto") && m.clase !== "servidor" && m.estado !== "experimental" && (esGguf(m) || m.runtime === "bitnet-cpp") && m.disco.gb !== null,
    );
    return entidades.map((entidad) => {
        let mejorOpcion: { m: RequisitosModelo; plan: PlanReparto; compartido: boolean; nota: number } | null = null;
        for (const m of candidatos) {
            const ya = cargados.find((c) => {
                if (c.modeloId !== m.id || (c.plan.tokSEstimado ?? 0) < TOK_S_POR_PAPEL[entidad.papel]) return false;
                return c.plan.partes.every((p) => nodos.some((n) => n.id === p.nodoId && nodoPermitido(n, entidad.ambito, entidad.grupoId)));
            });
            const plan = ya?.plan ?? planificarReparto(m, nodos, { ambito: entidad.ambito, grupoId: entidad.grupoId, reservado, tokSMinimo: TOK_S_POR_PAPEL[entidad.papel] });
            if (plan.modo === "ninguno") continue;
            const nota =
                Math.log2(1 + potenciaB(m)) * 10 + bonoBits(m.bits) + (m.estado === "recomendado" ? 4 : 0) - PENALIZACION[plan.modo] + (plan.descargaGb === 0 ? BONO_INSTALADO : 0) + (ya ? BONO_COMPARTIDO : 0);
            if (!mejorOpcion || nota > mejorOpcion.nota || (nota === mejorOpcion.nota && m.id < mejorOpcion.m.id)) mejorOpcion = { m, plan, compartido: !!ya, nota };
        }
        if (!mejorOpcion) {
            return {
                entidad, modelo: null, compartido: false,
                plan: { modo: "ninguno" as const, modeloId: "", partes: [], descargaGb: 0, descartados: [], motivo: "Ningún modelo local va bien aquí ahora: seguirá con las fuentes gratuitas de siempre." },
            };
        }
        const { m, plan, compartido } = mejorOpcion;
        if (!compartido) {
            cargados.push({ modeloId: m.id, plan });
            for (const p of plan.partes) {
                const nodo = nodos.find((n) => n.id === p.nodoId);
                // Magnitude se ajusta a la memoria que haya: se le reserva toda la que presta el nodo.
                reservado[p.nodoId] = plan.modo === "expertos-disco" && nodo ? nodo.memoriaGb : (reservado[p.nodoId] ?? 0) + p.gb * FACTOR_CARGA + EXTRA_LLAMA_GB;
            }
        }
        return { entidad, modelo: m, plan, compartido };
    });
}

/* ───────────────────────────── capas ligeras ───────────────────────────── */

export interface CapaLigera {
    capa: "reflejo" | "palabra" | "razon";
    /** Qué hace, en una frase corta. */
    para: string;
    modelo: RequisitosModelo;
    instalado: boolean;
}

const CAPAS_LIGERAS: readonly { capa: CapaLigera["capa"]; para: string; vale: RegExp }[] = [
    { capa: "reflejo", para: "elige la herramienta", vale: /^needle/ },
    { capa: "palabra", para: "contesta lo sencillo", vale: /^ternary-bonsai-(1\.7|4)b$/ },
    { capa: "razon", para: "piensa un poco más", vale: /^(bitnet-b1\.58-2b-4t|ternary-bonsai-8b)$/ },
];

/**
 * Los modelos muy pequeños que cada nodo puede tener siempre a mano, según su memoria: Needle, Bonsai y BitNet. Cada
 * capa coge lo que ya está instalado y, si no, lo mayor que cabe en lo que queda. PURA.
 */
export function capasLigeras(n: NodoReparto, catalogo: readonly RequisitosModelo[]): CapaLigera[] {
    let libre = n.memoriaGb;
    return CAPAS_LIGERAS.flatMap(({ capa, para, vale }) => {
        const opciones = catalogo
            .filter((m) => vale.test(m.id) && m.disco.gb !== null && (n.modelos.includes(m.id) || m.disco.gb * FACTOR_CARGA + EXTRA_LLAMA_GB <= libre))
            .sort((a, b) => Number(n.modelos.includes(b.id)) - Number(n.modelos.includes(a.id)) || potenciaB(b) - potenciaB(a));
        const modelo = opciones[0];
        if (!modelo) return [];
        const instalado = n.modelos.includes(modelo.id);
        libre -= (modelo.disco.gb as number) * FACTOR_CARGA + EXTRA_LLAMA_GB;
        return [{ capa, para, modelo, instalado }];
    });
}
