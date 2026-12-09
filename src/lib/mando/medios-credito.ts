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

export interface PorTarea {
    tarea: string;
    ola: string;
    harness: string;
    modelo: string;
    creditos: number;
    resultado: "integrada" | "bloqueada" | "fallo" | "pendiente" | "desconocido";
}

export interface CatalogoHarness {
    harness: string;
    modelos: number;
}

export interface CreditosDetalle {
    usado: number;
    limite: number;
    restante: number;
    pct: number;
    reinicia: string;
    extra: number | null;
}

export interface DetalleCloudroom {
    creditos: CreditosDetalle | null;
    ritmoPorDia: number | null;
    diasRestantes: number | null;
    porTarea: PorTarea[];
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
    registro: Record<string, unknown>;
    progreso: Record<string, unknown>;
    ahora: number;
}

function esNumero(val: unknown): val is number {
    return typeof val === "number" && Number.isFinite(val);
}

function esString(val: unknown): val is string {
    return typeof val === "string";
}

function esObjeto(val: unknown): val is Record<string, unknown> {
    return val !== null && typeof val === "object" && !Array.isArray(val);
}

function esArray(val: unknown): val is unknown[] {
    return Array.isArray(val);
}

function obtenerVentanaPrincipal(ventanas: unknown): { usadoPct: number; reinicia: string | null; etiqueta: string } | null {
    if (!esArray(ventanas) || ventanas.length === 0) return null;
    const primera = ventanas[0];
    if (!esObjeto(primera)) return null;
    const usadoPct = esNumero(primera.usado_pct) ? primera.usado_pct : 0;
    const reinicia = esString(primera.reinicia) ? primera.reinicia : null;
    const etiqueta = esString(primera.etiqueta) ? primera.etiqueta : "";
    return { usadoPct, reinicia, etiqueta };
}

function parsearFecha(fecha: unknown): number | null {
    if (!esString(fecha)) return null;
    const ms = Date.parse(fecha);
    return Number.isFinite(ms) ? ms : null;
}

function calcularDiasRestantes(reiniciaMs: number, ahora: number): number | null {
    if (reiniciaMs <= ahora) return null;
    const diff = reiniciaMs - ahora;
    return Math.ceil(diff / 86_400_000);
}

function calcularRitmoPorDia(restante: number, diasRestantes: number | null): number | null {
    if (diasRestantes === null || diasRestantes <= 0 || restante <= 0) return null;
    return Math.floor(restante / diasRestantes);
}

function determinarResultado(estado: unknown): PorTarea["resultado"] {
    if (!esString(estado)) return "desconocido";
    const e = estado.toLowerCase();
    if (e === "commit" || e === "hecho") return "integrada";
    if (e === "bloqueada") return "bloqueada";
    if (e.startsWith("fallo")) return "fallo";
    if (e === "pendiente" || e === "reasignada") return "pendiente";
    return "desconocido";
}

function construirFilaMedio(id: string, datos: unknown): FilaMedio | null {
    if (!esObjeto(datos)) return null;
    const nombre = esString(datos.nombre) ? datos.nombre : id;
    const plan = esString(datos.plan) ? datos.plan : null;
    const ventana = obtenerVentanaPrincipal(datos.ventanas);
    const fuente = esString(datos.fuente) ? datos.fuente : "desconocida";
    const ok = datos.ok === true;
    const obsoleto = datos.obsoleto === true;

    if (!ventana) return null;

    let usadoPct = ventana.usadoPct;
    const extras = datos.extras;
    if (id === "cloudroom" && esObjeto(extras)) {
        const creditosObj = extras.creditos;
        if (esObjeto(creditosObj) && esNumero(creditosObj.pct)) {
            usadoPct = creditosObj.pct;
        }
    }

    return {
        id,
        nombre,
        plan,
        etiqueta: ventana.etiqueta,
        usadoPct,
        reinicia: ventana.reinicia,
        fuente,
        ok,
        obsoleto,
    };
}

function extraerCreditosCloudroom(extras: unknown): {
    creditos: CreditosDetalle | null;
    porTarea: PorTarea[];
    catalogo: CatalogoHarness[];
    ultimos7: number | null;
    antes7: number | null;
    fuente: string;
    ok: boolean;
    error: string | null;
} | null {
    if (!esObjeto(extras)) return null;

    const creditosObj = extras.creditos;
    if (!esObjeto(creditosObj)) return null;

    const usado = esNumero(creditosObj.usado) ? creditosObj.usado : 0;
    const limite = esNumero(creditosObj.limite) ? creditosObj.limite : 0;
    const restante = esNumero(creditosObj.restante) ? creditosObj.restante : Math.max(0, limite - usado);
    const pct = esNumero(creditosObj.pct) ? creditosObj.pct : (limite > 0 ? (usado / limite) * 100 : 0);
    const reiniciaStr = esString(creditosObj.reinicia) ? creditosObj.reinicia : "";
    const extra = esNumero(creditosObj.extra) ? creditosObj.extra : null;
    const ultimos7 = esNumero(creditosObj.ultimos7) ? creditosObj.ultimos7 : null;
    const antes7 = esNumero(creditosObj.antes7) ? creditosObj.antes7 : null;

    if (!reiniciaStr) return null;

    const reiniciaMs = parsearFecha(reiniciaStr);
    if (reiniciaMs === null) return null;

    const creditos: CreditosDetalle = {
        usado,
        limite,
        restante,
        pct,
        reinicia: reiniciaStr,
        extra,
    };

    return {
        creditos,
        porTarea: [],
        catalogo: [],
        ultimos7,
        antes7,
        fuente: "extras.creditos",
        ok: true,
        error: null,
    };
}

function extraerCreditosDeVentana(medidor: unknown): {
    creditos: CreditosDetalle | null;
    fuente: string;
} | null {
    if (!esObjeto(medidor)) return null;
    const ventanas = medidor.ventanas;
    if (!esArray(ventanas)) return null;

    for (const v of ventanas) {
        if (!esObjeto(v)) continue;
        const id = esString(v.id) ? v.id : "";
        if (id === "creditos_cloud" || id === "cloudroom_30d") {
            const usadoPct = esNumero(v.usado_pct) ? v.usado_pct : 0;
            const reinicia = esString(v.reinicia) ? v.reinicia : "";
            if (!reinicia) continue;
            const limite = 1000;
            const usado = Math.round((usadoPct / 100) * limite);
            const restante = Math.max(0, limite - usado);
            return {
                creditos: {
                    usado,
                    limite,
                    restante,
                    pct: usadoPct,
                    reinicia,
                    extra: null,
                },
                fuente: "estimado por hilos",
            };
        }
    }
    return null;
}

function construirPorTarea(
    porHilo: unknown,
    registro: Record<string, unknown>,
    progreso: Record<string, unknown>
): PorTarea[] {
    if (!esObjeto(porHilo)) return [];
    const resultado: PorTarea[] = [];

    for (const [hilo, datos] of Object.entries(porHilo)) {
        if (!esObjeto(datos)) continue;

        const creditos = esNumero(datos.creditos) ? datos.creditos : 0;
        const tarea = esString(datos.tarea) ? datos.tarea : "";
        const modelo = esString(datos.modelo) ? datos.modelo : "";
        const harness = esString(datos.harness) ? datos.harness : "";

        const reg = esObjeto(registro[hilo]) ? registro[hilo] : null;
        const ola = reg && esString(reg.ola) ? reg.ola : "";
        const harnessReg = reg && esString(reg.harness) ? reg.harness : harness;
        const modeloReg = reg && esString(reg.modelo) ? reg.modelo : modelo;

        const prog = tarea ? (esObjeto(progreso[tarea]) ? progreso[tarea] : null) : null;
        const resultadoEstado = prog ? determinarResultado(prog.estado) : "desconocido";

        resultado.push({
            tarea,
            ola,
            harness: harnessReg,
            modelo: modeloReg,
            creditos,
            resultado: resultadoEstado,
        });
    }

    return resultado;
}

function construirCatalogo(agentes: unknown): CatalogoHarness[] {
    if (!esArray(agentes)) return [];
    const resultado: CatalogoHarness[] = [];

    for (const a of agentes) {
        if (!esObjeto(a)) continue;
        const harness = esString(a.harness) ? a.harness : "";
        const modelos = esArray(a.modelos) ? a.modelos.length : 0;
        if (harness) {
            resultado.push({ harness, modelos });
        }
    }

    return resultado;
}

export function resumirMediosCredito(entrada: EntradaMediosCredito): MediosCredito {
    const { medidores, registro, progreso, ahora } = entrada;
    const medios: FilaMedio[] = [];
    let cloudroom: DetalleCloudroom | null = null;

    for (const [id, datos] of Object.entries(medidores)) {
        const fila = construirFilaMedio(id, datos);
        if (fila) medios.push(fila);
    }

    const cloudroomMedidor = medidores.cloudroom;
    if (esObjeto(cloudroomMedidor)) {
        const extras = cloudroomMedidor.extras;
        let detalle = extraerCreditosCloudroom(extras);

        if (!detalle) {
            const desdeVentana = extraerCreditosDeVentana(cloudroomMedidor);
            if (desdeVentana && desdeVentana.creditos) {
                const reiniciaMs = parsearFecha(desdeVentana.creditos.reinicia);
                const diasRestantes = reiniciaMs !== null ? calcularDiasRestantes(reiniciaMs, ahora) : null;
                const ritmoPorDia = reiniciaMs !== null
                    ? calcularRitmoPorDia(desdeVentana.creditos.restante, diasRestantes)
                    : null;

                cloudroom = {
                    creditos: desdeVentana.creditos,
                    ritmoPorDia,
                    diasRestantes,
                    porTarea: [],
                    catalogo: [],
                    ultimos7: null,
                    antes7: null,
                    fuente: desdeVentana.fuente,
                    ok: true,
                    error: null,
                };
            } else {
                cloudroom = {
                    creditos: null,
                    ritmoPorDia: null,
                    diasRestantes: null,
                    porTarea: [],
                    catalogo: [],
                    ultimos7: null,
                    antes7: null,
                    fuente: esString(cloudroomMedidor.fuente) ? cloudroomMedidor.fuente : "desconocida",
                    ok: false,
                    error: "Sin datos de créditos ni ventana válida",
                };
            }
        } else {
            const reiniciaMs = parsearFecha(detalle.creditos?.reinicia ?? "");
            const diasRestantes = reiniciaMs !== null ? calcularDiasRestantes(reiniciaMs, ahora) : null;
            const ritmoPorDia = reiniciaMs !== null && detalle.creditos
                ? calcularRitmoPorDia(detalle.creditos.restante, diasRestantes)
                : null;

            const porHilo = esObjeto(extras) && esObjeto(extras.creditos) && esObjeto((extras.creditos as Record<string, unknown>).por_hilo)
                ? (extras.creditos as Record<string, unknown>).por_hilo
                : {};
            const porTarea = construirPorTarea(porHilo, registro, progreso);

            const catalogo = esObjeto(extras) && esArray(extras.agentes)
                ? construirCatalogo(extras.agentes)
                : [];

            const fuenteMedidor = esString(cloudroomMedidor.fuente) ? cloudroomMedidor.fuente : "desconocida";
            cloudroom = {
                creditos: detalle.creditos,
                ritmoPorDia,
                diasRestantes,
                porTarea,
                catalogo,
                ultimos7: detalle.ultimos7,
                antes7: detalle.antes7,
                fuente: fuenteMedidor,
                ok: true,
                error: null,
            };
        }
    }

    return { medios, cloudroom };
}