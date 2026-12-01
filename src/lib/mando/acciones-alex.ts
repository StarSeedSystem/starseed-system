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
    /** HGF1129J: campos que el puente ya añade a las propuestas de Higgsfield. */
    propuesta_ids?: string[];
    ids_acciones?: string[];
    veces?: number;
    desde?: string;
    fotograma_blender?: string;
    fotograma_inicio?: string;
    fotograma_fin?: string;
    etapa_paquete?: string;
}

/** Una propuesta de Higgsfield ya normalizada para el panel de Genesis. */
export interface PropuestaHiggsfield {
    /** Id de la propuesta en `propuestas.json` (sin el prefijo `higgsfield-`). */
    id: string;
    /** Id de la acción del puente (`higgsfield-<id>`), el que entiende el POST. */
    accionId: string;
    proyecto: string;
    pieza: string;
    modelo: string;
    tomas: number;
    fecha: string;
    creditos: number;
    motivo: string;
    prompt?: string;
    fotograma?: string;
    etapa?: string;
}

export interface CuentaHiggsfield {
    plan?: string;
    creditos_mes?: number;
    creditos?: number;
    saldo?: number;
}

export interface GastoHiggsfield {
    cuando?: string;
    proyecto?: string;
    creditos?: number;
}

export interface EtapaPaqueteHiggsfield {
    etapa?: number | string;
    nombre?: string;
    estado?: string;
    aprobador?: string;
    cuando?: string;
}

export interface PaqueteHiggsfield {
    proyecto?: string;
    etapa?: number | string;
    etapas?: EtapaPaqueteHiggsfield[];
    estado?: string;
}

export interface ModeloCatalogoHiggsfield {
    id?: string;
    nombre?: string;
    categoria?: string;
    calidad?: number;
    resoluciones?: string[];
    soporta_audio?: boolean;
    duracion_max_s?: number;
    start_end_frame?: boolean;
}

export interface CostoEstimadoHiggsfield {
    modelo?: string;
    costo?: number;
    costo_por_segundo?: number;
}

export interface CatalogoHiggsfield {
    modelos?: { video?: ModeloCatalogoHiggsfield[] };
    costos_estimar?: Record<string, CostoEstimadoHiggsfield>;
}

export interface SugerenciaModelo {
    proyecto: string;
    escena: string;
    modelo_actual: string;
    modelo_sugerido: string;
    ahorro_creditos: number;
    razon: string;
    duracion_s?: number;
    audio?: boolean;
    start_frame?: boolean;
    end_frame?: boolean;
    resolucion?: string;
}

/** Todo lo que el panel puede leer del puente; cada bloque es opcional. */
export interface DatosHiggsfield {
    cuenta?: CuentaHiggsfield;
    gastos?: GastoHiggsfield[];
    paquetes?: PaqueteHiggsfield[];
    catalogo?: CatalogoHiggsfield;
    sugerencias?: SugerenciaModelo[];
    propuestas?: PropuestaHiggsfield[];
}

export interface ResumenCreditos {
    plan: string;
    limite: number;
    usado: number;
    restante: number;
    porcentaje: number;
    estado: "ok" | "aviso" | "agotado";
}

export interface GastoProyecto {
    proyecto: string;
    creditos: number;
}

export interface EtapaProyecto {
    proyecto: string;
    etapa: string;
    estado: string;
    aprobador: string;
}

export interface ModeloSugerido {
    clave: string;
    modelo: string;
    nombre: string;
    costo: number;
    costoPorSegundo: number;
}

export interface VistaHiggsfield {
    resumen: ResumenCreditos;
    gastos: GastoProyecto[];
    propuestas: PropuestaHiggsfield[];
    etapas: EtapaProyecto[];
    sugerencias: SugerenciaModelo[];
    modelosSugeridos: ModeloSugerido[];
}

export type DecisionHiggsfield = "aprobar" | "rechazar";

export interface AccionesAlexData {
    generado: string;
    acciones: AccionAlex[];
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

function esObjeto(v: unknown): v is Record<string, unknown> {
    return typeof v === "object" && v !== null && !Array.isArray(v);
}

function texto(v: unknown): string {
    return typeof v === "string" ? v.trim() : "";
}

function numero(v: unknown): number | null {
    return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/** Mes (AAAA-MM) de una fecha ISO o «AAAA-MM-DD HH:MM»; vacío si no se entiende. */
export function mesDeFecha(cuando: unknown): string {
    if (typeof cuando === "string") {
        const directo = cuando.match(/^(\d{4})-(\d{2})/);
        if (directo) return `${directo[1]}-${directo[2]}`;
        const fecha = new Date(cuando);
        if (!Number.isNaN(fecha.getTime())) return fecha.toISOString().slice(0, 7);
    }
    if (cuando instanceof Date && !Number.isNaN(cuando.getTime())) {
        return cuando.toISOString().slice(0, 7);
    }
    return "";
}

/** Créditos gastados en el mes de `ahora`, sumando el registro `gasto.jsonl`. */
export function creditosDelMes(gastos: readonly GastoHiggsfield[] = [], ahora: Date = new Date()): number {
    const mes = ahora.toISOString().slice(0, 7);
    const total = gastos.reduce((suma, gasto) => {
        if (!esObjeto(gasto) || mesDeFecha(gasto.cuando) !== mes) return suma;
        const creditos = numero(gasto.creditos);
        return creditos === null ? suma : suma + creditos;
    }, 0);
    return Math.round(total * 100) / 100;
}

export function formatearCreditos(n: number): string {
    if (!Number.isFinite(n)) return "0";
    return n % 1 === 0 ? String(n) : n.toFixed(1);
}

/** Saldo y consumo del mes; el aviso salta al 80 % y el freno al 100 %. */
export function resumenCreditos(
    cuenta: CuentaHiggsfield | undefined,
    gastos: readonly GastoHiggsfield[] = [],
    ahora: Date = new Date(),
): ResumenCreditos {
    const plan = texto(cuenta?.plan) || "sin lectura";
    const limite = numero(cuenta?.creditos_mes) ?? 0;
    const usado = creditosDelMes(gastos, ahora);
    const porcentaje = limite > 0 ? Math.round((usado / limite) * 1000) / 10 : 0;
    const restante = limite > 0 ? Math.max(0, Math.round((limite - usado) * 100) / 100) : 0;
    const estado: ResumenCreditos["estado"] =
        limite <= 0 ? "ok" : usado >= limite ? "agotado" : porcentaje >= 80 ? "aviso" : "ok";
    return { plan, limite, usado, restante, porcentaje, estado };
}

/** Gasto del mes agrupado por proyecto, de mayor a menor. */
export function gastosPorProyecto(
    gastos: readonly GastoHiggsfield[] = [],
    ahora: Date = new Date(),
): GastoProyecto[] {
    const mes = ahora.toISOString().slice(0, 7);
    const mapa = new Map<string, number>();
    for (const gasto of gastos) {
        if (!esObjeto(gasto) || mesDeFecha(gasto.cuando) !== mes) continue;
        const creditos = numero(gasto.creditos);
        if (creditos === null) continue;
        const proyecto = texto(gasto.proyecto) || "Sin proyecto";
        mapa.set(proyecto, Math.round(((mapa.get(proyecto) ?? 0) + creditos) * 100) / 100);
    }
    return [...mapa.entries()]
        .map(([proyecto, creditos]) => ({ proyecto, creditos }))
        .sort((a, b) => b.creditos - a.creditos || a.proyecto.localeCompare(b.proyecto));
}

export function esPropuestaHiggsfield(accion: AccionAlex): boolean {
    return accion.categoria === "higgsfield" || accion.id.startsWith("higgsfield-");
}

/** Propuestas de Higgsfield que el puente ya dejó en `acciones-de-alex.json`, sin duplicados. */
export function propuestasHiggsfield(acciones: readonly AccionAlex[] = []): PropuestaHiggsfield[] {
    const vistas = new Set<string>();
    const salida: PropuestaHiggsfield[] = [];
    for (const accion of acciones) {
        if (!esPropuestaHiggsfield(accion)) continue;
        const accionId = texto(accion.id);
        if (!accionId || vistas.has(accionId)) continue;
        vistas.add(accionId);
        const id = texto(accion.propuesta_id) || accionId.replace(/^higgsfield-/, "");
        salida.push({
            id,
            accionId,
            proyecto: texto(accion.proyecto) || "Sin proyecto",
            pieza: texto(accion.pieza) || "Pieza sin nombre",
            modelo: texto(accion.modelo) || "modelo sin definir",
            tomas: numero(accion.tomas) ?? 1,
            fecha: texto(accion.fecha),
            creditos: numero(accion.creditos_estimados) ?? 0,
            motivo: texto(accion.motivo) || texto(accion.por_que),
            prompt: texto(accion.prompt) || undefined,
            fotograma:
                texto(accion.fotograma_blender) ||
                texto(accion.fotograma_inicio) ||
                texto(accion.fotograma_fin) ||
                undefined,
            etapa: texto(accion.etapa_paquete) || undefined,
        });
    }
    return salida;
}

function etiquetaEtapa(etapa: EtapaPaqueteHiggsfield | undefined): string {
    if (!etapa) return "";
    const numeroEtapa = typeof etapa.etapa === "number" ? etapa.etapa : Number(texto(etapa.etapa));
    const nombre = texto(etapa.nombre) || texto(etapa.etapa);
    if (Number.isFinite(numeroEtapa) && nombre && !nombre.startsWith(String(numeroEtapa))) {
        return `${numeroEtapa} · ${nombre}`;
    }
    return nombre;
}

/** Etapa actual de cada paquete: la primera sin aprobar o la última aprobada. */
export function etapasDePaquetes(paquetes: readonly PaqueteHiggsfield[] = []): EtapaProyecto[] {
    const salida: EtapaProyecto[] = [];
    for (const paquete of paquetes) {
        if (!esObjeto(paquete)) continue;
        const etapas = Array.isArray(paquete.etapas) ? paquete.etapas : [];
        const pendiente = etapas.find((etapa) => texto(etapa.estado).toLowerCase() !== "aprobado");
        const aprobadas = etapas.filter((etapa) => texto(etapa.estado).toLowerCase() === "aprobado");
        const actual = pendiente ?? aprobadas[aprobadas.length - 1];
        const etapaDeclarada = texto(paquete.etapa) || (typeof paquete.etapa === "number" ? String(paquete.etapa) : "");
        const etiqueta = etapaDeclarada || etiquetaEtapa(actual) || "sin etapa";
        salida.push({
            proyecto: texto(paquete.proyecto) || "Sin proyecto",
            etapa: etiqueta,
            estado: texto(actual?.estado) || texto(paquete.estado) || "en revisión",
            aprobador: texto(actual?.aprobador),
        });
    }
    return salida;
}

/** Modelos sugeridos por el catálogo vivo, del más barato al más caro. */
export function modelosSugeridosDeCatalogo(catalogo: CatalogoHiggsfield | undefined): ModeloSugerido[] {
    const costos = catalogo?.costos_estimar;
    if (!costos || typeof costos !== "object") return [];
    const nombres = new Map<string, string>();
    for (const modelo of catalogo?.modelos?.video ?? []) {
        const id = texto(modelo.id);
        if (id) nombres.set(id, texto(modelo.nombre) || id);
    }
    const salida: ModeloSugerido[] = [];
    for (const [clave, valor] of Object.entries(costos)) {
        if (!esObjeto(valor)) continue;
        const modelo = texto(valor.modelo);
        if (!modelo) continue;
        salida.push({
            clave,
            modelo,
            nombre: nombres.get(modelo) ?? modelo,
            costo: numero(valor.costo) ?? 0,
            costoPorSegundo: numero(valor.costo_por_segundo) ?? 0,
        });
    }
    return salida.sort((a, b) => a.costo - b.costo || a.clave.localeCompare(b.clave));
}

/** Todo lo que pinta el panel, a partir del puente y de los ficheros de producción. */
export function construirVistaHiggsfield(
    datos: DatosHiggsfield | undefined,
    acciones: readonly AccionAlex[] = [],
    ahora: Date = new Date(),
): VistaHiggsfield {
    const d = datos ?? {};
    const propuestas = d.propuestas && d.propuestas.length > 0 ? d.propuestas : propuestasHiggsfield(acciones);
    return {
        resumen: resumenCreditos(d.cuenta, d.gastos ?? [], ahora),
        gastos: gastosPorProyecto(d.gastos ?? [], ahora),
        propuestas,
        etapas: etapasDePaquetes(d.paquetes ?? []),
        sugerencias: d.sugerencias ?? [],
        modelosSugeridos: modelosSugeridosDeCatalogo(d.catalogo),
    };
}

/** Cuerpo exacto que entiende `POST /api/mando/acciones` para firmar una decisión. */
export function cuerpoDecisionHiggsfield(
    accionId: string,
    accion: DecisionHiggsfield,
): { id: string; accion: DecisionHiggsfield } {
    return { id: accionId, accion };
}