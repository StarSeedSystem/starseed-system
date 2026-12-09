export interface FilaMedio {
    id: string;
    nombre: string;
    plan: string | null;
    etiqueta: string;
    usadoPct: number;
    reinicia: string | undefined;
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
        extra: number | null;
    } | null;
    ritmoPorDia: number | null;
    diasRestantes: number | null;
    porTarea: { tarea: string; ola: string | null; harness: string | null; modelo: string | null; creditos: number; resultado: string }[];
    catalogo: { harness: string; modelos: number }[];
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

function esNumero(valor: unknown): number | null {
    return typeof valor === "number" && Number.isFinite(valor) ? valor : null;
}

function esString(valor: unknown): string | null {
    return typeof valor === "string" && valor.trim() ? valor.trim() : null;
}

function esBooleano(valor: unknown): boolean | null {
    return typeof valor === "boolean" ? valor : null;
}

function parseFecha(valor: unknown): number | null {
    const s = esString(valor);
    if (!s) return null;
    const ms = Date.parse(s);
    return Number.isFinite(ms) ? ms : null;
}

function extraerVentanaCreditos(medidor: Record<string, unknown>): { usado: number; limite: number; restante: number; pct: number; reinicia: string | null; extra: number | null } | null {
    const extras = medidor.extras as Record<string, unknown> | undefined;
    if (extras?.creditos) {
        const c = extras.creditos as Record<string, unknown>;
        const usado = esNumero(c.usado) ?? 0;
        const limite = esNumero(c.limite) ?? 0;
        const restante = esNumero(c.restante) ?? Math.max(0, limite - usado);
        const pct = limite > 0 ? Math.round((usado / limite) * 100) : 0;
        const reinicia = esString(c.reinicia);
        const extra = esNumero(c.extra);
        return { usado, limite, restante, pct, reinicia, extra };
    }
    const ventanas = medidor.ventanas as unknown[] | undefined;
    if (Array.isArray(ventanas)) {
        for (const v of ventanas) {
            if (!v || typeof v !== "object") continue;
            const vv = v as Record<string, unknown>;
            if (vv.id === "creditos_cloud" || vv.id === "cloudroom_30d") {
                const usadoPct = esNumero(vv.usado_pct) ?? 0;
                const reinicia = esString(vv.reinicia);
                const limite = 1000;
                const usado = Math.round((usadoPct / 100) * limite);
                const restante = Math.max(0, limite - usado);
                return { usado, limite, restante, pct: usadoPct, reinicia, extra: null };
            }
        }
    }
    return null;
}

function extraerPorHilo(extras: Record<string, unknown> | undefined): Array<{ hilo: string; creditos: number }> {
    if (!extras?.por_hilo || !Array.isArray(extras.por_hilo)) return [];
    const salida: Array<{ hilo: string; creditos: number }> = [];
    for (const item of extras.por_hilo) {
        if (!item || typeof item !== "object") continue;
        const i = item as Record<string, unknown>;
        const hilo = esString(i.hilo);
        const creditos = esNumero(i.creditos);
        if (hilo && creditos !== null) salida.push({ hilo, creditos });
    }
    return salida;
}

function extraerAgentes(extras: Record<string, unknown> | undefined): Array<{ harness: string; modelos: number }> {
    if (!extras?.agentes || !Array.isArray(extras.agentes)) return [];
    const salida: Array<{ harness: string; modelos: number }> = [];
    for (const item of extras.agentes) {
        if (!item || typeof item !== "object") continue;
        const i = item as Record<string, unknown>;
        const harness = esString(i.harness);
        const modelos = Array.isArray(i.modelos) ? i.modelos.filter((m): m is string => typeof m === "string").length : 0;
        if (harness) salida.push({ harness, modelos });
    }
    return salida;
}

function extraerUltimos7Antes7(extras: Record<string, unknown> | undefined): { ultimos7: number | null; antes7: number | null } {
    const ultimos7 = esNumero(extras?.ultimos7);
    const antes7 = esNumero(extras?.antes7);
    return { ultimos7, antes7 };
}

function cruzarPorTarea(
    porHilo: Array<{ hilo: string; creditos: number }>,
    registro: unknown,
    progreso: Readonly<Record<string, { estado?: unknown } | undefined>>,
): { tarea: string; ola: string | null; harness: string | null; modelo: string | null; creditos: number; resultado: string }[] {
    const mapaRegistro = new Map<string, { tarea?: string; ola?: string; harness?: string; modelo?: string }>();
        if (Array.isArray(registro)) {
        for (const item of registro) {
            if (!item || typeof item !== "object") continue;
            const r = item as Record<string, unknown>;
            const hilo = esString(r.hilo);
            if (!hilo) continue;
            mapaRegistro.set(hilo, {
                tarea: esString(r.tarea) ?? undefined,
                ola: esString(r.ola) ?? undefined,
                harness: esString(r.harness) ?? undefined,
                modelo: esString(r.modelo) ?? undefined,
            });
        }
    } else if (registro && typeof registro === "object" && Array.isArray((registro as { hilos?: unknown[] }).hilos)) {
        for (const item of (registro as { hilos: unknown[] }).hilos) {
            if (!item || typeof item !== "object") continue;
            const r = item as Record<string, unknown>;
            const hilo = esString(r.hilo);
            if (!hilo) continue;
            mapaRegistro.set(hilo, {
                tarea: esString(r.tarea) ?? undefined,
                ola: esString(r.ola) ?? undefined,
                harness: esString(r.harness) ?? undefined,
                modelo: esString(r.modelo) ?? undefined,
            });
        }
    }

    const salida: { tarea: string; ola: string | null; harness: string | null; modelo: string | null; creditos: number; resultado: string }[] = [];
    for (const { hilo, creditos } of porHilo) {
        const reg = mapaRegistro.get(hilo);
        const tarea = reg?.tarea ?? "";
        const estado = tarea ? String(progreso[tarea]?.estado ?? "") : "";
        let resultado = "desconocido";
        if (estado === "commit" || estado === "hecho") resultado = "integrada";
        else if (estado === "bloqueada") resultado = "bloqueada";
        else if (/^fallo/.test(estado)) resultado = "fallo";
        else if (estado === "pendiente" || estado === "reasignada" || estado === "en_curso") resultado = "pendiente";
        salida.push({
            tarea,
            ola: reg?.ola ?? null,
            harness: reg?.harness ?? null,
            modelo: reg?.modelo ?? null,
            creditos,
            resultado,
        });
    }
    return salida;
}

function calcularRitmoYDias(creditos: { restante: number; reinicia: string | null } | null, ahora: number): { ritmoPorDia: number | null; diasRestantes: number | null } {
    if (!creditos || creditos.restante <= 0) return { ritmoPorDia: null, diasRestantes: null };
    const reiniciaMs = creditos.reinicia ? Date.parse(creditos.reinicia) : NaN;
    if (!Number.isFinite(reiniciaMs) || reiniciaMs <= ahora) return { ritmoPorDia: null, diasRestantes: null };
    const dias = Math.ceil((reiniciaMs - ahora) / 86_400_000);
    const ritmo = Math.floor(creditos.restante / Math.max(1, dias));
    return { ritmoPorDia: ritmo, diasRestantes: dias };
}

export function construirMediosCredito(
    medidores: Record<string, unknown>,
    registro: unknown,
    progreso: Readonly<Record<string, { estado?: unknown } | undefined>>,
    ahora: number = Date.now(),
): MediosCredito {
    const medios: FilaMedio[] = [];
    const ordenPreferido = ["claude", "codex", "oracle", "cloudroom"];

    for (const id of ordenPreferido) {
        const medidor = medidores[id];
        if (!medidor || typeof medidor !== "object" || Array.isArray(medidor)) continue;
        const m = medidor as Record<string, unknown>;
        const nombre = esString(m.nombre) ?? id;
        const plan = esString(m.plan);
        const ventanas = Array.isArray(m.ventanas) ? m.ventanas : [];
        const v0 = ventanas[0];
        let etiqueta = "";
        let usadoPct = 0;
        let reinicia: string | undefined;
        if (v0 && typeof v0 === "object") {
            const vv = v0 as Record<string, unknown>;
            etiqueta = esString(vv.etiqueta) ?? esString(vv.id) ?? "";
            usadoPct = esNumero(vv.usado_pct) ?? 0;
            reinicia = esString(vv.reinicia) ?? undefined;
        }
        const fuente = esString(m.fuente) ?? "medidor";
        const ok = esBooleano(m.ok) ?? true;
        const obsoleto = esBooleano(m.obsoleto) ?? false;
        medios.push({ id, nombre, plan, etiqueta, usadoPct, reinicia, fuente, ok, obsoleto });
    }

    for (const [id, medidor] of Object.entries(medidores)) {
        if (ordenPreferido.includes(id)) continue;
        if (!medidor || typeof medidor !== "object" || Array.isArray(medidor)) continue;
        const m = medidor as Record<string, unknown>;
        const nombre = esString(m.nombre) ?? id;
        const plan = esString(m.plan);
        const ventanas = Array.isArray(m.ventanas) ? m.ventanas : [];
        const v0 = ventanas[0];
        let etiqueta = "";
        let usadoPct = 0;
        let reinicia: string | undefined;
        if (v0 && typeof v0 === "object") {
            const vv = v0 as Record<string, unknown>;
            etiqueta = esString(vv.etiqueta) ?? esString(vv.id) ?? "";
            usadoPct = esNumero(vv.usado_pct) ?? 0;
            reinicia = esString(vv.reinicia) ?? undefined;
        }
        const fuente = esString(m.fuente) ?? "medidor";
        const ok = esBooleano(m.ok) ?? true;
        const obsoleto = esBooleano(m.obsoleto) ?? false;
        medios.push({ id, nombre, plan, etiqueta, usadoPct, reinicia, fuente, ok, obsoleto });
    }

    const medidorCloudroom = medidores.cloudroom as Record<string, unknown> | undefined;
    let cloudroom: DetalleCloudroom | null = null;

    if (medidorCloudroom) {
        const extras = medidorCloudroom.extras as Record<string, unknown> | undefined;
        const creditos = extraerVentanaCreditos(medidorCloudroom);
        const porHilo = extraerPorHilo(extras);
        const agentes = extraerAgentes(extras);
        const { ultimos7, antes7 } = extraerUltimos7Antes7(extras);
        const porTarea = cruzarPorTarea(porHilo, registro, progreso);
        const { ritmoPorDia, diasRestantes } = calcularRitmoYDias(creditos, ahora);
        const ok = creditos !== null;
        const error = creditos ? null : "sin datos de créditos de Cloudroom";
        const fuente = extras?.creditos ? "extras.creditos" : (creditos ? "ventana estimada" : "sin datos");

        cloudroom = {
            creditos: creditos ? { ...creditos, extra: creditos.extra ?? null } : null,
            ritmoPorDia,
            diasRestantes,
            porTarea,
            catalogo: agentes,
            ultimos7,
            antes7,
            fuente,
            ok,
            error,
        };
    }

    return { medios, cloudroom };
}