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

/* ── HGF1129J · Panel de Higgsfield (puro: entrada → salida, sin disco ni red) ── */

export interface PropuestaHiggsfield {
    id: string;
    ids: string[];
    proyecto: string;
    pieza: string;
    modelo: string;
    creditos_estimados: number;
    prompt: string;
    /** Solo el nombre del fichero: jamás una ruta del disco en el panel. */
    fotograma_blender: string | null;
    etapa_paquete: string | null;
    fecha: string;
    veces: number;
}

export interface ModeloSugerido {
    clave: string;
    modelo: string;
    costo: number;
    costo_por_segundo: number;
}

export interface ProyectoHiggsfield {
    clave: string;
    nombre: string;
    color: string;
    emoji: string;
    carpetas: string[];
    estado: string;
}

export interface PanelHiggsfieldDatos {
    plan: string;
    creditos_mes: number;
    creditos_usados_mes: number;
    porcentaje_mes: number;
    aviso_mes: boolean;
    saldo: number | null;
    gasto_por_proyecto: Record<string, number>;
    presupuesto_por_proyecto: Record<string, number>;
    propuestas_pendientes: PropuestaHiggsfield[];
    etapas_por_proyecto: Record<string, string>;
    modelos_sugeridos: ModeloSugerido[];
    proyectos: ProyectoHiggsfield[];
    actualizadoEn: string;
}

/** Los ficheros crudos de `~/.starseed/produccion/higgsfield`, ya leídos por la ruta. */
export interface CrudoHiggsfield {
    cuenta?: unknown;
    proyectos?: unknown;
    propuestas?: unknown;
    presupuestos?: unknown;
    gastos?: unknown;
    aprobaciones?: unknown;
    catalogo?: unknown;
    paquetes?: unknown;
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
const MES_POR_DEFECTO = 1000;

function objeto(valor: unknown): Record<string, unknown> {
    return typeof valor === "object" && valor !== null && !Array.isArray(valor)
        ? (valor as Record<string, unknown>)
        : {};
}

function lista(valor: unknown): unknown[] {
    return Array.isArray(valor) ? valor : [];
}

function texto(valor: unknown): string {
    return typeof valor === "string" ? valor.trim() : "";
}

function numero(valor: unknown, porDefecto = 0): number {
    const n = typeof valor === "number" ? valor : typeof valor === "string" ? Number(valor) : Number.NaN;
    return Number.isFinite(n) ? n : porDefecto;
}

function saldoDeCuenta(cuenta: Record<string, unknown>): number | null {
    for (const clave of ["creditos", "credits", "saldo", "balance"]) {
        const valor = cuenta[clave];
        if (typeof valor === "number" && Number.isFinite(valor)) return valor;
        if (typeof valor === "string" && valor.trim() !== "") {
            const n = Number(valor);
            if (Number.isFinite(n)) return n;
        }
    }
    return null;
}

function nombreArchivo(ruta: string): string {
    const partes = ruta.replace(/\\/g, "/").split("/").filter(Boolean);
    return partes.length > 0 ? partes[partes.length - 1] : "";
}

export function calcularPorcentaje(usado: number, limite: number): number {
    if (!Number.isFinite(usado) || !Number.isFinite(limite) || limite <= 0) return 0;
    return Math.round((Math.max(0, usado) / limite) * 1000) / 10;
}

/** `aviso` empieza en el 80 % y `agotado` al llegar al 100 % (regla de la cuenta). */
export function estadoPresupuesto(usado: number, limite: number): "ok" | "aviso" | "agotado" {
    const pct = calcularPorcentaje(usado, limite);
    if (limite > 0 && pct >= 100) return "agotado";
    if (limite > 0 && pct >= 80) return "aviso";
    return "ok";
}

export function formatearCreditos(valor: number): string {
    if (!Number.isFinite(valor)) return "0";
    return Number.isInteger(valor) ? String(valor) : valor.toFixed(1);
}

function gastosDelMes(gastos: unknown, ahora: Date): Record<string, number> {
    const mes = ahora.toISOString().slice(0, 7);
    const porProyecto: Record<string, number> = {};
    for (const item of lista(gastos)) {
        const gasto = objeto(item);
        if (texto(gasto.cuando).slice(0, 7) !== mes) continue;
        const proyecto = texto(gasto.proyecto) || "sin proyecto";
        porProyecto[proyecto] = (porProyecto[proyecto] ?? 0) + numero(gasto.creditos);
    }
    return porProyecto;
}

function presupuestosPorProyecto(presupuestos: unknown): Record<string, number> {
    const raiz = objeto(presupuestos);
    const fuente = "proyectos" in raiz ? objeto(raiz.proyectos) : raiz;
    const salida: Record<string, number> = {};
    for (const [clave, valor] of Object.entries(fuente)) {
        const creditos = typeof valor === "number" ? valor : numero(objeto(valor).creditos, Number.NaN);
        if (Number.isFinite(creditos) && creditos >= 0) salida[clave] = creditos;
    }
    return salida;
}

function etapaDePaquete(paquete: Record<string, unknown>): string {
    const etapas = objeto(paquete.etapas);
    const numeros = Object.keys(etapas).sort((a, b) => Number(a) - Number(b));
    for (const n of numeros) {
        const etapa = objeto(etapas[n]);
        if (texto(etapa.estado) !== "aprobado") return `${n} · ${texto(etapa.nombre) || "etapa"}`;
    }
    return numeros.length > 0 ? "Completado" : "";
}

function etapasPorProyecto(paquetes: unknown): Record<string, string> {
    const salida: Record<string, string> = {};
    for (const [clave, valor] of Object.entries(objeto(paquetes))) {
        const paquete = objeto(valor);
        const nombre = texto(paquete.proyecto) || clave;
        const etapa = etapaDePaquete(paquete);
        if (etapa) salida[nombre] = etapa;
    }
    return salida;
}

function propuestasPendientes(
    propuestas: unknown,
    aprobaciones: unknown,
    etapas: Record<string, string>,
): PropuestaHiggsfield[] {
    const aprobadas = objeto(aprobaciones);
    const raiz = objeto(propuestas);
    const fuente = Array.isArray(propuestas) ? propuestas : lista(raiz.propuestas);
    const grupos = new Map<string, PropuestaHiggsfield>();
    for (const item of fuente) {
        const p = objeto(item);
        const id = texto(p.id);
        if (!id || aprobadas[id]) continue;
        const clave = `${texto(p.pieza) || "pieza"}|${texto(p.modelo) || "modelo"}|${texto(p.prompt)}`;
        const fotograma = texto(p.fotograma_blender);
        const proyecto = texto(p.proyecto) || "starseed";
        const nueva: PropuestaHiggsfield = {
            id,
            ids: [id],
            proyecto,
            pieza: texto(p.pieza) || "pieza visual",
            modelo: texto(p.modelo) || "modelo",
            creditos_estimados: numero(p.creditos_estimados),
            prompt: texto(p.prompt),
            fotograma_blender: fotograma ? nombreArchivo(fotograma) : null,
            etapa_paquete: texto(p.etapa_paquete) || etapas[proyecto] || null,
            fecha: texto(p.fecha) || texto(p.creado),
            veces: 1,
        };
        const previa = grupos.get(clave);
        if (!previa) {
            grupos.set(clave, nueva);
            continue;
        }
        previa.ids.push(id);
        previa.veces += 1;
        if (nueva.fecha && (!previa.fecha || nueva.fecha < previa.fecha)) previa.fecha = nueva.fecha;
    }
    return [...grupos.values()].sort((a, b) =>
        (a.fecha || "9999-99-99").localeCompare(b.fecha || "9999-99-99"),
    );
}

function modelosSugeridos(catalogo: unknown): ModeloSugerido[] {
    const costos = objeto(objeto(catalogo).costos_estimar);
    return Object.entries(costos).flatMap(([clave, valor]): ModeloSugerido[] => {
        const c = objeto(valor);
        const modelo = texto(c.modelo);
        if (!modelo) return [];
        return [{ clave, modelo, costo: numero(c.costo), costo_por_segundo: numero(c.costo_por_segundo) }];
    });
}

function proyectosDeMapa(proyectos: unknown): ProyectoHiggsfield[] {
    const raiz = objeto(proyectos);
    const fuente = "proyectos" in raiz ? objeto(raiz.proyectos) : raiz;
    return Object.entries(fuente).flatMap(([clave, valor]): ProyectoHiggsfield[] => {
        const p = objeto(valor);
        const nombre = texto(p.nombre) || texto(p.folder_name) || clave;
        if (!nombre) return [];
        return [{
            clave,
            nombre,
            color: texto(p.color) || "slate",
            emoji: texto(p.emoji),
            carpetas: lista(p.carpetas).map((c) => texto(c)).filter((c) => c.length > 0),
            estado: texto(p.estado) || "activo",
        }];
    });
}

/** Resume los ficheros crudos de Higgsfield en lo que pinta el panel. Nunca lanza. */
export function resumirPanelHiggsfield(
    crudo: CrudoHiggsfield,
    ahora: Date = new Date(),
): PanelHiggsfieldDatos {
    const cuenta = objeto(crudo.cuenta);
    const gasto = gastosDelMes(crudo.gastos, ahora);
    const usados = Object.values(gasto).reduce((total, valor) => total + valor, 0);
    const limite = numero(cuenta.creditos_mes, MES_POR_DEFECTO) || MES_POR_DEFECTO;
    const porcentaje = calcularPorcentaje(usados, limite);
    const etapas = etapasPorProyecto(crudo.paquetes);
    const saldo = saldoDeCuenta(cuenta);
    return {
        plan: texto(cuenta.plan) || "cuenta de producción",
        creditos_mes: limite,
        creditos_usados_mes: Math.round(usados * 1000) / 1000,
        porcentaje_mes: porcentaje,
        aviso_mes: limite > 0 && porcentaje >= 80,
        saldo: saldo,
        gasto_por_proyecto: gasto,
        presupuesto_por_proyecto: presupuestosPorProyecto(crudo.presupuestos),
        propuestas_pendientes: propuestasPendientes(crudo.propuestas, crudo.aprobaciones, etapas),
        etapas_por_proyecto: etapas,
        modelos_sugeridos: modelosSugeridos(crudo.catalogo),
        proyectos: proyectosDeMapa(crudo.proyectos),
        actualizadoEn: ahora.toISOString(),
    };
}
