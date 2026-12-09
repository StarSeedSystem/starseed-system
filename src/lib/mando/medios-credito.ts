// src/lib/mando/medios-credito.ts
// Módulo PURO: sin fs, sin fetch, sin React, sin Node.
// Recibe {medidores, registro, progreso} con formas DESCONOCIDAS (unknown) y devuelve un resumen tipado.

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

export interface DetalleCloudroom {
    creditos: {
        usado: number;
        limite: number;
        restante: number;
        pct: number;
        reinicia: string | null;
        extra: unknown;
    } | null;
    ritmoPorDia: number | null;
    diasRestantes: number | null;
    porTarea: {
        tarea: string;
        ola: string | null;
        harness: string | null;
        modelo: string | null;
        creditos: number;
        resultado: string;
    }[];
    catalogo: {
        harness: string;
        modelos: number;
    }[];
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

function esNumeroFinito(v: unknown): v is number {
    return typeof v === "number" && Number.isFinite(v);
}

function esString(v: unknown): v is string {
    return typeof v === "string";
}

function esObjeto(v: unknown): v is Record<string, unknown> {
    return v !== null && typeof v === "object" && !Array.isArray(v);
}

function aNumero(v: unknown, def = 0): number {
    return esNumeroFinito(v) ? v : def;
}

function aString(v: unknown, def = ""): string {
    return esString(v) ? v : def;
}

function aFechaMs(v: unknown): number | null {
    if (!esString(v)) return null;
    const ms = Date.parse(v);
    return Number.isFinite(ms) ? ms : null;
}

function diasHasta(ms: number, ahora: number): number | null {
    if (ms <= ahora) return 0;
    const diff = ms - ahora;
    return Math.ceil(diff / 86_400_000);
}

function calcRitmoPorDia(restante: number, reiniciaMs: number | null, ahora: number): number | null {
    if (restante <= 0 || reiniciaMs === null) return null;
    const dias = diasHasta(reiniciaMs, ahora);
    if (dias === null || dias <= 0) return null;
    return Math.floor(restante / dias);
}

export function construirResumenMedios(
    medidores: Record<string, unknown>,
    registro: Record<string, unknown>,
    progreso: Record<string, unknown>,
    ahora: number = Date.now()
): MediosCredito {
    const medios: FilaMedio[] = [];
    let cloudroomDetalle: DetalleCloudroom | null = null;

    // Procesar cada medidor
    for (const [clave, valor] of Object.entries(medidores)) {
        if (!esObjeto(valor)) continue;
        const m = valor;

        const id = aString(m.id, clave);
        const nombre = aString(m.nombre, id);
        const plan = esString(m.plan) ? m.plan : null;
        const fuente = aString(m.fuente, "medidor");
        const ok = m.ok === true;
        const obsoleto = m.obsoleto === true;

        // Buscar primera ventana
        let usadoPct = 0;
        let reinicia: string | null = null;
        let etiqueta = id;

        if (Array.isArray(m.ventanas) && m.ventanas.length > 0) {
            const v0 = m.ventanas[0];
            if (esObjeto(v0)) {
                usadoPct = aNumero(v0.usado_pct);
                reinicia = esString(v0.reinicia) ? v0.reinicia : null;
                etiqueta = aString(v0.etiqueta, id);
            }
        }

        medios.push({ id, nombre, plan, etiqueta, usadoPct, reinicia, fuente, ok, obsoleto });

        // Si es cloudroom, procesar detalle
        if (id === "cloudroom") {
            cloudroomDetalle = procesarCloudroom(m, registro, progreso, ahora);
        }
    }

    // Asegurar que claude, codex, oracle estén si existen en medidores
    // (ya se procesaron en el bucle arriba)

    return { medios, cloudroom: cloudroomDetalle };
}

function procesarCloudroom(
    medidor: Record<string, unknown>,
    registro: Record<string, unknown>,
    progreso: Record<string, unknown>,
    ahora: number
): DetalleCloudroom {
    const extras = esObjeto(medidor.extras) ? medidor.extras : {};
    let creditos: DetalleCloudroom["creditos"] = null;
    let ritmoPorDia: number | null = null;
    let diasRestantes: number | null = null;
    let porTarea: DetalleCloudroom["porTarea"] = [];
    let catalogo: DetalleCloudroom["catalogo"] = [];
    let ultimos7: number | null = null;
    let antes7: number | null = null;
    let fuente = "sin datos";
    let ok = false;
    let error: string | null = null;

    // 1. Prioridad: extras.creditos (escrito por medidor Python)
    const extrasCreditos = esObjeto(extras.creditos) ? extras.creditos : null;

    if (extrasCreditos) {
        const usado = aNumero(extrasCreditos.usado);
        const limite = aNumero(extrasCreditos.limite);
        const restante = aNumero(extrasCreditos.restante, Math.max(0, limite - usado));
        const pct = limite > 0 ? Math.round((usado / limite) * 100) : 0;
        const reiniciaMs = aFechaMs(extrasCreditos.reinicia);
        const reinicia = reiniciaMs !== null ? new Date(reiniciaMs).toISOString() : null;
        const extra = extrasCreditos.extra ?? null;

        creditos = { usado, limite, restante, pct, reinicia, extra };
            ritmoPorDia = calcRitmoPorDia(restante, reiniciaMs, ahora);
        diasRestantes = reiniciaMs !== null ? diasHasta(reiniciaMs, ahora) : null;
        ultimos7 = esNumeroFinito(extrasCreditos.ultimos7) ? extrasCreditos.ultimos7 : null;
        antes7 = esNumeroFinito(extrasCreditos.antes7) ? extrasCreditos.antes7 : null;
        fuente = "medidor python";
        ok = true;
    } else {
        // 2. Fallback: ventana creditos_cloud o cloudroom_30d
        let ventana: Record<string, unknown> | null = null;
        if (Array.isArray(medidor.ventanas)) {
            for (const v of medidor.ventanas) {
                if (esObjeto(v)) {
                    const id = aString(v.id);
                    if (id === "creditos_cloud" || id === "cloudroom_30d") {
                        ventana = v;
                        break;
                    }
                }
            }
        }

        if (ventana) {
            const usadoPct = aNumero(ventana.usado_pct);
            const reinicia = esString(ventana.reinicia) ? ventana.reinicia : null;
            const reiniciaMs = aFechaMs(reinicia);
            // Estimamos: asumimos límite 1000 si no hay dato
            const limite = 1000;
            const usado = Math.round((usadoPct / 100) * limite);
            const restante = Math.max(0, limite - usado);

            creditos = { usado, limite, restante, pct: usadoPct, reinicia, extra: null };
        ritmoPorDia = calcRitmoPorDia(restante, reiniciaMs, ahora);
            diasRestantes = reiniciaMs !== null ? diasHasta(reiniciaMs, ahora) : null;
            fuente = "estimado por hilos";
            ok = false;
        } else {
            error = "Sin ventana de créditos Cloudroom ni extras.creditos";
        }
    }

    // 3. porTarea: cruzar extras.creditos.por_hilo con registro y progreso
    const porHilo = Array.isArray(extrasCreditos?.por_hilo) ? extrasCreditos.por_hilo : [];
    for (const h of porHilo) {
        if (!esObjeto(h)) continue;
        const hilo = aString(h.hilo);
        const tarea = aString(h.tarea);
        const creditosHilo = aNumero(h.creditos);

        // Buscar en registro por hilo
        let ola: string | null = null;
        let harness: string | null = null;
        let modelo: string | null = null;

        for (const [, reg] of Object.entries(registro)) {
            if (esObjeto(reg)) {
                if (aString(reg.hilo) === hilo || aString(reg.thread_id) === hilo) {
                    ola = esString(reg.ola) ? reg.ola : null;
                    harness = esString(reg.harness) ? reg.harness : null;
                    modelo = esString(reg.modelo) ? reg.modelo : null;
                    break;
                }
            }
        }

        // Buscar resultado en progreso por tarea
        let resultado = "desconocido";
        const prog = progreso[tarea];
        if (esObjeto(prog)) {
            const estado = aString(prog.estado);
            if (estado === "commit" || estado === "hecho") resultado = "integrada";
            else if (estado === "bloqueada") resultado = "bloqueada";
            else if (estado.startsWith("fallo")) resultado = "fallo";
            else if (estado === "pendiente" || estado === "reasignada") resultado = "pendiente";
            else resultado = estado || "desconocido";
        }

        porTarea.push({ tarea, ola, harness, modelo, creditos: creditosHilo, resultado });
    }

    // 4. catalogo: de extras.agentes
    const agentes = Array.isArray(extras.agentes) ? extras.agentes : [];
    for (const a of agentes) {
        if (!esObjeto(a)) continue;
        const harness = aString(a.harness);
        const modelos = Array.isArray(a.modelos) ? a.modelos.length : 0;
        if (harness) catalogo.push({ harness, modelos });
    }

    return {
        creditos,
        ritmoPorDia,
        diasRestantes,
        porTarea,
        catalogo,
        ultimos7,
        antes7,
        fuente,
        ok,
        error,
    };
}
