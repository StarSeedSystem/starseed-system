/**
 * Control directo de Astraura (Freefall) · destinos y permisos por función.
 * ═══════════════════════════════════════════════════════════════════════════
 * Módulo PURO (sin red, sin DOM, sin `any`): lista de destinos, permisos por función
 * y elección de medio (misma lógica multiantena del control remoto).
 *
 * Contrato: `architecture/control-directo-freefall-1217.md` §7 y §139-163.
 */

import { Nivel, NIVELES, rangoNivel, capacidadesDeNivel } from "@/lib/control-remoto/niveles";
import { MedioElegido, MEDIOS_ELEGIBLES, planOrdenes, type ContextoMedio } from "@/lib/control-remoto/medio";

// ── Tipos de destino ────────────────────────────────────────────────────────────────────────

export type TipoDestino = "esta-neurona" | "neurona-cuenta" | "nodo-publico" | "nodo-privado" | "servidor-publico" | "servidor-privado";

export interface DestinoBase {
    id: string;
    nombre: string;
    tipo: TipoDestino;
    /** Color público de la neurona/nodo/servidor (#rrggbb en minúsculas). */
    color?: string;
    /** Si está disponible ahora para control directo. */
    disponible: boolean;
    /** Por qué no está disponible (si `disponible === false`). */
    motivoNo?: string;
}

export interface NeuronaCuenta extends DestinoBase {
    tipo: "neurona-cuenta";
    /** Nivel máximo que el dueño concede a esta neurona (fase 1: "ver" | "controlar"). */
    nivelMaximo: Nivel;
    /** Capacidad actual (qué acciones permite el nivel concedido). */
    capacidades: string[];
}

export interface NodoPublico extends DestinoBase {
    tipo: "nodo-publico";
    /** Un nodo público solo presta cómputo dentro de un contenedor aislado. */
    soloContenedor: true;
    /** Qué funciones presta (subconjunto de permisos). */
    funciones: PermisoFuncion[];
}

export interface NodoPrivado extends DestinoBase {
    tipo: "nodo-privado";
    /** ID escrito a mano (no sale de una lista). */
    idManual: true;
    /** Nivel concedido por el dueño del nodo. */
    nivel: Nivel;
}

export interface ServidorPublico extends DestinoBase {
    tipo: "servidor-publico";
    /** Proveedor externo (OpenRouter, NIM, etc.). */
    proveedor: string;
    /** Modelo o capacidad que ofrece. */
    modelo: string;
}

export interface ServidorPrivado extends DestinoBase {
    tipo: "servidor-privado";
    /** ID escrito a mano. */
    idManual: true;
    /** Qué permite (subconjunto de permisos). */
    permisos: PermisoFuncion[];
}

export interface EstaNeurona extends DestinoBase {
    tipo: "esta-neurona";
    /** Siempre disponible, nivel "administrar" efectivo. */
    nivelMaximo: "administrar";
    capacidades: string[];
}

export type Destino =
    | EstaNeurona
    | NeuronaCuenta
    | NodoPublico
    | NodoPrivado
    | ServidorPublico
    | ServidorPrivado;

// ── Permisos por función (reutiliza niveles del control remoto) ────────────────────────────

export type PermisoFuncion = "ver" | "guiar" | "actuar" | "terminal" | "ajustes";

export const PERMISOS: readonly PermisoFuncion[] = ["ver", "guiar", "actuar", "terminal", "ajustes"];

/** Mapea un permiso de función al nivel de control remoto correspondiente. */
export function permisoANivel(p: PermisoFuncion): Nivel {
    switch (p) {
        case "ver":
            return "ver";
        case "guiar":
            return "controlar"; // guiar = señalar sin actuar → nivel "controlar" pero solo lectura visual
        case "actuar":
            return "controlar";
        case "terminal":
            return "modificar";
        case "ajustes":
            return "administrar";
    }
}

/** Verifica si un nivel concede un permiso. */
export function nivelConcedePermiso(nivel: Nivel, permiso: PermisoFuncion): boolean {
    return rangoNivel(nivel) <= rangoNivel(permisoANivel(permiso));
}

/** Qué permisos concede un nivel. */
export function permisosDeNivel(nivel: Nivel): PermisoFuncion[] {
    return PERMISOS.filter((p) => nivelConcedePermiso(nivel, p));
}

/** El permiso efectivo es el menor entre el concedido y el máximo del destino. */
export function permisoEfectivo(concedido: PermisoFuncion, maximoDestino: PermisoFuncion): PermisoFuncion {
    const a = PERMISOS.indexOf(concedido);
    const b = PERMISOS.indexOf(maximoDestino);
    return PERMISOS[a <= b ? a : b];
}

// ── Medio de transporte (misma lógica multiantena del control remoto) ──────────────────────

export const MEDIOS_CONTROL_DIRECTO = [...MEDIOS_ELEGIBLES] as const;
export type MedioControlDirecto = (typeof MEDIOS_CONTROL_DIRECTO)[number];

/** Contexto para elegir el medio (reutiliza ContextoMedio del control remoto). */
export type ContextoMedioControlDirecto = ContextoMedio;

/** Plan de órdenes para un medio elegido. */
export type PlanOrdenesControlDirecto = ReturnType<typeof planOrdenes>;

/** Elige el medio más directo automáticamente (el primero disponible en orden de preferencia). */
export function medioAutomatico(ctx: ContextoMedioControlDirecto): MedioControlDirecto {
    for (const m of MEDIOS_CONTROL_DIRECTO) {
        if (m === "auto") continue;
        const plan = planOrdenes(m, ctx);
        if (plan.porNodo || plan.pasos.length > 0) return m;
    }
    return "auto";
}

/** Verifica si un medio elegido está disponible en el contexto actual. */
export function medioDisponible(medio: MedioControlDirecto, ctx: ContextoMedioControlDirecto): boolean {
    if (medio === "auto") return true;
    const plan = planOrdenes(medio, ctx);
    return plan.porNodo || plan.pasos.length > 0;
}

/** Obtiene el plan de órdenes para un medio. */
export function planDeOrdenes(medio: MedioControlDirecto, ctx: ContextoMedioControlDirecto): PlanOrdenesControlDirecto {
    return planOrdenes(medio, ctx);
}

// ── Construcción de la lista de destinos ───────────────────────────────────────────────────

export interface ContextoDestinos {
    /** Neuronas de la cuenta (vienen del estado vivo). */
    neuronasCuenta: Array<{ id: string; nombre: string; color?: string; nivelMaximo: Nivel; disponible: boolean; motivoNo?: string }>;
    /** Nodos públicos visibles (vienen de la malla). */
    nodosPublicos: Array<{ id: string; nombre: string; color?: string; funciones: PermisoFuncion[]; disponible: boolean; motivoNo?: string }>;
    /** Nodos privados configurados (escritos a mano). */
    nodosPrivados: Array<{ id: string; nombre: string; color?: string; nivel: Nivel; disponible: boolean; motivoNo?: string }>;
    /** Servidores públicos visibles. */
    servidoresPublicos: Array<{ id: string; nombre: string; proveedor: string; modelo: string; disponible: boolean; motivoNo?: string }>;
    /** Servidores privados configurados. */
    servidoresPrivados: Array<{ id: string; nombre: string; permisos: PermisoFuncion[]; disponible: boolean; motivoNo?: string }>;
}

/** Construye la lista completa de destinos a partir del contexto vivo. */
export function construirDestinos(ctx: ContextoDestinos): Destino[] {
    const destinos: Destino[] = [];

    // Esta neurona (siempre primero)
    destinos.push({
        id: "esta-neurona",
        nombre: "Esta neurona",
        tipo: "esta-neurona",
        disponible: true,
        nivelMaximo: "administrar",
        capacidades: capacidadesDeNivel("administrar"),
    });

    // Neuronas de la cuenta
    for (const n of ctx.neuronasCuenta) {
        const capacidades = capacidadesDeNivel(n.nivelMaximo);
        destinos.push({
            id: n.id,
            nombre: n.nombre,
            tipo: "neurona-cuenta",
            color: n.color,
            disponible: n.disponible,
            motivoNo: n.motivoNo,
            nivelMaximo: n.nivelMaximo,
            capacidades,
        });
    }

    // Nodos públicos
    for (const n of ctx.nodosPublicos) {
        destinos.push({
            id: n.id,
            nombre: n.nombre,
            tipo: "nodo-publico",
            color: n.color,
            disponible: n.disponible,
            motivoNo: n.motivoNo,
            soloContenedor: true,
            funciones: n.funciones,
        });
    }

    // Nodos privados
    for (const n of ctx.nodosPrivados) {
        destinos.push({
            id: n.id,
            nombre: n.nombre,
            tipo: "nodo-privado",
            color: n.color,
            disponible: n.disponible,
            motivoNo: n.motivoNo,
            idManual: true,
            nivel: n.nivel,
        });
    }

    // Servidores públicos
    for (const s of ctx.servidoresPublicos) {
        destinos.push({
            id: s.id,
            nombre: s.nombre,
            tipo: "servidor-publico",
            disponible: s.disponible,
            motivoNo: s.motivoNo,
            proveedor: s.proveedor,
            modelo: s.modelo,
        });
    }

    // Servidores privados
    for (const s of ctx.servidoresPrivados) {
        destinos.push({
            id: s.id,
            nombre: s.nombre,
            tipo: "servidor-privado",
            disponible: s.disponible,
            motivoNo: s.motivoNo,
            idManual: true,
            permisos: s.permisos,
        });
    }

    return destinos;
}

/** Filtra destinos por tipo. */
export function destinosPorTipo(destinos: Destino[], tipo: TipoDestino): Destino[] {
    return destinos.filter((d) => d.tipo === tipo);
}

/** Solo destinos disponibles. */
export function destinosDisponibles(destinos: Destino[]): Destino[] {
    return destinos.filter((d) => d.disponible);
}

/** Busca un destino por ID. */
export function destinoPorId(destinos: Destino[], id: string): Destino | undefined {
    return destinos.find((d) => d.id === id);
}

// ── Permisos efectivos sobre un destino ────────────────────────────────────────────────────

export interface PermisosDestino {
    destinoId: string;
    /** Permiso base concedido por el dueño (el que se negoció). */
    concedido: PermisoFuncion;
    /** Permiso máximo que el destino permite (según su tipo y configuración). */
    maximo: PermisoFuncion;
    /** Permiso efectivo (el menor de los dos). */
    efectivo: PermisoFuncion;
    /** Qué acciones del control remoto permite el permiso efectivo. */
    accionesPermitidas: string[];
    /** Qué funciones de control directo permite. */
    funcionesPermitidas: PermisoFuncion[];
}

/** Calcula los permisos efectivos sobre un destino. */
export function calcularPermisosDestino(destino: Destino, concedido: PermisoFuncion): PermisosDestino {
    let maximo: PermisoFuncion;

    switch (destino.tipo) {
        case "esta-neurona":
            maximo = "ajustes";
            break;
        case "neurona-cuenta":
            maximo = permisoANivel(destino.nivelMaximo) as PermisoFuncion;
            break;
        case "nodo-publico":
            // Nodo público: solo lo que presta en su contenedor aislado
            maximo = destino.funciones.length > 0 ? destino.funciones[destino.funciones.length - 1] : "ver";
            break;
        case "nodo-privado":
            maximo = permisoANivel(destino.nivel) as PermisoFuncion;
            break;
        case "servidor-publico":
            // Servidor público: solo modelos, no control de equipo
            maximo = "ver";
            break;
        case "servidor-privado":
            maximo = destino.permisos.length > 0 ? destino.permisos[destino.permisos.length - 1] : "ver";
            break;
    }

    const efectivo = permisoEfectivo(concedido, maximo);
    const nivelEfectivo = permisoANivel(efectivo);
    const accionesPermitidas = capacidadesDeNivel(nivelEfectivo);
    const funcionesPermitidas = permisosDeNivel(nivelEfectivo);

    return {
        destinoId: destino.id,
        concedido,
        maximo,
        efectivo,
        accionesPermitidas,
        funcionesPermitidas,
    };
}

/** Verifica si un destino permite una función concreta con el permiso concedido. */
export function destinoPermiteFuncion(destino: Destino, concedido: PermisoFuncion, funcion: PermisoFuncion): boolean {
    const permisos = calcularPermisosDestino(destino, concedido);
    return permisos.funcionesPermitidas.includes(funcion);
}