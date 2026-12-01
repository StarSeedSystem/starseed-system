export interface AccionAlex {
    id: string;
    titulo: string;
    por_que: string;
    urgencia: "alta" | "media" | "baja";
    comando?: string;
    enlace?: string;
    por_que_no_lo_hago_yo: string;
    detalle?: string;
    categoria?: string;
    como_hacerlo?: string;
    propuesta_id?: string;
    proyecto?: string;
    pieza?: string;
    modelo?: string;
    tomas?: number;
    fecha?: string;
    creditos_estimados?: number;
    motivo?: string;
    prompt?: string;
    aprobable?: boolean;
    rechazable?: boolean;
    /** ACC1126A: texto propio de los botones (p. ej. «Ya recargué» / «Retirar» en una recarga de pago). */
    etiqueta_aprobar?: string;
    etiqueta_rechazar?: string;
    comando_rechazar?: string;
    comando_higgsfield?: string;
    comando_telegram?: string;
}

export interface AccionesAlexData {
    generado: string;
    acciones: AccionAlex[];
}

export type EstadoPresupuestoHiggsfield = "ok" | "aviso" | "agotado";

export interface CuentaHiggsfieldVista {
    plan: string;
    creditosMes: number;
    saldo: number | null;
    gastoMes: number;
    porcentajeMes: number;
    aviso: boolean;
}

export interface GastoProyectoHiggsfield {
    proyecto: string;
    gasto: number;
    presupuesto: number | null;
}

export interface PropuestaHiggsfieldVista {
    id: string;
    propuestaId: string;
    proyecto: string;
    pieza: string;
    modelo: string;
    creditos: number;
    motivo: string;
    fotograma: string;
    etapa: string;
    fecha: string;
}

export interface EtapaPaqueteHiggsfield {
    proyecto: string;
    numero: string;
    nombre: string;
    estado: string;
    aprobadas: number;
}

export interface ModeloSugeridoHiggsfield {
    clave: string;
    modelo: string;
    costo: number;
    costoPorSegundo: number;
}

export interface PanelHiggsfieldVista {
    cuenta: CuentaHiggsfieldVista;
    gastos: GastoProyectoHiggsfield[];
    propuestas: PropuestaHiggsfieldVista[];
    etapas: EtapaPaqueteHiggsfield[];
    modelos: ModeloSugeridoHiggsfield[];
    actualizado: string | null;
}

const ORDEN_URGENCIA: Record<string, number> = {
    alta: 0,
    media: 1,
    baja: 2,
};

export function tieneAccionUtil(accion: AccionAlex): boolean {
    return Boolean(accion.enlace?.trim() || accion.comando?.trim());
}

export function ordenarYFiltrarAcciones(data: AccionesAlexData): {
    acciones: AccionAlex[];
    descartadas: number;
} {
    const conAccion = data.acciones.filter(tieneAccionUtil);
    const descartadas = data.acciones.length - conAccion.length;
    conAccion.sort((a, b) => {
        const ua = ORDEN_URGENCIA[a.urgencia] ?? 9;
        const ub = ORDEN_URGENCIA[b.urgencia] ?? 9;
        if (ua !== ub) return ua - ub;
        return a.id.localeCompare(b.id);
    });
    return { acciones: conAccion, descartadas };
}

function esObjeto(valor: unknown): valor is Record<string, unknown> {
    return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

function texto(valor: unknown): string {
    return typeof valor === "string" ? valor : "";
}

function numero(valor: unknown): number {
    const n = typeof valor === "number" ? valor : typeof valor === "string" ? Number(valor) : Number.NaN;
    return Number.isFinite(n) ? n : 0;
}

function numeroONulo(valor: unknown): number | null {
    if (valor === null || valor === undefined || valor === "") return null;
    const n = typeof valor === "number" ? valor : Number(valor);
    return Number.isFinite(n) ? n : null;
}

function lista(valor: unknown): unknown[] {
    return Array.isArray(valor) ? valor : [];
}

function nombreDeArchivo(ruta: string): string {
    const limpio = ruta.trim();
    if (!limpio) return "";
    const partes = limpio.split(/[\\/]/);
    return partes[partes.length - 1] || "";
}

/** Porcentaje del presupuesto con un decimal; sin tope, para que el 120 % se vea como 120 %. */
export function calcularPorcentaje(usado: number, limite: number): number {
    if (!Number.isFinite(usado) || !Number.isFinite(limite) || limite <= 0) return 0;
    return Math.round((usado / limite) * 1000) / 10;
}

/** Verde por debajo del 80 %, aviso entre el 80 % y el 100 %, agotado al llegar al tope. */
export function estadoPresupuesto(usado: number, limite: number): EstadoPresupuestoHiggsfield {
    if (!Number.isFinite(limite) || limite <= 0) return "ok";
    const porcentaje = (usado / limite) * 100;
    if (porcentaje >= 100) return "agotado";
    if (porcentaje >= 80) return "aviso";
    return "ok";
}

export function formatearCreditos(n: number): string {
    if (!Number.isFinite(n)) return "0";
    const redondeado = Math.round(n * 10) / 10;
    return Number.isInteger(redondeado) ? String(redondeado) : redondeado.toFixed(1);
}

function presupuestoDe(valor: unknown): number | null {
    if (typeof valor === "number") return Number.isFinite(valor) ? valor : null;
    if (esObjeto(valor)) return numeroONulo(valor.creditos);
    return null;
}

function mesDe(valor: unknown): string {
    return texto(valor).slice(0, 7);
}

export function formatearParaPanel(data: AccionesAlexData): {
    filas: Array<{
        id: string;
        titulo: string;
        por_que: string;
        urgencia: string;
        enlace?: string;
        comando?: string;
        por_que_no_lo_hago_yo: string;
    }>;
    total: number;
    descartadas: number;
} {
    const { acciones, descartadas } = ordenarYFiltrarAcciones(data);
    return {
        filas: acciones.map((a) => ({
            id: a.id,
            titulo: a.titulo,
            por_que: a.por_que,
            urgencia: a.urgencia,
            enlace: a.enlace?.trim() || undefined,
            comando: a.comando?.trim() || undefined,
            por_que_no_lo_hago_yo: a.por_que_no_lo_hago_yo,
        })),
        total: acciones.length,
        descartadas,
    };
}

/** Las propuestas de Higgsfield tal y como las publica la ruta del puente en `acciones`. */
export function propuestasDesdeAcciones(acciones: AccionAlex[]): PropuestaHiggsfieldVista[] {
    return acciones
        .filter((accion) => accion.categoria === "higgsfield" || accion.id.startsWith("higgsfield-"))
        .map((accion) => ({
            id: accion.id,
            propuestaId: accion.propuesta_id ?? accion.id.replace(/^higgsfield-/, ""),
            proyecto: accion.proyecto ?? "starseed",
            pieza: accion.pieza ?? "pieza visual",
            modelo: accion.modelo ?? "magi_2",
            creditos: accion.creditos_estimados ?? 0,
            motivo: accion.motivo ?? accion.por_que ?? "",
            fotograma: "",
            etapa: "",
            fecha: accion.fecha ?? "",
        }));
}

export function esPanelHiggsfieldVista(valor: unknown): valor is PanelHiggsfieldVista {
    return (
        esObjeto(valor) &&
        esObjeto(valor.cuenta) &&
        Array.isArray(valor.gastos) &&
        Array.isArray(valor.propuestas) &&
        Array.isArray(valor.etapas) &&
        Array.isArray(valor.modelos)
    );
}

/** Acepta la respuesta de `/api/mando/acciones`: usa el bloque ya normalizado o cae a las acciones. */
export function panelHiggsfieldDesdeRespuesta(cuerpo: unknown): PanelHiggsfieldVista {
    const raiz = esObjeto(cuerpo) ? cuerpo : {};
    if (esPanelHiggsfieldVista(raiz.higgsfield)) return raiz.higgsfield;
    const acciones = lista(raiz.acciones).filter(esObjeto).map((a) => a as unknown as AccionAlex);
    const base = normalizarPanelHiggsfield(esObjeto(raiz.higgsfield) ? raiz.higgsfield : {});
    if (base.propuestas.length > 0 || acciones.length === 0) return base;
    return { ...base, propuestas: propuestasDesdeAcciones(acciones) };
}

/**
 * Convierte los ficheros crudos de `~/.starseed/produccion/higgsfield` (cuenta, gastos,
 * propuestas, catálogo y paquetes) en la vista del panel. Es pura y no devuelve correos,
 * tokens ni rutas: solo lo que se pinta.
 */
export function normalizarPanelHiggsfield(crudo: unknown, ahora: Date = new Date()): PanelHiggsfieldVista {
    const raiz = esObjeto(crudo) ? (esObjeto(crudo.higgsfield) ? crudo.higgsfield : crudo) : {};
    const cuentaCruda = esObjeto(raiz.cuenta) ? raiz.cuenta : {};
    const creditosMes = numeroONulo(cuentaCruda.creditos_mes) ?? numeroONulo(cuentaCruda.creditosMes) ?? 1000;
    const saldo =
        numeroONulo(cuentaCruda.saldo) ??
        numeroONulo(cuentaCruda.creditos) ??
        numeroONulo(cuentaCruda.balance);

    const mes = `${ahora.getFullYear()}-${String(ahora.getMonth() + 1).padStart(2, "0")}`;
    const presupuestosCrudos = esObjeto(raiz.presupuestos)
        ? esObjeto(raiz.presupuestos.proyectos)
            ? raiz.presupuestos.proyectos
            : raiz.presupuestos
        : {};

    const gastosPorProyecto = new Map<string, number>();
    const gastosNormalizados = lista(raiz.gastos).filter(esObjeto).filter((g) => numeroONulo(g.gasto) !== null);
    if (gastosNormalizados.length > 0) {
        for (const g of gastosNormalizados) {
            const proyecto = texto(g.proyecto) || "sin proyecto";
            gastosPorProyecto.set(proyecto, numero(g.gasto));
        }
    } else {
        for (const g of lista(raiz.gastos)) {
            if (!esObjeto(g)) continue;
            if (mesDe(g.cuando) !== mes) continue;
            const proyecto = texto(g.proyecto) || "sin proyecto";
            gastosPorProyecto.set(proyecto, (gastosPorProyecto.get(proyecto) ?? 0) + numero(g.creditos));
        }
    }
    const gastoMes = [...gastosPorProyecto.values()].reduce((total, valor) => total + valor, 0);
    for (const proyecto of Object.keys(presupuestosCrudos)) {
        if (!gastosPorProyecto.has(proyecto)) gastosPorProyecto.set(proyecto, 0);
    }
    const gastos: GastoProyectoHiggsfield[] = [...gastosPorProyecto.entries()]
        .map(([proyecto, gasto]) => ({
            proyecto,
            gasto: Math.round(gasto * 100) / 100,
            presupuesto: presupuestoDe(presupuestosCrudos[proyecto]),
        }))
        .sort((a, b) => a.proyecto.localeCompare(b.proyecto));

    const porcentajeMes = calcularPorcentaje(gastoMes, creditosMes);
    const cuenta: CuentaHiggsfieldVista = {
        plan: texto(cuentaCruda.plan) || "producción",
        creditosMes,
        saldo,
        gastoMes: Math.round(gastoMes * 100) / 100,
        porcentajeMes,
        aviso: estadoPresupuesto(gastoMes, creditosMes) !== "ok",
    };

    const aprobaciones = esObjeto(raiz.aprobaciones) ? raiz.aprobaciones : {};
    const propuestasCrudas = lista(raiz.propuestas).length > 0
        ? lista(raiz.propuestas)
        : esObjeto(raiz.propuestas) && Array.isArray(raiz.propuestas.propuestas)
            ? raiz.propuestas.propuestas
            : [];
    const propuestas: PropuestaHiggsfieldVista[] = propuestasCrudas.flatMap((p) => {
        if (!esObjeto(p)) return [];
        const propuestaId = texto(p.propuestaId) || texto(p.id);
        if (!propuestaId) return [];
        const aprobacion = esObjeto(aprobaciones[propuestaId]) ? aprobaciones[propuestaId] : null;
        const estadoAprobacion = aprobacion ? texto(aprobacion.estado) : "";
        if (estadoAprobacion === "aprobada" || estadoAprobacion === "rechazada") return [];
        const id = texto(p.id_accion) || (texto(p.id).startsWith("higgsfield-") ? texto(p.id) : `higgsfield-${propuestaId}`);
        return [{
            id,
            propuestaId,
            proyecto: texto(p.proyecto) || "starseed",
            pieza: texto(p.pieza) || "pieza visual",
            modelo: texto(p.modelo) || "magi_2",
            creditos: numeroONulo(p.creditos) ?? numero(p.creditos_estimados),
            motivo: texto(p.motivo),
            fotograma: nombreDeArchivo(texto(p.fotograma_blender) || texto(p.fotograma)),
            etapa: texto(p.etapa_paquete) || texto(p.etapa),
            fecha: texto(p.fecha),
        }];
    });

    const paquetes = esObjeto(raiz.paquetes)
        ? raiz.paquetes
        : esObjeto(raiz.paquete)
            ? { paquete: raiz.paquete }
            : {};
    const etapas: EtapaPaqueteHiggsfield[] = [];
    for (const [clave, paquete] of Object.entries(paquetes)) {
        if (!esObjeto(paquete)) continue;
        const etapasCrudas = esObjeto(paquete.etapas) ? paquete.etapas : {};
        const entradas = Object.entries(etapasCrudas)
            .filter(([, valor]) => esObjeto(valor))
            .sort(([a], [b]) => Number(a) - Number(b));
        const aprobadas = entradas.filter(([, valor]) => texto((valor as Record<string, unknown>).estado) === "aprobado").length;
        const siguiente = entradas.find(([, valor]) => texto((valor as Record<string, unknown>).estado) !== "aprobado");
        const elegida = siguiente ?? entradas[entradas.length - 1];
        const info = elegida && esObjeto(elegida[1]) ? elegida[1] : {};
        etapas.push({
            proyecto: texto(paquete.proyecto) || clave,
            numero: elegida ? elegida[0] : "",
            nombre: texto(info.nombre),
            estado: texto(info.estado),
            aprobadas,
        });
    }
    if (etapas.length === 0) {
        const proyectosCrudos = esObjeto(raiz.proyectos) ? raiz.proyectos : {};
        const entradasProyectos = Array.isArray(raiz.proyectos)
            ? raiz.proyectos.filter(esObjeto).map((p) => [texto(p.id) || texto(p.nombre), p] as const)
            : esObjeto(proyectosCrudos.proyectos) && Array.isArray(proyectosCrudos.proyectos)
                ? proyectosCrudos.proyectos.filter(esObjeto).map((p) => [texto(p.id) || texto(p.nombre), p] as const)
                : Object.entries(proyectosCrudos);
        for (const [clave, proyecto] of entradasProyectos) {
            if (!esObjeto(proyecto)) continue;
            etapas.push({
                proyecto: texto(proyecto.nombre) || clave,
                numero: "",
                nombre: "",
                estado: texto(proyecto.estado),
                aprobadas: 0,
            });
        }
    }
    etapas.sort((a, b) => a.proyecto.localeCompare(b.proyecto));

    const catalogo = esObjeto(raiz.catalogo) ? raiz.catalogo : {};
    const costos = esObjeto(catalogo.costos_estimar) ? catalogo.costos_estimar : {};
    const modelos: ModeloSugeridoHiggsfield[] = Object.entries(costos).flatMap(([clave, valor]) => {
        if (!esObjeto(valor)) return [];
        return [{
            clave,
            modelo: texto(valor.modelo) || texto(valor.modelo_sugerido),
            costo: numero(valor.costo),
            costoPorSegundo: numero(valor.costo_por_segundo),
        }];
    });
    if (modelos.length === 0) {
        for (const sugerencia of lista(catalogo.sugerencias)) {
            if (!esObjeto(sugerencia)) continue;
            modelos.push({
                clave: [texto(sugerencia.proyecto), texto(sugerencia.escena)].filter(Boolean).join(" · ") || "sugerencia",
                modelo: texto(sugerencia.modelo_sugerido),
                costo: numero(sugerencia.ahorro_creditos),
                costoPorSegundo: 0,
            });
        }
    }

    const actualizado = texto(raiz.actualizado) || texto(raiz.actualizadoEn) || texto(raiz.generado) || null;
    return { cuenta, gastos, propuestas, etapas, modelos, actualizado };
}