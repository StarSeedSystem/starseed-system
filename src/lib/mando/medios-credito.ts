// src/lib/mando/medios-credito.ts
// Módulo PURO: resumen de medios y créditos para Genesis (Cloudroom, Codex, Claude, Oracle)
// Sin fs, fetch, React, Node. Solo tipos y lógica pura.

export interface FilaMedio {
    id: string;
    nombre: string;
    plan: string | null;
    etiqueta: string;
    usadoPct: number;
    reinicia: string | null;
    fuente: string;
    ok: boolean;
    obsoleto: boolean;
}

export interface DetalleCreditoCloudroom {
    usado: number;
    limite: number;
    restante: number;
    pct: number;
    reinicia: string | null;
    extra: unknown;
}

export interface PorTareaItem {
    tarea: string;
    ola: string;
    harness: string;
    modelo: string;
    creditos: number;
    resultado: string;
}

export interface CatalogoHarness {
    harness: string;
    modelos: number;
}

export interface DetalleCloudroom {
    creditos: DetalleCreditoCloudroom | null;
    ritmoPorDia: number | null;
    diasRestantes: number | null;
    porTarea: PorTareaItem[];
    catalogo: CatalogoHarness[];
    ultimos7: number | null;
    antes7: number | null;
    fuente: string;
    ok: boolean;
    error: string | null;
}

export interface MediosCredito {
    medios: FilaMedio[];
    cloudroom: DetalleCloudroom | null;
}

export interface EntradaMediosCredito {
    medidores: Record<string, unknown>;
    registro: unknown;
    progreso: unknown;
}

function esObjeto(valor: unknown): valor is Record<string, unknown> {
    return typeof valor === "object" && valor !== null;
}

function esArray(valor: unknown): valor is unknown[] {
    return Array.isArray(valor);
}

function obtenerString(obj: Record<string, unknown>, clave: string): string | null {
    const v = obj[clave];
    return typeof v === "string" ? v : null;
}

function obtenerNumero(obj: Record<string, unknown>, clave: string): number | null {
    const v = obj[clave];
    return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function obtenerBooleano(obj: Record<string, unknown>, clave: string): boolean | null {
    const v = obj[clave];
    return typeof v === "boolean" ? v : null;
}

function parsearFecha(fechaStr: string | null): number | null {
    if (!fechaStr) return null;
    const ms = Date.parse(fechaStr);
    return Number.isFinite(ms) ? ms : null;
}

function calcularDiasRestantes(reiniciaStr: string | null, ahora: number): number | null {
    const reiniciaMs = parsearFecha(reiniciaStr);
    if (reiniciaMs === null || reiniciaMs <= ahora) return null;
    const diffMs = reiniciaMs - ahora;
    return Math.ceil(diffMs / 86_400_000);
}

function calcularRitmoPorDia(restante: number, diasRestantes: number | null): number | null {
    if (diasRestantes === null || diasRestantes <= 0 || restante <= 0) return null;
    return Math.floor(restante / diasRestantes);
}

function extraerFilaMedio(id: string, datos: unknown): FilaMedio | null {
    if (!esObjeto(datos)) return null;
    const ventanas = datos.ventanas;
    if (!esArray(ventanas) || ventanas.length === 0) return null;
    const primeraVentana = ventanas[0];
    if (!esObjeto(primeraVentana)) return null;

    const etiqueta = obtenerString(primeraVentana, "etiqueta") ?? id;
    const usadoPct = obtenerNumero(primeraVentana, "usado_pct") ?? 0;
    const reinicia = obtenerString(primeraVentana, "reinicia");
    const ok = obtenerBooleano(datos, "ok") ?? false;
    const obsoleto = obtenerBooleano(datos, "obsoleto") ?? false;
    const plan = obtenerString(datos, "plan");
    const fuente = obtenerString(datos, "fuente") ?? "medidor";

    return {
        id,
        nombre: obtenerString(datos, "nombre") ?? id,
        plan,
        etiqueta,
        usadoPct,
        reinicia,
        fuente,
        ok,
        obsoleto,
    };
}

function extraerDetalleCreditoCloudroom(extras: Record<string, unknown>): DetalleCreditoCloudroom | null {
    const creditos = extras.creditos;
    if (!esObjeto(creditos)) return null;

    const usado = obtenerNumero(creditos, "usado") ?? 0;
    const limite = obtenerNumero(creditos, "limite") ?? 0;
    const restante = obtenerNumero(creditos, "restante") ?? Math.max(0, limite - usado);
    const pct = limite > 0 ? Math.round((usado / limite) * 100) : 0;
    const reinicia = obtenerString(creditos, "reinicia");
    const extra = creditos.extra ?? null;

    return { usado, limite, restante, pct, reinicia, extra };
}

function extraerDetalleCreditoDeVentana(ventanas: unknown[]): DetalleCreditoCloudroom | null {
    for (const v of ventanas) {
        if (!esObjeto(v)) continue;
        const id = obtenerString(v, "id");
        if (id === "creditos_cloud" || id === "cloudroom_30d") {
            const usadoPct = obtenerNumero(v, "usado_pct") ?? 0;
            const reinicia = obtenerString(v, "reinicia");
            const limite = 1000;
            const usado = Math.round((usadoPct / 100) * limite);
            const restante = Math.max(0, limite - usado);
            return { usado, limite, restante, pct: usadoPct, reinicia, extra: null };
        }
    }
    return null;
}

function determinarResultado(progreso: unknown, hilo: string): string {
    if (!esObjeto(progreso)) return "desconocido";
    const entrada = progreso[hilo];
    if (!esObjeto(entrada)) return "desconocido";
    const estado = obtenerString(entrada, "estado");
    if (!estado) return "desconocido";
    if (estado === "commit" || estado === "hecho") return "integrada";
    if (estado === "bloqueada") return "bloqueada";
    if (estado.startsWith("fallo")) return "fallo";
    if (estado === "pendiente" || estado === "reasignada") return "pendiente";
    return "desconocido";
}

function extraerPorTarea(
    porHilo: unknown,
    registro: unknown,
    progreso: unknown
): PorTareaItem[] {
    if (!esObjeto(porHilo)) return [];
    const items: PorTareaItem[] = [];
    const ahora = Date.now();

    for (const [hilo, datos] of Object.entries(porHilo)) {
        if (!esObjeto(datos)) continue;

        const tarea = obtenerString(datos, "tarea") ?? "";
        const ola = obtenerString(datos, "ola") ?? "";
        const harness = obtenerString(datos, "harness") ?? "";
        const modelo = obtenerString(datos, "modelo") ?? "";
        const creditos = obtenerNumero(datos, "creditos") ?? 0;
        const resultado = determinarResultado(progreso, hilo);

        if (tarea) {
            items.push({ tarea, ola, harness, modelo, creditos, resultado });
        }
    }
    return items;
}

function extraerCatalogo(agentes: unknown): CatalogoHarness[] {
    if (!esArray(agentes)) return [];
    const catalogo: CatalogoHarness[] = [];
    for (const a of agentes) {
        if (!esObjeto(a)) continue;
        const harness = obtenerString(a, "harness");
        const modelos = a.modelos;
        if (harness && esArray(modelos)) {
            catalogo.push({ harness, modelos: modelos.length });
        }
    }
    return catalogo;
}

function extraerUltimos7Antes7(extras: Record<string, unknown>): { ultimos7: number | null; antes7: number | null } {
    // Buscar primero en extras.creditos (donde los escribe el medidor de Python)
    const creditos = extras.creditos;
    if (esObjeto(creditos)) {
        const ultimos7 = obtenerNumero(creditos, "ultimos7");
        const antes7 = obtenerNumero(creditos, "antes7");
        if (ultimos7 !== null || antes7 !== null) {
            return { ultimos7, antes7 };
        }
    }
    // Fallback: buscar directamente en extras
    const ultimos7 = obtenerNumero(extras, "ultimos7");
    const antes7 = obtenerNumero(extras, "antes7");
    return { ultimos7, antes7 };
}

export function resumirMediosCredito(entrada: EntradaMediosCredito): MediosCredito {
    const { medidores, registro, progreso } = entrada;
    const ahora = Date.now();
    const medios: FilaMedio[] = [];
    let cloudroomDetalle: DetalleCloudroom | null = null;

    // Procesar medidores
    for (const [id, datos] of Object.entries(medidores)) {
        const fila = extraerFilaMedio(id, datos);
        if (fila) {
            medios.push(fila);
        }
    }

    // Buscar cloudroom en medidores
    const cloudroomMedidor = medidores.cloudroom;
    if (esObjeto(cloudroomMedidor)) {
        const extras = cloudroomMedidor.extras;
        let creditos: DetalleCreditoCloudroom | null = null;
        let fuente = "medidor";

        if (esObjeto(extras)) {
            creditos = extraerDetalleCreditoCloudroom(extras);
            if (creditos) {
                fuente = "extras.creditos";
            } else {
                const ventanas = cloudroomMedidor.ventanas;
                if (esArray(ventanas)) {
                    creditos = extraerDetalleCreditoDeVentana(ventanas);
                    if (creditos) fuente = "estimado por hilos";
                }
            }
        }

        const { ultimos7, antes7 } = extraerUltimos7Antes7(esObjeto(extras) ? extras : {});
        const porHilo = esObjeto(extras) ? extras.por_hilo : undefined;
        const agentes = esObjeto(extras) ? extras.agentes : undefined;

        const porTarea = extraerPorTarea(porHilo, registro, progreso);
        const catalogo = extraerCatalogo(agentes);
        const diasRestantes = creditos ? calcularDiasRestantes(creditos.reinicia, ahora) : null;
        const ritmoPorDia = creditos ? calcularRitmoPorDia(creditos.restante, diasRestantes) : null;

        cloudroomDetalle = {
            creditos,
            ritmoPorDia,
            diasRestantes,
            porTarea,
            catalogo,
            ultimos7,
            antes7,
            fuente,
            ok: creditos !== null,
            error: creditos ? null : "Sin datos de créditos de Cloudroom",
        };
    }

    return { medios, cloudroom: cloudroomDetalle };
}