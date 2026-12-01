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
    /** HGF1129J: lo que el panel de Higgsfield pinta de cada propuesta del puente. */
    fotograma?: string;
    gasta?: boolean;
    cotizado?: boolean;
    etapa?: number;
    siguiente_paso?: string;
    carpeta?: string;
    veces?: number;
    desde?: string;
    propuesta_ids?: string[];
    ids_acciones?: string[];
    estado_flujo?: string;
}

export interface AccionesAlexData {
    generado: string;
    acciones: AccionAlex[];
}

/**
 * HGF1129J · lo que el panel de Higgsfield enseña, ya normalizado.
 * Todo sale de los ficheros de `~/.starseed/produccion/higgsfield` que el puente
 * deja a la vista; aquí no se toca disco ni red: solo se lee el objeto que llega.
 */
export interface CreditoMesHiggsfield {
    limite: number;
    usado: number;
    saldo: number | null;
    porcentaje: number;
    aviso: boolean;
    agotado: boolean;
}

export interface GastoProyectoHiggsfield {
    proyecto: string;
    usado: number;
    limite: number | null;
    porcentaje: number | null;
    aviso: boolean;
}

export interface PropuestaHiggsfield {
    /** Acción del puente (`higgsfield-<id>`): la que se aprueba o rechaza. */
    idAccion: string;
    propuestaId: string;
    proyecto: string;
    pieza: string;
    modelo: string;
    creditos: number;
    tomas: number;
    gasta: boolean;
    fotograma?: string;
    prompt?: string;
    motivo?: string;
    fecha?: string;
    etapa?: number;
    siguientePaso?: string;
}

export interface EtapaHiggsfield {
    clave: string;
    proyecto: string;
    etapaActual: number | null;
    nombre: string;
    estado: string;
    aprobadas: number;
    total: number;
    aprobador?: string;
    fecha?: string;
}

export interface ModeloSugeridoHiggsfield {
    proyecto: string;
    escena: string;
    modelo: string;
    modeloActual?: string;
    razon: string;
    ahorro: number;
}

export interface ResumenHiggsfield {
    creditosMes: CreditoMesHiggsfield;
    gastoPorProyecto: GastoProyectoHiggsfield[];
    propuestas: PropuestaHiggsfield[];
    etapas: EtapaHiggsfield[];
    modelosSugeridos: ModeloSugeridoHiggsfield[];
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

// ── HGF1129J · normalización del panel de Higgsfield ─────────────────────────

function esObjeto(v: unknown): v is Record<string, unknown> {
    return typeof v === "object" && v !== null && !Array.isArray(v);
}

function textoDe(v: unknown): string {
    return typeof v === "string" ? v.trim() : "";
}

function numeroDe(v: unknown, porDefecto = 0): number {
    const n = typeof v === "number" ? v : Number.parseFloat(String(v ?? ""));
    return Number.isFinite(n) ? n : porDefecto;
}

function listaDe(v: unknown): unknown[] {
    return Array.isArray(v) ? v : [];
}

function redondear(n: number): number {
    return Math.round(n * 100) / 100;
}

function porcentajeDe(usado: number, limite: number): number {
    if (!Number.isFinite(limite) || limite <= 0) return 0;
    return Math.round((usado / limite) * 1000) / 10;
}

function comandoEnPartes(comando: unknown): string[] {
    if (Array.isArray(comando)) return comando.map((p) => String(p));
    if (typeof comando === "string") return comando.trim().split(/\s+/).filter(Boolean);
    return [];
}

/** El fotograma de Blender (`--image …`) de una orden de Higgsfield, si lo lleva. */
export function fotogramaDeComando(comando: unknown): string | undefined {
    if (typeof comando === "string") {
        const m = /(?:^|\s)(?:--image|-i)\s+(.+?)(?=\s+--[a-z]|$)/i.exec(comando);
        return m ? m[1].trim() : undefined;
    }
    const partes = comandoEnPartes(comando);
    for (let i = 0; i < partes.length; i += 1) {
        if ((partes[i] === "--image" || partes[i] === "-i") && partes[i + 1]) return partes[i + 1];
    }
    return undefined;
}

/** El prompt real (`--prompt …`) de una orden de Higgsfield, si lo lleva. */
export function promptDeComando(comando: unknown): string | undefined {
    if (typeof comando === "string") {
        const m = /(?:^|\s)--prompt\s+(.+?)(?=\s+--[a-z]|$)/i.exec(comando);
        return m ? m[1].trim() : undefined;
    }
    const partes = comandoEnPartes(comando);
    for (let i = 0; i < partes.length; i += 1) {
        if (partes[i] === "--prompt" && partes[i + 1]) return partes[i + 1];
    }
    return undefined;
}

/**
 * Las propuestas pendientes que ya trae `/api/mando/acciones` (el puente que usan
 * los demás paneles), pasadas al modelo del panel de Higgsfield.
 */
export function propuestasHiggsfieldDeAcciones(acciones: readonly AccionAlex[]): PropuestaHiggsfield[] {
    return acciones
        .filter((a) => a.categoria === "higgsfield" || a.id.startsWith("higgsfield-"))
        .map((a) => {
            const propuestaId = a.propuesta_id?.trim() || a.id.replace(/^higgsfield-/, "");
            const comando = a.comando_higgsfield;
            return {
                idAccion: a.id.startsWith("higgsfield-") ? a.id : `higgsfield-${propuestaId}`,
                propuestaId,
                proyecto: a.proyecto?.trim() || "sin proyecto",
                pieza: a.pieza?.trim() || a.titulo,
                modelo: a.modelo?.trim() || "sin modelo",
                creditos: numeroDe(a.creditos_estimados, 0),
                tomas: numeroDe(a.tomas, 1),
                gasta: a.gasta !== false && a.modelo !== "sin gasto",
                fotograma: a.fotograma?.trim() || fotogramaDeComando(comando),
                prompt: a.prompt?.trim() || promptDeComando(comando),
                motivo: a.motivo?.trim() || undefined,
                fecha: a.fecha?.trim() || undefined,
                etapa: typeof a.etapa === "number" ? a.etapa : undefined,
                siguientePaso: a.siguiente_paso?.trim() || undefined,
            };
        });
}

function leerGastos(v: unknown): Record<string, unknown>[] {
    const crudo = typeof v === "string"
        ? v.split("\n").flatMap((linea) => {
              if (!linea.trim()) return [];
              try {
                  return [JSON.parse(linea) as unknown];
              } catch {
                  return [];
              }
          })
        : esObjeto(v) && Array.isArray(v.gastos)
          ? v.gastos
          : v;
    return listaDe(crudo).filter(esObjeto);
}

function leerPresupuestos(v: unknown): Record<string, unknown> {
    if (!esObjeto(v)) return {};
    return esObjeto(v.proyectos) ? v.proyectos : v;
}

function limiteDeProyecto(presupuestos: Record<string, unknown>, proyecto: string): number | null {
    const valor = presupuestos[proyecto];
    if (esObjeto(valor)) {
        const creditos = valor.creditos;
        return typeof creditos === "number" || typeof creditos === "string" ? numeroDe(creditos, 0) : null;
    }
    if (typeof valor === "number" || typeof valor === "string") return numeroDe(valor, 0);
    return null;
}

function saldoDeCuenta(cuenta: Record<string, unknown>): number | null {
    for (const clave of ["creditos", "credits", "saldo", "balance"]) {
        const valor = cuenta[clave];
        if (typeof valor === "number" || typeof valor === "string") return numeroDe(valor, 0);
    }
    return null;
}

function agruparGasto(
    gastos: readonly Record<string, unknown>[],
    presupuestos: Record<string, unknown>,
): GastoProyectoHiggsfield[] {
    const usados = new Map<string, number>();
    for (const gasto of gastos) {
        const proyecto = textoDe(gasto.proyecto) || "sin proyecto";
        usados.set(proyecto, redondear((usados.get(proyecto) ?? 0) + numeroDe(gasto.creditos, 0)));
    }
    for (const proyecto of Object.keys(presupuestos)) {
        if (!usados.has(proyecto)) usados.set(proyecto, 0);
    }
    return [...usados.entries()]
        .map(([proyecto, usado]) => {
            const limite = limiteDeProyecto(presupuestos, proyecto);
            const porcentaje = limite === null ? null : porcentajeDe(usado, limite);
            return {
                proyecto,
                usado,
                limite,
                porcentaje,
                aviso: porcentaje !== null && porcentaje >= 80,
            };
        })
        .sort((a, b) => b.usado - a.usado || a.proyecto.localeCompare(b.proyecto));
}

function propuestasDeDatos(raiz: Record<string, unknown>): PropuestaHiggsfield[] {
    const crudo = raiz.propuestas ?? raiz.propuesta;
    const lista = esObjeto(crudo) && Array.isArray(crudo.propuestas) ? crudo.propuestas : crudo;
    const aprobaciones = esObjeto(raiz.aprobaciones) ? raiz.aprobaciones : {};
    const salida: PropuestaHiggsfield[] = [];
    for (const bruto of listaDe(lista).filter(esObjeto)) {
        const id = textoDe(bruto.id);
        if (!id || id in aprobaciones) continue;
        const estado = textoDe(bruto.estado).toLowerCase();
        if (estado && estado !== "pendiente") continue;
        const comando = bruto.comando;
        const fotograma =
            textoDe(bruto.fotograma) ||
            textoDe(bruto.fotograma_inicio) ||
            textoDe(bruto.start_image) ||
            textoDe(bruto.imagen) ||
            fotogramaDeComando(comando);
        salida.push({
            idAccion: `higgsfield-${id}`,
            propuestaId: id,
            proyecto: textoDe(bruto.proyecto) || "sin proyecto",
            pieza: textoDe(bruto.pieza) || "pieza visual",
            modelo: textoDe(bruto.modelo) || "sin modelo",
            creditos: numeroDe(bruto.creditos_estimados, 0),
            tomas: numeroDe(bruto.tomas, 1),
            gasta: bruto.gasta !== false,
            fotograma: fotograma || undefined,
            prompt: textoDe(bruto.prompt) || promptDeComando(comando),
            motivo: textoDe(bruto.motivo) || undefined,
            fecha: textoDe(bruto.fecha) || undefined,
            etapa: typeof bruto.etapa === "number" ? bruto.etapa : undefined,
            siguientePaso: textoDe(bruto.siguiente_paso) || undefined,
        });
    }
    return salida;
}

function paquetesDe(raiz: Record<string, unknown>): Array<[string, Record<string, unknown>]> {
    const crudo = raiz.paquetes ?? raiz.paquete;
    if (Array.isArray(crudo)) {
        return crudo.filter(esObjeto).map((p) => [textoDe(p.clave) || textoDe(p.proyecto), p]);
    }
    if (!esObjeto(crudo)) return [];
    if (esObjeto(crudo.etapas)) {
        return [[textoDe(crudo.clave) || textoDe(crudo.proyecto), crudo]];
    }
    return Object.entries(crudo).filter(([, v]) => esObjeto(v)) as Array<[string, Record<string, unknown>]>;
}

function etapasDeDatos(raiz: Record<string, unknown>): EtapaHiggsfield[] {
    const salida: EtapaHiggsfield[] = [];
    for (const [claveCruda, paquete] of paquetesDe(raiz)) {
        if (!esObjeto(paquete.etapas)) continue;
        const etapas = paquete.etapas;
        const numeros = Object.keys(etapas)
            .filter((n) => /^\d+$/.test(n))
            .sort((a, b) => Number(a) - Number(b));
        if (numeros.length === 0) continue;
        const aprobadas = numeros.filter((n) => {
            const info = etapas[n];
            return esObjeto(info) && textoDe(info.estado).toLowerCase() === "aprobado";
        });
        const siguiente = numeros.find((n) => !aprobadas.includes(n)) ?? numeros[numeros.length - 1];
        const info = esObjeto(etapas[siguiente]) ? etapas[siguiente] : {};
        const clave = claveCruda || textoDe(paquete.clave) || textoDe(paquete.proyecto) || "proyecto";
        salida.push({
            clave,
            proyecto: textoDe(paquete.proyecto) || clave,
            etapaActual: Number(siguiente),
            nombre: textoDe(info.nombre) || `Etapa ${siguiente}`,
            estado: textoDe(info.estado) || "borrador",
            aprobadas: aprobadas.length,
            total: numeros.length,
            aprobador: textoDe(info.aprobador) || undefined,
            fecha: textoDe(info.fecha) || undefined,
        });
    }
    return salida.sort((a, b) => a.proyecto.localeCompare(b.proyecto));
}

function sugerenciasDeDatos(raiz: Record<string, unknown>): ModeloSugeridoHiggsfield[] {
    const crudo =
        raiz.sugerencias ??
        raiz.modelos_sugeridos ??
        (esObjeto(raiz.catalogo) ? raiz.catalogo.sugerencias : undefined);
    return listaDe(crudo)
        .filter(esObjeto)
        .map((s) => ({
            proyecto: textoDe(s.proyecto) || "sin proyecto",
            escena: textoDe(s.escena) || "pieza",
            modelo: textoDe(s.modelo_sugerido) || textoDe(s.modelo) || "sin modelo",
            modeloActual: textoDe(s.modelo_actual) || undefined,
            razon: textoDe(s.razon) || textoDe(s.motivo) || "mejor relación calidad/coste",
            ahorro: numeroDe(s.ahorro_creditos ?? s.ahorro, 0),
        }));
}

/**
 * Construye el resumen del panel a partir de la instantánea que deja el puente:
 * `{ cuenta, gastos, presupuestos, propuestas, aprobaciones, paquetes, sugerencias }`.
 * Tolerante: sin datos devuelve ceros coherentes y listas vacías, nunca lanza.
 */
export function construirResumenHiggsfield(crudo: unknown, ahora: Date = new Date()): ResumenHiggsfield {
    const raiz = esObjeto(crudo) ? crudo : {};
    const cuenta = esObjeto(raiz.cuenta) ? raiz.cuenta : {};
    const limiteCrudo = numeroDe(cuenta.creditos_mes, 1000);
    const limite = limiteCrudo > 0 ? limiteCrudo : 1000;
    const mes = ahora.toISOString().slice(0, 7);
    const gastos = leerGastos(raiz.gastos ?? raiz.gasto);
    const delMes = gastos.filter((g) => {
        const cuando = textoDe(g.cuando);
        return !cuando || cuando.slice(0, 7) === mes;
    });
    const usado = redondear(delMes.reduce((total, g) => total + numeroDe(g.creditos, 0), 0));
    const porcentaje = porcentajeDe(usado, limite);
    const saldo = saldoDeCuenta(cuenta);
    const presupuestos = leerPresupuestos(raiz.presupuestos ?? raiz.presupuesto);

    return {
        creditosMes: {
            limite,
            usado,
            saldo: saldo === null ? redondear(limite - usado) : saldo,
            porcentaje,
            aviso: porcentaje >= 80,
            agotado: porcentaje >= 100,
        },
        gastoPorProyecto: agruparGasto(delMes, presupuestos),
        propuestas: propuestasDeDatos(raiz),
        etapas: etapasDeDatos(raiz),
        modelosSugeridos: sugerenciasDeDatos(raiz),
    };
}