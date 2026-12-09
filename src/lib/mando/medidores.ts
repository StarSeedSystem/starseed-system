// src/lib/mando/medidores.ts
// -----------------------------------------------------------------------------
// Qué hay DETRÁS de cada medidor de la cabecera y qué se puede hacer con ello.
//
// POR QUÉ (2026-09-15). Los medidores decían un número y te dejaban solo: «23
// bloqueadas» y a buscarte la vida. Alex pidió que cada uno se abra y enseñe
// cuáles son, por qué, y con qué acciones — descartar, reintentar describiendo
// el cambio, publicar.
//
// Todo lo que decide vive AQUÍ y es puro. La interfaz no repite ni una regla:
// si mañana cambia qué se puede descartar, se cambia en un sitio y no en cinco.
// -----------------------------------------------------------------------------

import { ETAPAS, etapaDeFase } from "@/lib/mando/etapas";
import {
    esIndiceCadenas,
    estadoDeDependencia,
    indexarCadenas,
    INTEGRADOS,
    MUERTOS as MUERTOS_CADENA,
    sucesorasDe,
    type IndiceCadenas,
} from "@/lib/mando/cadenas";
import { resumenDeCambios, type ArchivoCambiado, type Ubicacion } from "@/lib/mando/integradas";
import { obtenerIdsBloqueados, type FilaContable } from "@/lib/mando/conteo-operativo";

import { ENLACE_USO_CLAUDE, estadoCreditoClaude, resumenCreditoClaude, type ConfigCreditoClaude } from "./credito-claude";
import { estadoLimitesClaude, resumenLimitesClaude } from "./limites-claude";
import { DONDE_CLAUDE_NUBE, TEXTO_CLAUDE_NUBE } from "./agentes-claude-nube";
// MED1111E
import { DONDE_CARRIL_CLAUDE, TEXTO_CARRIL_CLAUDE, vistaCarril } from "./carril-claude";
import { DONDE_DIRECCION, TEXTO_DIRECCION, VIDA_DIRECCION_MIN, vistaDireccion } from "./procesos-direccion"; // MED1113A
import type { EnMarcha } from "./en-marcha";
import { DONDE_CLOUDROOM, TEXTO_CLOUDROOM } from "./agentes-cloudroom";
import { DONDE_ORACLE, TEXTO_ORACLE } from "./agentes-oracle";
import {
    estadoCreditos,
    type DocCreditos,
    leerExtrasCloudroom,
    type CloudroomHilo,
    type CloudroomResumen,
} from "./creditos-pago-tipos";
import { construirResumenMedios, type MediosCredito, type FilaMedio, type DetalleCloudroom } from "./medios-credito";
// GEM1119D · Los créditos completos de Antigravity (`agy`) también se miden en el pulso.
import { detalleAntigravity, resumirAntigravity, type ResumenAntigravity } from "./creditos-antigravity";
import {
    resumirBloqueadas,
    type EstadoRevisorBloqueadas,
    type GrupoBloqueada,
    type ResumenBloqueadas,
} from "./bloqueadas";
import { CONTENEDORES_OPCIONES } from "@/lib/genesis/conectores/contenedores";
import {
    NOMBRE_ESTADO,
    NOMBRE_FUENTE,
    NOMBRE_TIPO,
    decidibles,
    filasMedidor,
    filtrarPorAmbito,
    resumenPastilla,
    type AjustesAuto,
    type AjustesAutodesarrollo,
    type AmbitoPropuesta,
    type FiltroAstraura,
    type PropuestaImaginacion,
} from "./imaginacion-tipos";

/** Medios del Centro de Versiones, en su orden (contrato architecture/centro-versiones-1105.md §1). */
export const MEDIOS_VERSIONES: readonly [string, string][] = [
    ["web", "Sitio web oficial"],
    ["pwa", "App web instalable (PWA)"],
    ["macos", "macOS"],
    ["windows", "Windows"],
    ["linux", "Linux"],
    ["android", "Android"],
    ["ios", "iOS"],
    ["canales", "Canales del actualizador"],
    ["libreria", "Librería de StarSeed OS"],
] as const;

export type ClaveMedidor =
    | "en-curso"
    | "agentes"
    | "listas"
    | "bloqueadas"
    | "sin-publicar"
    | "proveedores"
    | "contenedores"
    | "tokens"
    // (2026-09-23) Alex: «las tareas integradas con su información de los cambios y enlaces
    // a las funciones implementadas en su estado actual». La pastilla era un número sin
    // ventana.
    | "integradas"
    | "memoria"
    | "disco"
    // (MAG1120) Disco libre de cada nodo (Mac, Maggabox, A1) y aviso cuando solo hay un
    // medio medido: un disco con sitio en un único nodo no es redundancia.
    | "almacenamiento"
    | "ola-activa"
    // (2026-09-27) Alex: «agrega un medidor en el pulso de trabajo de lo que queda de los
    // 250 $ de crédito de Claude en la nube». Ver `credito-claude.ts`.
    | "credito-claude"
    // (2026-10-06) Alex: «El medidor de Claude debe usar la terminal para autoactualizarse y contar con un medidor para cada crédito del usuario en sus APIs y modelos de pago». MC1007G
    | "creditos"
    // (GEM1119D) Alex: «los medidores de los créditos completos de Antigravity deben añadirse a
    // los del pulso de trabajo de MetaGenesis». Ver `creditos-antigravity.ts`.
    | "antigravity"
    // (2026-10-09) «Fallidas 0» con PT1009Cb en fallo_tsc: la pastilla contaba solo la ola
    // activa. Este medidor cuenta lo que ha fallado HOY y nadie ha resuelto todavía.
    | "fallidas"
    // (2026-10-20) Alex: «es diferente la info de Bloqueadas y rechazadas en Ramificación que el
    // medidor del pulso» y «las en cadena deben ir en su propio medidor». Las esperas normales de
    // una cadena salen de «Bloqueadas» y van aquí: se desbloquean solas.
    | "en-cadena"
    // (2026-10-24, Ola 1024I · IMG1024B) Alex: «en el pulso de MetaGenesis y de los demás Genesis
    // añade un medidor de lo que sale de los procesos imaginativos… con botones para integrar o
    // reimaginar». Sustituye a IMN1021H/J (architecture/imaginacion-autodesarrollo.md §6).
    | "imaginacion"
    // (2026-11-05, VER1105D) Centro de Versiones: versión publicada, versión en curso y tono.
    | "versiones"
    // PRB1111V: el medidor «Pruebas» (compilaciones 0.5.1-prueba.N); su panel propio lo lee en vivo.
    | "pruebas";

export type ClaseAccion =
    | "descartar"
    | "descartar-todas"
    | "reintentar"
    // (2026-09-23) Alex: «en el medidor de bloqueadas falta la opción de reintentar con
    // cambios automáticamente». (2026-10-05) El cambio automático lo calcula
    // `reintento-inteligente.ts` del estado y la nota de la tarea (objeción de la revisión,
    // pruebas en rojo, errores de tsc…), así que el botón se ofrece siempre que la tarea
    // no sea terminal: «Reparar ahora».
    | "reintentar-auto"
    // (2026-10-05) «Escalar a director»: la reparación pasa al director con otro modelo y
    // todo el contexto del fallo. Nunca descarta sola; descartar es cosa de una persona.
    | "escalar"
    | "publicar"
    | "ir-a"
    // (2026-09-22) Los contenedores de nube: volver a sondear todos los servicios, y
    // desplegar agentes en uno concreto. Alex los pidió a mano desde la ventana.
    | "sondear-contenedores"
    | "desplegar-nube"
    // (2026-09-23) Alex: «botones para buscar y asignar tareas faltantes … en Tareas en curso,
    // Agentes y Listas, en cada una y en general, para comprobar si es posible activar o
    // asignar tareas o agentes automáticamente». Los decide `scripts/puente/asignar_huecos.py`
    // (huecos = tope vivo − ocupados; nunca se salta el tope del gobernador ni se lanza un
    // orquestador desde aquí: si no hay tanda, se despierta al vigilante).
    | "asignar-huecos"
    // (2026-10-05) Alex: «de nuevo solo hay 3 activos, agrega un botón en el medidor de agentes
    // y de tareas en curso para buscar desde ahí si hay más espacios… sin que te tenga que
    // decir cada vez». Una pasada por TODOS los medios: llena la Mac, reabre en la nube lo que
    // solo agotó sus envíos con los proveedores saturados y lanza los jobs que quepan, y dice
    // medio por medio qué sumó y por qué no más (`scripts/puente/buscar_capacidad.py`).
    | "buscar-capacidad"
    | "asignar-tarea"
    | "comprobar-asignacion"
    | "comprobar-agente"
    // (1103 · U) Alex: «si ocurre eso cuando selecciono buscar más capacidades debe preguntarme si prefiero
    // potencializar las tareas aumentando el consumo de los créditos mensuales». `objetivo` = el medio.
    | "potenciar-capacidad"
    | "mantener-ritmo";

export interface AccionMedidor {
    clase: ClaseAccion;
    texto: string;
    /** Pestaña de Genesis para `ir-a`. */
    destino?: string;
    /** Rojo + confirmación en dos pasos. Nunca se omite en algo que borra. */
    destructiva: boolean;
    /** Si está, la acción pide texto antes de poder enviarse. */
    pideTexto?: string;
    /** (2026-09-23) El id que viaja al servidor si NO es el de la fila. La fila de un agente
     *  se llama «proveedor · modelo», pero lo que se comprueba es su TAREA. */
    objetivo?: string;
}

export interface FilaMedidor {
    id: string;
    titulo: string;
    estado?: string;
    /** Avance 0-100 de ESA tarea por el camino de seis etapas. Solo donde significa algo:
     *  en curso, agentes y listas. En «bloqueadas» o «sin publicar» no se pone, porque un
     *  porcentaje ahí sería inventado. */
    porcentaje?: number;
    /** En qué etapa del camino va, con el nombre que usa `etapas.ts`. */
    etapa?: string;
    /** En castellano y en una frase: por qué esta fila está donde está. */
    porque?: string;
    /** (MAG1120) Solo en «Almacenamiento»: GB libres del nodo, de qué medio se midió y sus rutas. */
    detalle?: {
        discoLibres?: number;
        origen?: string;
        almacen?: string[];
        discoTotalGb?: number;
        usoGb?: number;
        rol?: string;
        /** (ALC1125J) El almacén USB de la Maggabox puede estar desmontado: no se inventa un 0 GB. */
        conectado?: boolean;
    };
    /** (MED1126A) Solo en filas de disco: true si ese disco puede recibir datos (bien y con espacio). */
    usableComoDestino?: boolean;
    desde?: string;
    quien?: string;
    enlace?: string;
    acciones: AccionMedidor[];
    /** True si pertenece a una ola cerrada (histórica), false o undefined si es operativa. */
    historica?: boolean;
    /** (2026-09-22) Ficha ampliada de la fila: pares etiqueta/valor con enlace opcional.
     *  Alex pidió ver, de cada agente, los archivos y el entorno en que trabaja, el modelo,
     *  su enrutado y su historial; y de cada tarea, lo equivalente para su función. Va como
     *  lista genérica y no como campos fijos porque cada medidor tiene cosas distintas que
     *  contar, y porque así una ficha nueva no obliga a tocar el tipo otra vez. */
    ficha?: DatoDeFicha[];
    /** Historial de acciones, lo más reciente primero. */
    historial?: SucesoDeFila[];
    /** (2026-10-10, OPB1011) Solo en «Bloqueadas»: en cadena, necesita a Alex o atascada (`bloqueadas.ts`). */
    grupo?: GrupoBloqueada;
}

export interface DatoDeFicha {
    etiqueta: string;
    valor: string;
    /** Enlace externo (GitHub) o interno de Genesis. Opcional: muchos datos no llevan. */
    enlace?: string;
    /** Para pintar en rojo lo que merece mirarse. */
    aviso?: boolean;
}

export interface SucesoDeFila {
    t: string;
    de: string;
    texto: string;
}

export interface DetalleMedidor {
    clave: ClaveMedidor;
    titulo: string;
    resumen: string;
    filas: FilaMedidor[];
    acciones: AccionMedidor[];
    /** Media del avance de las filas que lo tienen, para la cabecera del panel. */
    porcentajeMedio?: number;
    /** Qué decir cuando no hay filas. Nunca una lista en blanco y muda. */
    vacio?: string;
    /** Número de tareas en la sección histórica de olas cerradas. */
    historicas?: number;
    /** (2026-09-23) Algo se está haciendo AHORA detrás de este medidor (p. ej. una publicación):
     *  el panel pinta un indicador de carga con este texto y se relee solo hasta que acabe. */
    cargando?: { texto: string; progreso?: number };
    /** (2026-09-23) Algo que salió mal y hay que ver al abrir el panel (en rojo). */
    aviso?: string;
    /** (2026-10-10, OPB1011) Solo en «Bloqueadas»: cadenas, transformadas hoy y decisiones de Alex. */
    bloqueadas?: ResumenBloqueadas;
    /** (IMG1024B) Solo en «Imaginación»: la pastilla, el ámbito, el automático y lo que espera en otros ámbitos. */
    imaginacion?: ResumenImaginacionMedidor;
    /** (2026-11-05, VER1105D) Tono de la pastilla: normal · aviso · peligro. */
    tono?: "normal" | "aviso" | "peligro";
    /**
     * (MED1113A) La cifra de la pastilla, calculada aquí y no contada en el navegador: pastilla, ventana
     * («N en total», «N en marcha») y «Comprobar ahora» leen este mismo número. Solo en «Agentes» y «En curso».
     */
    cuenta?: number;
}

/**
 * (MED1113A) La cifra de la pastilla de un medidor: su `cuenta` si la trae (Agentes, En curso) y, si no, sus
 * filas. PURA. La usan la pastilla y las pruebas que comprueban que pastilla, ventana y comprobación coinciden.
 */
export function cifraDePastilla(detalle: Pick<DetalleMedidor, "cuenta" | "filas">): number {
    return typeof detalle.cuenta === "number" && Number.isFinite(detalle.cuenta) ? detalle.cuenta : detalle.filas.length;
}

/** La pastilla «Imaginación» y lo que necesita su panel, calculado en un solo sitio (puro). */
export interface ResumenImaginacionMedidor {
    ambito: AmbitoPropuesta | "todos";
    /** Lo grande de la pastilla: «N por decidir», «sin propuestas» o «sin datos». */
    valor: string;
    /** Lo pequeño: «R reimaginando · I integradas hoy» (o por qué no hay cifra). */
    detalle: string;
    tono: "normal" | "aviso" | "ok";
    /** false = no se pudieron leer las propuestas: la pastilla dice «sin datos», nunca inventa. */
    hayDatos: boolean;
    total: number;
    porDecidir: number;
    decidibles: number;
    reimaginando: number;
    integradasHoy: number;
    auto?: AjustesAuto;
    /** Lo decidible que espera en OTROS ámbitos (solo para enlazarlo; nunca se suma aquí). */
    otrosAmbitos: { ambito: AmbitoPropuesta; decidibles: number }[];
    /** (IMG1102A) Resumen del filtro de entrada de Astraura de hoy. */
    filtro_astraura?: FiltroAstraura;
}

/** Estados que ya terminaron: nada de lo que hay aquí se descarta ni se reintenta. */
export const TERMINALES = new Set(["commit", "hecho"]);

/**
 * Avance 0-100 de una tarea por el camino de seis etapas de `etapas.ts`.
 *
 * Se reutiliza ese camino a propósito: es el mismo que dibuja la barra de fases en
 * Procesos. Con dos escalas distintas, el mismo agente diría 50 % en un sitio y 33 %
 * en otro, y volveríamos a tener dos verdades sobre el mismo hecho.
 */
export function avanceDe(fase: string | undefined, estado: string | undefined): { porcentaje: number; etapa?: string } {
    const etapa = etapaDeFase(fase ?? "", estado ?? null);
    // Sin fase reconocible el trabajo aún no ha empezado: 0 %, no «desconocido».
    if (!etapa) return { porcentaje: 0 };
    const indice = ETAPAS.indexOf(etapa);
    return { porcentaje: Math.round(((indice + 1) / ETAPAS.length) * 100), etapa };
}

// -----------------------------------------------------------------------------
// Avance que SÍ se mueve dentro de la etapa (p324A · 2026-09-16)
// -----------------------------------------------------------------------------

const ETAPAS_CAMINO = ["escribiendo", "verificando", "probando", "revisando", "visto bueno", "integrada"] as const;

/** Segundos típicos por etapa (de los topes de atasco en etapas.ts). */
const TIEMPO_TIPICO_SEG: Record<string, number> = {
    escribiendo: 25 * 60,
    verificando: 20 * 60,
    probando: 20 * 60,
    revisando: 15 * 60,
    "visto bueno": 20 * 60,
    integrada: 0,
};

export interface DatosAvance {
    etapa: string;
    segundosEnEtapa: number;
    porcentajePrevio?: number;
    /** El «ahora» entra como parámetro: la función nunca mira el reloj del sistema. */
    ahora?: number;
}

/**
 * Porcentaje combinado: base de etapa + fracción dentro de la etapa según
 * segundos transcurridos frente a un tiempo típico. Puro: sin fechas del
 * sistema, sin disco, sin red.
 */
export function avanceCombinado(datos: DatosAvance): number {
    const indice = ETAPAS_CAMINO.indexOf(datos.etapa as (typeof ETAPAS_CAMINO)[number]);
    if (indice === -1) return datos.porcentajePrevio ?? 0;
    if (datos.etapa === "integrada") return 100;

    const base = Math.round(((indice + 1) / ETAPAS_CAMINO.length) * 100);
    const siguienteBase = Math.round(((indice + 2) / ETAPAS_CAMINO.length) * 100);

    const tipico = TIEMPO_TIPICO_SEG[datos.etapa] ?? 0;
    let fraccion = 0;
    if (tipico > 0 && datos.segundosEnEtapa > 0) {
        fraccion = Math.min(datos.segundosEnEtapa / tipico, 1);
    }

    // Nunca más allá del inicio de la etapa siguiente: la fracción no supera 1.
    let rango = siguienteBase - base;
    // La última etapa antes de integrada nunca llega al 100 % antes de tiempo.
    if (datos.etapa === "visto bueno") rango = rango * 0.99;

    let porcentaje = base + Math.round(fraccion * rango);

    // Nunca retroceder.
    if (datos.porcentajePrevio !== undefined && porcentaje < datos.porcentajePrevio) {
        porcentaje = datos.porcentajePrevio;
    }
    // Nunca llegar al 100 % antes de estar integrada.
    if (datos.etapa !== "integrada" && porcentaje >= 100) porcentaje = 99;

    return porcentaje;
}

/** Media redondeada del avance de las filas que lo traen; 0 si ninguna lo trae. */
export function mediaDeAvance(filas: FilaMedidor[]): number {
    const conAvance = filas.filter((f) => typeof f.porcentaje === "number");
    if (conAvance.length === 0) return 0;
    return Math.round(conAvance.reduce((t, f) => t + (f.porcentaje ?? 0), 0) / conAvance.length);
}

/**
 * Agentes que caben ahora mismo en los contenedores de nube, según lo MEDIDO.
 *
 * PURA. Vale 0 cuando no hay inventario, y eso es a propósito: ofrecer «desplegar más
 * agentes» sin haber medido sitio sería prometer capacidad que nadie ha comprobado.
 */
export function libresDeContenedores(inv: DatosMedidores["contenedores"]): number {
    const n = inv?.resumen?.agentes_libres;
    return typeof n === "number" && Number.isFinite(n) && n > 0 ? n : 0;
}

/** (2026-10-05) «Buscar más capacidad en todos los medios» (`scripts/puente/buscar_capacidad.py`). */
export const ACCION_BUSCAR_CAPACIDAD: AccionMedidor = {
    clase: "buscar-capacidad",
    texto: "Buscar más capacidad en todos los medios",
    destructiva: false,
};

/**
 * El botón general de «¿cabe más trabajo?» de Agentes, Tareas en curso, Listas y Contenedores.
 *
 * (2026-10-05, 17:20) Alex: «son demasiados botones los de Buscar más capacidad en todos los
 * medios, Buscar y asignar trabajo ahora, Comprobar si cabe más, Buscar contenedores en la
 * nube, Desplegar más agentes en la nube… que sea solo uno fusionado funcional». Eran cinco
 * caminos para la misma pregunta y ninguno la contestaba entera. Ahora es UNO: llena la Mac
 * (lo de «asignar»), vuelve a medir los contenedores (lo de «buscar contenedores»), reabre y
 * despliega en la nube (lo de «desplegar») y dice medio por medio qué sumó y por qué no más
 * (lo de «comprobar»). Las acciones POR FILA (asignar esta tarea, comprobar este agente,
 * desplegar en este contenedor) siguen: son de una cosa concreta, no de todo.
 */
export const ACCIONES_ASIGNAR: AccionMedidor[] = [ACCION_BUSCAR_CAPACIDAD];

/** (1103 · U) Los medios que reparten su crédito o su cupo del mes y que Alex puede potenciar. */
export const SERVICIOS_POTENCIABLES = ["claude-nube", "cloudroom", "nube-gh"] as const;
const NOMBRE_POTENCIABLE: Record<string, string> = {
    "claude-nube": "Claude en la nube",
    cloudroom: "Cloudroom",
    "nube-gh": "GitHub Actions",
};
const PREGUNTA_VALE_S = 6 * 3600;

/**
 * (1103 · U) «Buscar más capacidad» y, si un reparto NUESTRO del crédito o del cupo del mes dejó tareas fuera, la
 * pregunta con sus dos botones: «⚡ Potenciar …» (gasta más del mes para terminar antes) o «Mantener el ritmo de …».
 * Un medio ya potenciado ofrece volver a su ritmo. PURA: el reloj entra por parámetro (ms).
 */
export function accionesDeCapacidad(d: Partial<DatosMedidores>, ahoraMs?: number): AccionMedidor[] {
    const ahora = (ahoraMs ?? Date.now()) / 1000;
    const acciones: AccionMedidor[] = [ACCION_BUSCAR_CAPACIDAD];
    const p = d.potenciar;
    if (!p) return acciones;
    for (const s of SERVICIOS_POTENCIABLES) {
        const nombre = NOMBRE_POTENCIABLE[s];
        const hasta = Number(p.activos?.[s]?.hasta ?? 0);
        if (hasta > ahora) {
            const cuando = new Date(hasta * 1000).toLocaleString("es-ES", { weekday: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
            acciones.push({ clase: "mantener-ritmo", texto: `Volver al ritmo de ${nombre} (potenciado hasta el ${cuando})`, objetivo: s, destructiva: false });
            continue;
        }
        const q = p.preguntas?.[s];
        const callado = Number(p.mantener?.[s]?.hasta ?? 0) > ahora;
        if (!q || callado || ahora - Number(q.t ?? 0) > PREGUNTA_VALE_S) continue;
        acciones.push({ clase: "potenciar-capacidad", texto: `⚡ Potenciar ${nombre}`, objetivo: s, destructiva: false });
        acciones.push({ clase: "mantener-ritmo", texto: `Mantener el ritmo de ${nombre}`, objetivo: s, destructiva: false });
    }
    return acciones;
}

/**
 * (2026-09-23) Indicador de carga de «Sin publicar»: qué paso de la publicación va y cuánto
 * lleva, como el «Comprobando…» de los demás medidores. Un diario «corriendo» de hace más de
 * dos horas no es una publicación viva: es un publicador que murió sin cerrar su diario, y
 * decir «publicando» para siempre sería mentir. PURA: el reloj entra por parámetro.
 */
export function cargaDePublicacion(
    diario: DatosMedidores["publicacion"] | undefined,
    ahoraMs: number,
): { texto: string; progreso?: number } | undefined {
    if (!diario || diario.estado !== "corriendo") return undefined;
    const pasos = diario.pasos ?? [];
    const hechos = pasos.filter((p) => p.estado === "ok" || p.estado === "omitido").length;
    const actual = pasos.find((p) => p.estado === "corriendo");
    const empezado = diario.empezado ? Date.parse(diario.empezado.replace(" ", "T")) : NaN;
    const minutos = Number.isFinite(empezado) ? Math.max(0, Math.round((ahoraMs - empezado) / 60_000)) : null;
    if (minutos !== null && minutos > 120) {
        return {
            texto: `el diario dice «publicando» desde hace ${minutos} min: el publicador parece muerto`,
            progreso: pasos.length ? Math.round((hechos / pasos.length) * 100) : undefined,
        };
    }
    const paso = actual
        ? `${actual.titulo}${actual.detalle ? ` · ${actual.detalle.split("\n")[0].slice(0, 80)}` : ""}`
        : "preparando";
    return {
        texto: `Publicando · paso ${Math.min(hechos + 1, pasos.length || 1)} de ${pasos.length || "?"}: ${paso}${
            minutos !== null ? ` · ${minutos} min` : ""
        }`,
        progreso: pasos.length ? Math.round((hechos / pasos.length) * 100) : undefined,
    };
}

/**
 * (2026-09-23) Alex: «no funciona el publicar desde el medidor». La publicación SÍ se lanzó,
 * paró en vitest con una prueba en rojo… y el medidor no lo decía: el giro desaparecía, los
 * commits seguían ahí y nada más. Esto dice POR QUÉ no salió la última, con la prueba o el
 * paso que falló, mientras siga habiendo algo sin publicar (24 h como mucho). PURA.
 */
export function falloDePublicacion(
    diario: DatosMedidores["publicacion"] | undefined,
    ahoraMs: number,
): string | undefined {
    if (!diario || diario.estado !== "fallo") return undefined;
    const fin = diario.terminado ? Date.parse(diario.terminado.replace(" ", "T")) : NaN;
    if (Number.isFinite(fin) && ahoraMs - fin > 24 * 3_600_000) return undefined;
    const paso = (diario.pasos ?? []).find((p) => p.estado === "falla");
    const limpio = (paso?.detalle ?? "").replace(/\u001b\[[0-9;]*m/g, "");
    const lineas = limpio.split("\n").map((l) => l.trim()).filter(Boolean);
    const clave =
        lineas.find((l) => /^FAIL\s/.test(l)) ??
        lineas.find((l) => /error TS\d+|Type error:|AssertionError|Error:/.test(l)) ??
        lineas.find((l) => /PARADA|no se publicó|quedan .* GB/.test(l));
    const hora = diario.terminado ? diario.terminado.slice(11, 16) : "";
    return `La última publicación${hora ? ` (${hora})` : ""} no salió: ${diario.resumen || "una puerta en rojo"}${
        paso ? ` · paso «${paso.titulo}»` : ""
    }${clave ? `: ${clave.slice(0, 220)}` : ""}.`;
}

/**
 * (2026-09-24) Título de un run de la nube en «Tareas en curso» y «Agentes». Alex: «cuando
 * terminan los agentes vuelven a entrar 4 más pero no dice que haya más listas para trabajar,
 * no sé de qué olas son». La fila decía «nube-20260924 · 3 tarea(s): CU3br, p318Jc, p318Jb»:
 * «nube-20260924» no es una ola, es la fecha del reparto. Ahora dice de qué OLA sale cada
 * tarea y, si la misma tarea ya se mandó a la nube 3 veces o más sin integrarse, lo marca:
 * esas tres llevaban 82-87 envíos en dos días. PURA.
 */
export function tituloDeRunNube(
    titulo: string,
    tareas: { id: string; ola?: string }[],
    envios: Record<string, number> = {},
): string {
    if (!tareas.length) return `${titulo} · cola ilegible`;
    const corta = (ola: string) => {
        const limpia = ola.replace(/\s+/g, " ").trim();
        if (/^\d+$/.test(limpia)) return `ola ${limpia}`;
        const [cabeza] = limpia.split(/[:·]/);
        return (cabeza || limpia).trim().slice(0, 48);
    };
    const grupos = new Map<string, string[]>();
    for (const t of tareas) {
        const clave = t.ola ? corta(t.ola) : "ola desconocida";
        grupos.set(clave, [...(grupos.get(clave) ?? []), t.id]);
    }
    const partes = [...grupos].map(([ola, ids]) => `${ids.join(", ")} (${ola})`);
    const repetidas = tareas
        .filter((t) => (envios[t.id] ?? 0) >= 3)
        .map((t) => `${t.id} ×${envios[t.id]}`);
    return `reparto a la nube · ${partes.join(" · ")}${
        repetidas.length ? ` · ⚠ reenviadas sin integrarse: ${repetidas.join(", ")}` : ""
    }`;
}

/**
 * (2026-09-23) Veredicto de UN agente para «Comprobar este agente»: ¿escribe, espera
 * pasarela o está callado, y qué pasará solo? Los umbrales son los del orquestador (corta a
 * los 5 min sin crecer) y del vigilante (30 min sin escribir nada). PURA.
 */
export function veredictoDeAgente(
    latido: DatosMedidores["latidos"][number] | undefined,
    proveedoresLibres: number,
): string {
    if (!latido) return "Ningún agente late por esa tarea ahora mismo: si figura en curso, es un estado rancio.";
    const quien = `${latido.proveedor ?? latido.modelo.split("/")[0]} · ${latido.modelo.split("/").slice(-1)[0]} en ${latido.donde}`;
    if (/esperando proveedor/i.test(latido.fase ?? "")) {
        return proveedoresLibres > 0
            ? `${quien} espera pasarela desde hace ${latido.minutos} min; hay ${proveedoresLibres} pasarela(s) disponible(s): el orquestador la reintenta sola en su siguiente vuelta.`
            : `${quien} espera pasarela desde hace ${latido.minutos} min y NO hay ninguna con cupo ahora: seguirá esperando hasta que una se libere.`;
    }
    const quieto = latido.quietoSegundos ?? 0;
    if (quieto > 180) {
        const min = Math.round(quieto / 60);
        return `${quien} lleva ${min} min sin escribir (fase ${latido.fase}). El orquestador corta a los 5 min sin crecer y la reasigna a otro modelo; el vigilante, a los 30.`;
    }
    return `${quien} trabaja con normalidad: fase ${latido.fase}, ${latido.minutos} min, ${bytesLegibles(latido.bytesLog) ?? "sin medida de bytes"}.`;
}

const IR_A = (texto: string, destino: string): AccionMedidor => ({
    clase: "ir-a",
    texto,
    destino,
    destructiva: false,
});

/**
 * Acciones legales para UNA tarea según su estado.
 *
 * La regla que no se negocia: lo que ya está en main no se descarta desde un
 * panel. Un clic de más no puede deshacer trabajo integrado.
 */
export function accionesDeTarea(estado: string | undefined): AccionMedidor[] {
    // (2026-09-29) Una imaginación con su informe tampoco se descarta ni se reintenta desde aquí: se
    // verifica o se rehace con `suenos.py` (panel «Imaginación profunda»).
    if (!estado || TERMINALES.has(estado) || estado === "informe") return [];
    return [
        { clase: "descartar", texto: "Descartar", destructiva: true },
        {
            clase: "reintentar",
            texto: "Reintentar con un cambio",
            destructiva: false,
            pideTexto: "¿Qué hay que cambiar para que salga bien esta vez?",
        },
    ];
}

/**
 * El cambio que se manda al pulsar «Reintentar con cambio automático» en una bloqueada.
 *
 * (2026-09-23) No se inventa nada: se lee la FICHA de la tarea —a quién espera y en qué
 * estado está cada una— y se escribe la instrucción que se deduce de ahí. Si todas las
 * dependencias siguen vivas, devuelve `null` y el botón NO aparece: reintentar algo que
 * solo espera da exactamente el mismo resultado, que es justo por lo que «Reintentar»
 * pide texto. El botón solo sale donde hay algo real que cambiar.
 */
export function cambioAutomatico(fila: Pick<FilaMedidor, "estado" | "ficha">): string | null {
    const ficha = fila.ficha ?? [];
    const esperas: { dep: string; estado: string }[] = [];
    for (let i = 0; i < ficha.length; i += 1) {
        if (ficha[i].etiqueta !== "Espera a") continue;
        const dep = String(ficha[i].valor).split("—")[0].trim();
        if (!dep || dep === "nada anotado") continue;
        const sig = ficha[i + 1];
        esperas.push({
            dep,
            estado: sig && sig.etiqueta === "↳ su estado" ? String(sig.valor) : "",
        });
    }
    if (esperas.length === 0) return null;
    const idas = esperas.filter((e) => /NO EXISTE|no se va a integrar sola/.test(e.estado));
    if (idas.length === 0) return null;
    const nombres = (xs: { dep: string }[]) => xs.map((x) => x.dep).join(", ");
    const muertas = nombres(idas);
    const vivas = nombres(esperas.filter((e) => !idas.includes(e)));
    if (idas.length === esperas.length) {
        return (
            `${muertas} no va a llegar: o no existe en ninguna ola, o está descartada, sustituida o rechazada. ` +
            `Rehaz esta tarea SIN esa dependencia: implementa dentro de tu alcance lo mínimo que necesites de ` +
            `${muertas}, o recorta el alcance a lo que se pueda terminar solo. Di en el commit qué recortaste.`
        );
    }
    return (
        `${muertas} no va a llegar (no existe o no se integra sola) y ${vivas} sigue viva. ` +
        `Quita la dependencia de ${muertas} —implementa lo mínimo que necesites de ella dentro de tu alcance— ` +
        `y deja que ${vivas} siga siendo la única espera.`
    );
}

/**
 * Las dependencias de la ficha que NO van a llegar: no existen en ninguna ola o no se
 * integran solas. Son las que el reintento automático quita de `depende`: sin eso, el
 * orquestador volvía a bloquear la tarea en su primera vuelta por la misma razón. PURA.
 *
 * (2026-10-05, BLQ1005B) «NO EXISTE» ya no basta para darla por muerta: una dependencia
 * que está en una cola viva (aunque aún no tenga entrada en progreso.json) VA a arrancar.
 * `vivaEnCola` decide ese caso; sin ella se mantiene la lectura histórica.
 */
export function dependenciasMuertas(
    fila: Pick<FilaMedidor, "ficha">,
    vivaEnCola?: (id: string) => boolean,
): string[] {
    const ficha = fila.ficha ?? [];
    const fuera: string[] = [];
    for (let i = 0; i < ficha.length; i += 1) {
        if (ficha[i].etiqueta !== "Espera a") continue;
        const dep = String(ficha[i].valor).split("—")[0].trim();
        const sig = ficha[i + 1];
        const estado = sig && sig.etiqueta === "↳ su estado" ? String(sig.valor) : "";
        if (!dep || dep === "nada anotado") continue;
        const muerta =
            /no se va a integrar sola/.test(estado) || (/NO EXISTE/.test(estado) && !vivaEnCola?.(dep));
        if (muerta) fuera.push(dep);
    }
    return fuera;
}

/**
 * Las acciones de una bloqueada (2026-10-05, BLQ1005B, contrato bloqueadas-reparacion §3):
 * Reparar ahora (el cambio sale del estado y la nota, BLQ1005A), Reparar con mi cambio
 * (lo escribe la persona), Escalar a director y Descartar (a dos clics, es la excepción).
 */
export function accionesDeBloqueada(fila: Pick<FilaMedidor, "estado" | "ficha">): AccionMedidor[] {
    if (!fila.estado || TERMINALES.has(fila.estado) || fila.estado === "informe") return [];
    return [
        { clase: "reintentar-auto", texto: "Reparar ahora", destructiva: false },
        {
            clase: "reintentar",
            texto: "Reparar con mi cambio",
            destructiva: false,
            pideTexto: "¿Qué hay que cambiar para que salga bien esta vez?",
        },
        { clase: "escalar", texto: "Escalar a director", destructiva: false },
        { clase: "descartar", texto: "Descartar", destructiva: true },
    ];
}

/** «dependencia no integrada: X (bloqueada)» → «X». */
export function dependenciaDeNota(nota: string | undefined): string[] {
    const m = /dependencia no integrada:\s*(.+)$/i.exec(nota ?? "");
    if (!m) return [];
    return m[1]
        .split(",")
        .map((t) => t.trim().replace(/\s*\(.*$/, ""))
        .filter(Boolean);
}

/**
 * Por qué está bloqueada esta tarea, dicho para una persona.
 *
 * El caso que importa: si su dependencia YA está integrada, la tarea no está
 * esperando nada — está esperando a que alguien se dé cuenta. Decirlo cambia lo
 * que haces con ella.
 */
/** Estados de los que una dependencia ya NO sale por sí sola: esperarla es esperar a nadie. */
const MUERTAS_DEP = new Set(["rechazada", "bloqueante", "descartada", "sustituida", "cancelada"]);

export function porqueBloqueada(
    nota: string | undefined,
    estadoDe: (id: string) => string | undefined,
): string {
    const deps = dependenciaDeNota(nota);
    if (deps.length === 0) return nota?.trim() || "bloqueada sin motivo anotado";
    const abiertas = deps.filter((d) => !TERMINALES.has(estadoDe(d) ?? ""));
    if (abiertas.length === 0) {
        return `${deps.join(", ")} ya está integrada: esto puede desbloquearse`;
    }
    return `espera a ${abiertas.join(", ")}`;
}

/**
 * La ficha de una BLOQUEADA: de qué espera, en qué estado está eso, y si la espera
 * puede resolverse alguna vez.
 *
 * (2026-09-22, Alex: «la informacion de las tareas bloqueadas aun no es coherente ni
 * esta completa») Antes la fila decía «espera a RM2» y ahí acababa. Eso no basta para
 * decidir nada: no dice qué es RM2, ni en qué estado está, ni —lo importante— si esa
 * espera es VIVA o MUERTA. Una dependencia rechazada no se va a integrar sola, y una que
 * no existe no se va a integrar nunca: las dos son bloqueos permanentes disfrazados de
 * paciencia. Nos costó diez horas de Mac parada el día 21 con `p318Jb` esperando a
 * `p318I`, que no existía en ninguna parte.
 */
export function fichaDeBloqueada(
    nota: string | undefined,
    estadoDe: (id: string) => string | undefined,
    titulo: (id: string) => string,
    entrada?: DatosMedidores["progreso"][string],
    via?: (id: string) => string | undefined,
): { ficha: DatoDeFicha[]; veredicto: string; muerta: boolean } {
    const ficha: DatoDeFicha[] = [];
    const deps = dependenciaDeNota(nota);
    if (entrada?.estado) ficha.push({ etiqueta: "Estado", valor: entrada.estado });
    if (entrada?.t) ficha.push({ etiqueta: "Bloqueada desde", valor: entrada.t });

    if (deps.length === 0) {
        ficha.push({
            etiqueta: "Espera a",
            valor: "nada anotado",
            aviso: true,
        });
        return {
            ficha,
            veredicto: nota?.trim() || "bloqueada sin motivo anotado: nadie sabe qué espera",
            muerta: true,
        };
    }

    let vivas = 0;
    let muertas = 0;
    let fantasmas = 0;
    for (const dep of deps) {
        const est = estadoDe(dep);
        // Sin estado NO significa «va a llegar»: significa que nadie la ha ejecutado nunca.
        // Si además no figura en ninguna cola, es una dependencia fantasma.
        const esFantasma = est === undefined || est === "";
        const esMuerta = !esFantasma && MUERTAS_DEP.has(est);
        const esViva = !esFantasma && !esMuerta && !TERMINALES.has(est);
        if (esFantasma) fantasmas += 1;
        else if (esMuerta) muertas += 1;
        else if (esViva) vivas += 1;
        ficha.push({
            etiqueta: "Espera a",
            valor: `${dep} — ${titulo(dep) || "sin título"}`,
        });
        ficha.push({
            etiqueta: "↳ su estado",
            valor: esFantasma
                ? "NO EXISTE: ninguna ola la ha ejecutado nunca"
                : esMuerta
                  ? `${est} — no se va a integrar sola`
                  : TERMINALES.has(est)
                    ? `${est} — ya está${via?.(dep) ? ` (la integró ${via(dep)})` : ""}: esto puede desbloquearse`
                    : via?.(dep)
                      ? `${est} — la rehace ${via(dep)}: llega cuando ${via(dep)} se integre`
                      : est,
            aviso: esFantasma || esMuerta,
        });
    }

    const listas = deps.length - vivas - muertas - fantasmas;
    let veredicto: string;
    if (fantasmas) {
        veredicto = `espera a ${fantasmas} tarea(s) que NO EXISTEN: este bloqueo no se resuelve nunca`;
    } else if (muertas) {
        veredicto = `espera a ${muertas} tarea(s) que no se van a integrar solas: hay que reencolarlas o descartar esta`;
    } else if (vivas) {
        veredicto = `espera a ${vivas} tarea(s) que siguen vivas: es una espera normal`;
    } else if (listas) {
        veredicto = `${deps.join(", ")} ya está integrada: esto puede desbloquearse`;
    } else {
        veredicto = `espera a ${deps.join(", ")}`;
    }
    ficha.push({
        etiqueta: "Veredicto",
        valor: veredicto,
        aviso: Boolean(fantasmas || muertas),
    });
    return { ficha, veredicto, muerta: Boolean(fantasmas || muertas) };
}

/** Coincidencia histórica por palabra entera; no basta para afirmar integración. */
/** El enlace a una rama en GitHub, si sabemos de qué repo hablamos. */
export function enlaceDeRama(repo?: string, rama?: string): string | undefined {
    if (!repo || !rama) return undefined;
    return `https://github.com/${repo}/tree/${rama}`;
}

/** El enlace a un commit en GitHub. */
export function enlaceDeCommit(repo?: string, sha?: string): string | undefined {
    if (!repo || !sha) return undefined;
    return `https://github.com/${repo}/commit/${sha}`;
}

/** Un latido por tarea (el que avanzó más tarde). PURA. Ver `unLatidoPorTarea` en lector-local. */
function unaPorTarea<T extends { tarea: string; donde?: string; quietoSegundos?: number; minutos?: number }>(latidos: T[]): T[] {
    // Solo en la Mac una tarea = un agente. Un run de la nube lleva VARIOS agentes bajo el
    // mismo id (`nube/<run>`) y no se sabe qué tarea lleva cada uno: ahí cada latido cuenta.
    const porTarea = new Map<string, T>();
    latidos.forEach((l, i) => {
        const clave = (l.donde ?? "mac") === "mac" ? l.tarea : `${l.tarea}#${i}`;
        const previo = porTarea.get(clave);
        const q = (x: T) => x.quietoSegundos ?? Number.POSITIVE_INFINITY;
        if (!previo || q(l) < q(previo)) porTarea.set(clave, l);
    });
    return [...porTarea.values()];
}

/**
 * La ficha de un AGENTE: quién es, dónde trabaja y por dónde ha pasado.
 *
 * (2026-09-22, pedido por Alex) «los agentes deben mostrar más información de cada uno
 * incluyendo los archivos y entornos que está en desarrollo e información de los modelos
 * usados y sus tokens y los enrutamientos del agente y su historial».
 *
 * Todo lo de aquí sale de algo medido. Lo que NO tenemos se dice que no lo tenemos, en vez
 * de rellenarlo: los agentes corren por `opencode` y `codex`, que no nos devuelven su
 * cuenta de tokens, así que el gasto del agente se mide hoy en BYTES ESCRITOS y en tiempo.
 * Inventar un número de tokens sería justo la clase de dato falso que llevamos días
 * quitando de Genesis.
 */
export function fichaDeAgente(
    l: DatosMedidores["latidos"][number],
    entrada: DatosMedidores["progreso"][string] | undefined,
    obra: { rama?: string; archivos?: string[]; ruta?: string } | undefined,
    repo?: string,
): DatoDeFicha[] {
    const ficha: DatoDeFicha[] = [];
    const proveedor = l.proveedor ?? l.modelo.split("/")[0];
    ficha.push({ etiqueta: "Modelo", valor: l.modelo });
    ficha.push({ etiqueta: "Proveedor", valor: proveedor });
    ficha.push({
        etiqueta: "Entorno",
        valor: dondeLegible(l.donde),
    });
    if (l.medio) ficha.push({ etiqueta: "Medio", valor: l.medio });
    if (l.url) ficha.push({ etiqueta: "Sesión", valor: l.url });
    if (l.cola) ficha.push({ etiqueta: "Cola", valor: l.cola });
    ficha.push({ etiqueta: "Trabaja en", valor: l.tarea });
    ficha.push({ etiqueta: "Fase", valor: l.fase });
    if (typeof entrada?.intento === "number" && entrada.intento > 1) {
        ficha.push({ etiqueta: "Intento", valor: `${entrada.intento}º`, aviso: true });
    }

    // El entorno de desarrollo real: su worktree y su rama.
    if (obra?.ruta) ficha.push({ etiqueta: "Worktree", valor: obra.ruta });
    if (obra?.rama) {
        ficha.push({ etiqueta: "Rama", valor: obra.rama, enlace: enlaceDeRama(repo, obra.rama) });
    }
    const archivos = obra?.archivos ?? [];
    if (archivos.length) {
        ficha.push({ etiqueta: "Archivos que toca", valor: `${archivos.length}` });
        for (const a of archivos.slice(0, 8)) ficha.push({ etiqueta: "·", valor: a });
        if (archivos.length > 8) {
            ficha.push({ etiqueta: "·", valor: `y ${archivos.length - 8} más` });
        }
    } else {
        ficha.push({
            etiqueta: "Archivos que toca",
            valor: "ninguno todavía",
            aviso: l.fase === "escribiendo",
        });
    }

    // El enrutado: por qué modelos pasó antes de este.
    const fallidos = entrada?.modelos_fallidos ?? [];
    if (fallidos.length) {
        ficha.push({
            etiqueta: "Enrutado",
            valor: `${fallidos.length} modelo(s) antes de este`,
            aviso: fallidos.length >= 3,
        });
        for (const m of fallidos.slice(0, 6)) ficha.push({ etiqueta: "↳ no pudo", valor: m });
    } else {
        ficha.push({ etiqueta: "Enrutado", valor: "entró al primero" });
    }

    // Lo que gasta. Tokens NO: quien los sabría es opencode/codex y no nos los devuelve.
    const escritos = bytesLegibles(l.bytesLog);
    ficha.push({ etiqueta: "Escrito", valor: escritos ?? "nada aún" });
    ficha.push({ etiqueta: "Lleva", valor: `${l.minutos} min` });
    if (typeof l.quietoSegundos === "number") {
        const min = Math.round(l.quietoSegundos / 60);
        ficha.push({
            etiqueta: "Sin escribir desde",
            valor: min < 1 ? "ahora mismo" : `${min} min`,
            aviso: l.quietoSegundos > 180,
        });
    }
    ficha.push({
        etiqueta: "Tokens",
        valor: "no los publica su motor (opencode/codex); se mide por bytes y tiempo",
    });
    return ficha;
}

/**
 * (2026-09-25) Dónde corre un agente, dicho para personas. Los externos (Claude en Cowork y
 * sus subagentes, Hermes) laten con `scripts/puente/latido_externo.py`.
 */
export function dondeLegible(donde: string | undefined): string {
    switch (donde) {
        case "mac":
        case undefined:
        case "":
            return "Mac de Alex (local)";
        case "cowork":
            return "Claude en Cowork (nube de Anthropic)";
        case "hermes":
            return "Hermes (servidor)";
        case "oracle":
        case "oracle_a1":
        case "oracle-a1":
            return "A1 de Oracle (nube propia, siempre encendida)";
        case "nube-gh":
            return "GitHub Actions (nube)";
        case DONDE_CLAUDE_NUBE:
            return "Sesión de Claude Code en la nube (crédito de sesiones)";
        case DONDE_CARRIL_CLAUDE: // MED1111E
            return "Carril del director de Claude (sus agentes en la sesión de Claude Code)";
        case DONDE_DIRECCION: // MED1113A
            return "Proceso de la dirección (agente de Claude en su propio árbol de la Mac)";
        case DONDE_CLOUDROOM:
            return "Hilo de la nube de Cloudroom";
        default:
            return donde;
    }
}

/** (PDA1012) El medio en corto, para la cabecera de una tarjeta de agente. */
export function dondeCorto(donde: string | undefined): string {
    switch (donde) {
        case "oracle":
        case "oracle_a1":
        case "oracle-a1":
            return "A1 de Oracle";
        case "nube-gh":
            return "GitHub Actions";
        case DONDE_CLAUDE_NUBE:
            return "Claude en la nube";
        case DONDE_CARRIL_CLAUDE: // MED1111E
            return "carril de Claude";
        case DONDE_DIRECCION: // MED1113A
            return "dirección";
        case DONDE_CLOUDROOM:
            return "Cloudroom";
        case "nube-cowork":
        case "cowork":
            return "Cowork";
        default:
            return donde || "mac";
    }
}

/** (PDA1012) Un run vivo de la nube (de `agentes-nube.json`), con las tareas de la cola que se llevó. */
export interface RunDeLaNube {
    run?: unknown;
    agentes?: unknown;
    cola?: unknown;
    minutos?: unknown;
    paso?: unknown;
    paso_desde?: unknown;
    pasos_hechos?: unknown;
    pasos_total?: unknown;
    tareas?: string[];
    /** (2026-10-13) El paso no es de esta medición: GitHub dio una lista incompleta y se mantiene el último visto. */
    paso_de_antes?: unknown;
    /** (2026-10-13) Diagnóstico del vigía de runs (`vigia_runs_nube.py`), el mismo con que actúa el director. */
    atasco?: unknown;
    /** (2026-10-13) Cuándo arrancó el job en una máquina (ISO): sin la espera de la cola. */
    job_desde?: unknown;
}

/**
 * (2026-10-13) Minutos tras los que un job vivo YA pasó la preparación: los topes por paso del
 * workflow (checkout 5, setup-node 6, dependencias 12) la cortan antes. GitHub sirve fotos viejas
 * de los pasos durante minutos (22:44: «setup-node» 10 min con el job escribiendo desde las 22:32).
 */
export const MINUTOS_TOPE_PREPARACION = 24;

/** (PDA1012) Un trabajador de la nube como latido del medidor «Agentes». */
export interface AgenteDeLaNube {
    tarea: string;
    fase: string;
    modelo: string;
    minutos: number;
    donde: string;
    cola?: string;
    paso?: string;
    pasos?: string;
    tareasDeTanda?: string[];
    trabajador?: number;
    trabajadores?: number;
    /** (2026-10-13) El atasco que vio el vigía de runs y lo que hace el director con él. */
    atasco?: { tipo: string; motivo: string; cancelar: boolean };
    /** (2026-10-13) GitHub da un paso de preparación, pero el job lleva más que todos sus topes juntos. */
    pasoViejo?: boolean;
}

/** PURA. El atasco de un run tal como lo escribe `vigia_runs_nube.py`, o undefined si no es legible. */
export function atascoDeRun(a: unknown): AgenteDeLaNube["atasco"] {
    if (!a || typeof a !== "object") return undefined;
    const o = a as Record<string, unknown>;
    if (typeof o.tipo !== "string" || typeof o.motivo !== "string") return undefined;
    return { tipo: o.tipo, motivo: o.motivo, cancelar: o.cancelar === true };
}

/** PURA. La fase de un trabajador de la nube según el paso del job de GitHub. */
export function faseDePasoNube(paso: string | undefined): string {
    const p = String(paso ?? "").toLowerCase();
    if (!p) return "preparando";
    if (/esperando m[áa]quina/.test(p)) return "esperando máquina";
    // (2026-10-13) GitHub a veces no da ningún paso de un job que ya corre: no es «preparando».
    if (/sin dato del paso/.test(p)) return "sin dato del paso";
    if (/enjambre/.test(p)) return "escribiendo";
    if (/entregar|tachar|rastro|post |complete job/.test(p)) return "entregando";
    return "preparando";
}

/**
 * PURA. De los runs vivos de la nube a un latido por TRABAJADOR, con el paso real del job y las
 * tareas de su tanda. (PDA1012) Alex vio «undefined» como detalle: la fila no sabía su fase y el
 * texto salía de unos bytes que la nube no manda. El runner no publica qué tarea lleva cada
 * trabajador (sus latidos mueren con él), así que se dicen las de su tanda y no se inventa una.
 */
export function agentesDeRunsNube(runs: readonly RunDeLaNube[], ahoraMs: number = Date.now()): AgenteDeLaNube[] {
    const fuera: AgenteDeLaNube[] = [];
    for (const r of runs) {
        const n = Number(r.agentes);
        if (!Number.isFinite(n) || n <= 0 || r.run === undefined || r.run === null || String(r.run) === "") continue;
        const cola = typeof r.cola === "string" ? r.cola.split("/").pop() : undefined;
        const paso = typeof r.paso === "string" && r.paso ? r.paso : undefined;
        const hechos = Number(r.pasos_hechos);
        const total = Number(r.pasos_total);
        const pasos = Number.isFinite(hechos) && Number.isFinite(total) && total > 0 ? `${hechos} de ${total} pasos hechos` : undefined;
        // (2026-10-13) Un trabajador sin tarea no es un agente: como mucho, uno por tarea de su tanda.
        const nTareas = Array.isArray(r.tareas) ? r.tareas.filter((t) => typeof t === "string" && t).length : 0;
        const tope = Math.min(n, 32, nTareas > 0 ? nTareas : 32);
        const atasco = atascoDeRun(r.atasco);
        const jobDesde = typeof r.job_desde === "string" ? Date.parse(r.job_desde) : NaN;
        const pasoViejo =
            faseDePasoNube(paso) === "preparando" &&
            Number.isFinite(jobDesde) &&
            ahoraMs - jobDesde > MINUTOS_TOPE_PREPARACION * 60_000;
        for (let i = 0; i < tope; i += 1) {
            fuera.push({
                tarea: `nube/${String(r.run)}`,
                fase: pasoViejo ? "escribiendo" : faseDePasoNube(paso),
                ...(pasoViejo ? { pasoViejo } : {}),
                modelo: "nube-gh/trabajador",
                minutos: Number.isFinite(Number(r.minutos)) ? Number(r.minutos) : 0,
                donde: "nube-gh",
                cola,
                ...(paso ? { paso } : {}),
                ...(pasos ? { pasos } : {}),
                tareasDeTanda: Array.isArray(r.tareas) ? r.tareas.filter((t) => typeof t === "string" && t).slice(0, 24) : [],
                trabajador: i + 1,
                trabajadores: tope,
                ...(atasco ? { atasco } : {}),
            });
        }
    }
    return fuera;
}

/**
 * (2026-09-24) Alex: «vuelven a entrar 4 más… no sé de qué olas son». La ola de una
 * tarea viva, en corto («Ola 318 · Director de verdad»): primero las olas que se
 * ejecutan ahora (su título ya viene resuelto), si no la ola que declara su cola.
 */
export function olaDeTarea(
    d: Pick<DatosMedidores, "olasActivas" | "ejecutables">,
    id: string,
): string | undefined {
    const corta = (t: string) => t.split(":")[0].trim();
    for (const o of d.olasActivas ?? []) {
        if (o.tareas.some((t) => t.id === id)) return corta(o.titulo);
    }
    const ola = (d.ejecutables ?? []).find((t) => t.id === id)?.ola;
    return ola ? corta(tituloDeOla(ola)) : undefined;
}

/**
 * La ficha de una TAREA: qué tiene que hacer, con qué, y cómo va.
 *
 * Lo mismo que la del agente pero por el otro lado: aquí el sujeto es el trabajo. Lo que
 * más falta hacía es comparar lo que la tarea DECLARÓ que iba a tocar con lo que está
 * tocando de verdad: esa diferencia es la que nos ha costado horas toda la semana.
 */
export function fichaDeTarea(
    id: string,
    entrada: DatosMedidores["progreso"][string] | undefined,
    declarados: string[] | undefined,
    obra: { rama?: string; archivos?: string[]; ruta?: string } | undefined,
    repo?: string,
    latido?: DatosMedidores["latidos"][number],
    ola?: string,
): DatoDeFicha[] {
    const ficha: DatoDeFicha[] = [];
    ficha.push({ etiqueta: "Estado", valor: entrada?.estado ?? "sin empezar" });
    if (ola) ficha.push({ etiqueta: "Ola", valor: ola });
    if (latido) {
        ficha.push({ etiqueta: "Fase", valor: latido.fase });
        ficha.push({ etiqueta: "La escribe", valor: latido.modelo });
        ficha.push({
            etiqueta: "Dónde",
            valor: dondeLegible(latido.donde),
        });
    } else if (entrada?.modelo && entrada.modelo !== "-") {
        ficha.push({ etiqueta: "Último modelo", valor: entrada.modelo });
    }

    const dec = declarados ?? [];
    const tocados = obra?.archivos ?? [];
    if (dec.length) {
        ficha.push({ etiqueta: "Archivos declarados", valor: `${dec.length}` });
        for (const a of dec.slice(0, 8)) {
            // Lo que se declaró y no se ha tocado se marca: es la causa de rechazo más
            // frecuente, y verla a tiempo evita perder una hora de agente.
            const tocado = tocados.some((t) => t === a || t.endsWith(a) || a.endsWith(t));
            ficha.push({
                etiqueta: tocado ? "✓" : "·",
                valor: a,
                aviso: !tocado && tocados.length > 0,
            });
        }
    }
    if (tocados.length) {
        const extra = tocados.filter((t) => !dec.some((a) => a === t || t.endsWith(a)));
        if (extra.length) {
            ficha.push({
                etiqueta: "Toca sin declarar",
                valor: extra.slice(0, 5).join(", "),
                aviso: true,
            });
        }
    }
    if (entrada?.faltan?.length) {
        ficha.push({ etiqueta: "Alcance", valor: `faltan ${entrada.faltan.join(", ")}`, aviso: true });
    }

    if (obra?.rama ?? entrada?.rama) {
        const rama = obra?.rama ?? entrada?.rama;
        ficha.push({ etiqueta: "Rama", valor: rama!, enlace: enlaceDeRama(repo, rama) });
    }
    if (entrada?.sha) {
        ficha.push({
            etiqueta: "Commit",
            valor: entrada.sha.slice(0, 8),
            enlace: enlaceDeCommit(repo, entrada.sha),
        });
    }
    if (entrada?.revisor) {
        ficha.push({
            etiqueta: "Revisión",
            valor: entrada.revisor,
            aviso: entrada.revisor === "bloqueante",
        });
    }
    if (entrada?.motivo_vb) ficha.push({ etiqueta: "Motivo", valor: entrada.motivo_vb });
    if (typeof entrada?.segundos === "number" && entrada.segundos > 0) {
        ficha.push({ etiqueta: "Tiempo de agente", valor: `${Math.round(entrada.segundos / 60)} min` });
    }
    const fallidos = entrada?.modelos_fallidos ?? [];
    if (fallidos.length) {
        ficha.push({ etiqueta: "Modelos que no pudieron", valor: fallidos.slice(0, 6).join(", ") });
    }
    if (entrada?.nota) ficha.push({ etiqueta: "Nota", valor: entrada.nota });
    return ficha;
}

/** Bytes de log escritos, en palabras. Es la prueba de que un agente esta vivo de verdad. */
export function bytesLegibles(bytes?: number): string | undefined {
    if (!Number.isFinite(Number(bytes)) || Number(bytes) <= 0) return undefined;
    const n = Number(bytes);
    if (n < 1024) return `${n} B escritos`;
    if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB escritos`;
    return `${(n / (1024 * 1024)).toFixed(1)} MB escritos`;
}

interface IndiceAsuntos {
    asuntos: string;
    integrados: Set<string>;
    tokensAlnum: Set<string>;
    lineas: string[];
    cacheEnAsuntos: Map<string, boolean>;
    cacheIntegrados: Map<string, boolean>;
}

const MAX_CACHE_ASUNTOS = 4;
const CACHE_ASUNTOS: IndiceAsuntos[] = [];
const PATRON_TOKEN_ALNUM = /[A-Za-z0-9]+/g;
const PATRON_INTEGRADO_ASUNTO = /(?:^|·\s*)([A-Za-z0-9_-]+)\s*:/g;

function obtenerIndiceAsuntos(asuntos: string): IndiceAsuntos {
    const pos = CACHE_ASUNTOS.findIndex((c) => c.asuntos === asuntos);
    if (pos >= 0) {
        const hit = CACHE_ASUNTOS[pos];
        if (pos !== CACHE_ASUNTOS.length - 1) {
            CACHE_ASUNTOS.splice(pos, 1);
            CACHE_ASUNTOS.push(hit);
        }
        return hit;
    }

    const lineas = asuntos.split(/\r?\n/);
    const integrados = new Set<string>();
    for (const linea of lineas) {
        if (!linea.includes(":")) continue;
        PATRON_INTEGRADO_ASUNTO.lastIndex = 0;
        for (const m of linea.matchAll(PATRON_INTEGRADO_ASUNTO)) {
            if (m[1]) integrados.add(m[1]);
        }
    }

    const tokensAlnum = new Set<string>();
    PATRON_TOKEN_ALNUM.lastIndex = 0;
    for (const m of asuntos.matchAll(PATRON_TOKEN_ALNUM)) {
        tokensAlnum.add(m[0]);
    }

    const nuevo: IndiceAsuntos = {
        asuntos,
        integrados,
        tokensAlnum,
        lineas,
        cacheEnAsuntos: new Map(),
        cacheIntegrados: new Map(),
    };
    if (CACHE_ASUNTOS.length >= MAX_CACHE_ASUNTOS) CACHE_ASUNTOS.shift();
    CACHE_ASUNTOS.push(nuevo);
    return nuevo;
}

export function idEnAsuntos(id: string, asuntos: string): boolean {
    if (!id || !asuntos) return false;
    if (/^[A-Za-z0-9]+$/.test(id)) return obtenerIndiceAsuntos(asuntos).tokensAlnum.has(id);
    if (!asuntos.includes(id)) return false;
    const idx = obtenerIndiceAsuntos(asuntos);
    const cached = idx.cacheEnAsuntos.get(id);
    if (cached !== undefined) return cached;
    const escapado = id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const ok = new RegExp(`(^|[^A-Za-z0-9])${escapado}([^A-Za-z0-9]|$)`, "m").test(asuntos);
    idx.cacheEnAsuntos.set(id, ok);
    return ok;
}

/**
 * La misma marca de integración que reconoce el vigilante: el id debe ir al
 * inicio del asunto o después de `·`, y justo antes de `:`. Una mención suelta
 * en un asunto de reparto no demuestra que la tarea esté integrada.
 */
export function idIntegradoEnAsuntos(id: string, asuntos: string): boolean {
    if (!id || !asuntos) return false;
    if (/^[A-Za-z0-9_-]+$/.test(id)) return obtenerIndiceAsuntos(asuntos).integrados.has(id);
    if (!asuntos.includes(id)) return false;
    const idx = obtenerIndiceAsuntos(asuntos);
    const cached = idx.cacheIntegrados.get(id);
    if (cached !== undefined) return cached;
    const escapado = id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const patron = new RegExp(`(?:^|·\\s*)${escapado}\\s*:`);
    const ok = idx.lineas.some((asunto) => patron.test(asunto));
    idx.cacheIntegrados.set(id, ok);
    return ok;
}

/** Estados con los que el vigilante NO relanza nada solo: aquí tampoco cuentan como listas. */
const ABIERTOS = new Set(["pendiente", ""]);

/**
 * Las que el enjambre cogería AHORA si se le suelta. Es la misma regla que
 * `scripts/puente/vigilante_logica.seleccionar_pendientes`, y tiene que serlo: si
 * aquí se usara otra, el medidor diría 78 listas mientras el vigilante coge 4, y
 * no habría forma de saber cuál de los dos miente.
 *
 * Tres filtros, los tres del vigilante:
 *   1. solo colas FUENTE — `cola-auto-*` son copias de ejecución que el propio
 *      enjambre genera al relanzar, no demanda nueva;
 *   2. sin estado que lo impida (bloqueada, rechazada, commit… no se relanzan);
 *   3. fuera lo que ya figura en un commit de `main`, aunque nadie actualizara su
 *      estado. Eso es lo que inflaba la cuenta: 74 tareas de olas viejas, hechas y
 *      publicadas hace semanas, sin entrada en progreso.json.
 */
/**
 * Un latido por TAREA, con cuántos agentes hay sobre ella. PURA.
 *
 * (2026-09-22) El medidor de tareas en curso pintaba una fila por latido, es decir por
 * AGENTE: una tarea con cuatro agentes salía cuatro veces y el número de tareas era, por
 * construcción, el número de agentes. Se queda el latido que más ha avanzado en la fase
 * (el que más minutos lleva), que es el que cuenta la historia de la tarea.
 */
export function agruparPorTarea<T extends { tarea: string; minutos: number }>(
    latidos: T[],
): { latido: T; agentes: number }[] {
    const porTarea = new Map<string, { latido: T; agentes: number }>();
    for (const l of latidos ?? []) {
        const previo = porTarea.get(l.tarea);
        if (!previo) {
            porTarea.set(l.tarea, { latido: l, agentes: 1 });
            continue;
        }
        previo.agentes += 1;
        if (l.minutos > previo.latido.minutos) previo.latido = l;
    }
    return [...porTarea.values()];
}

/** El estado con el que se marca una tarea que no se puede coger porque espera a otra. */
export const ESPERA_A_OTRA = "espera a otra tarea";

/**
 * Qué dependencias le faltan a una tarea para poder empezar. PURA.
 *
 * Vale [] cuando no depende de nada o cuando todas están integradas. (2026-10-08) La regla es
 * la del orquestador y la del vigilante, no una propia (`cadenas.ts`): una dependencia solo deja
 * de frenar cuando ELLA o una SUCESORA de su cadena está en main. Antes «sustituida»,
 * «descartada» y «rechazada» se daban por cumplidas (el caso JF1 del 2026-09-22) y Genesis
 * enseñaba «RM7 · se puede coger ya» con RM6 rehaciéndose en RM6b: el orquestador no la iba a
 * coger nunca. Una dependencia que no va a llegar no se esconde: frena, y «Bloqueadas» dice que
 * no tiene salida para repararla o borrarla. Una que no existe en el progreso también frena
 * (`p318Jb` esperando a un `p318I` que nunca se creó).
 */
export function dependenciasQueFaltan(
    depende: string[] | undefined,
    progreso: Record<string, { estado?: string } | undefined>,
    asuntosDeMain?: string | null,
    otrosIds: Iterable<string> | IndiceCadenas = [],
): string[] {
    if (!depende?.length) return [];
    const indice = esIndiceCadenas(otrosIds) ? otrosIds : indexarCadenas([...Object.keys(progreso), ...otrosIds]);
    const enMain = (id: string) => typeof asuntosDeMain === "string" && idIntegradoEnAsuntos(id, asuntosDeMain);
    return depende.filter((dep) => {
        const id = String(dep || "").trim();
        if (!id) return false;
        return !estadoDeDependencia(id, (k) => progreso[k]?.estado, indice, enMain).cumplida;
    });
}

/**
 * (PDA1012) PURA. Ordena las que esperan a otra tarea en el orden en que se irán soltando: primero
 * las que solo esperan a algo de FUERA de esta lista (turno 1), después las que esperan a una de
 * turno 1 (turno 2), etc. Dentro de un turno, el orden de su cola. Un ciclo no cuelga: se corta.
 */
export function ordenarEsperas<T extends { id: string; esperaA?: string[] }>(atadas: readonly T[]): (T & { turno: number })[] {
    const porId = new Map(atadas.map((t) => [t.id, t] as const));
    const turnos = new Map<string, number>();
    const turnoDe = (id: string, pila: Set<string>): number => {
        const hecho = turnos.get(id);
        if (hecho !== undefined) return hecho;
        if (pila.has(id)) return 1;
        pila.add(id);
        const t = porId.get(id);
        let turno = 1;
        for (const dep of t?.esperaA ?? []) {
            if (porId.has(dep)) turno = Math.max(turno, turnoDe(dep, pila) + 1);
        }
        pila.delete(id);
        turnos.set(id, turno);
        return turno;
    };
    return atadas
        .map((t, i) => ({ t, i, turno: turnoDe(t.id, new Set()) }))
        .sort((a, b) => a.turno - b.turno || a.i - b.i)
        .map(({ t, turno }) => ({ ...t, turno }));
}

/**
 * (PDA1012) PURA. «Por dónde va» una tarea de la que otra depende, en una frase corta: si un agente
 * la escribe ahora (y dónde), su estado en el progreso, si a su vez espera a otra o si se puede
 * coger ya. Nunca devuelve vacío.
 */
export function vaPorDe(
    id: string,
    d: Pick<DatosMedidores, "progreso" | "latidos" | "ejecutables" | "titulos">,
): string {
    const vivo = (d.latidos ?? []).find((l) => l.tarea === id);
    if (vivo) {
        const fase = String(vivo.fase || "trabajando").toLowerCase();
        return `«${fase}» en ${(vivo.donde ?? "mac") === "mac" ? "la Mac" : dondeCorto(vivo.donde)}`;
    }
    const e = d.progreso[id];
    const estado = String(e?.estado ?? "");
    const ej = (d.ejecutables ?? []).find((t) => t.id === id);
    if (ej?.esperaA?.length) return `la cola: a su vez espera a ${ej.esperaA.join(", ")}`;
    if (ej) return "la cola: se puede coger ya";
    if (!e && !d.titulos?.[id]) return "ningún sitio: no existe en ninguna cola (míralo en «Bloqueadas»)";
    switch (estado) {
        case "":
        case "pendiente":
            return "la cola, pendiente";
        case "en_curso":
            return "en curso";
        case "reasignada":
            return /oracle/i.test(String((e as { medio?: string } | undefined)?.medio ?? e?.nota ?? "")) ? "el A1 de Oracle (prestada)" : "otro medio (reasignada)";
        case "esperando_aprobacion":
        case "pendiente_aprobacion":
            return "tu visto bueno (rama lista)";
        case "commit":
        case "hecho":
            return "integrada (se soltará en la próxima vuelta del vigilante)";
        default:
            return estado.startsWith("fallo") || estado === "conflicto" || estado === "interrumpida"
                ? `«${estado}»: la retoma el revisor de bloqueadas`
                : `«${estado}»`;
    }
}

/**
 * Las tareas que se pueden coger AHORA.
 *
 * (2026-09-22) Aquí faltaba lo más importante y por eso Genesis mentía en la cara:
 * enseñaba «LISTAS PARA TRABAJAR 7 · 7 se pueden coger ya · el enjambre las va cogiendo
 * por tandas» mientras RM5, RM6, RM7, RM8, JF2, p318Jb y p318Jc estaban TODAS esperando a
 * otra tarea (RM5 espera a RM3, que falló, y a RM4, que fue rechazada; p318Jb espera a un
 * p318I que no existe). Cero de las siete se podían coger. Con un agente trabajando y
 * siete «listas» en pantalla, lo que se ve es un enjambre averiado; lo que había era una
 * cadena rota y un medidor que no miraba las dependencias.
 *
 * Las bloqueadas salen igual, pero marcadas: esconderlas sería cambiar una mentira por
 * otra. Quien mira necesita ver que hay trabajo definido Y que no puede arrancar.
 */
export function ejecutablesDeColas(
    colas: { id: string; titulo?: string; ola?: string; cola?: string; dependencias?: string[] }[],
    progreso: Record<string, { estado?: string } | undefined>,
    asuntosDeMain: string,
): { id: string; titulo: string; ola?: string; esperaA?: string[] }[] {
    const vistos = new Set<string>();
    const salida: { id: string; titulo: string; ola?: string; esperaA?: string[] }[] = [];
    const indiceCadenas = indexarCadenas([
        ...Object.keys(progreso),
        ...colas.map((t) => t.id).filter(Boolean),
    ]);
    for (const t of colas) {
        if (!t.id || vistos.has(t.id)) continue;
        if ((t.cola ?? "").startsWith("auto-")) continue;
        // (2026-10-08) Las colas de imaginación tampoco: el vigilante no las lee (`es_cola_de_codigo`),
        // así que aquí salían «7 se pueden coger ya» mientras «Buscar más capacidad» veía 0
        // listas para la Mac. Si la misma tarea vive también en una cola de código, cuenta esa.
        if ((t.cola ?? "").startsWith("suenos-")) continue;
        vistos.add(t.id);
        if (!ABIERTOS.has(progreso[t.id]?.estado ?? "")) continue;
        if (idIntegradoEnAsuntos(t.id, asuntosDeMain)) continue;
        const faltan = dependenciasQueFaltan(t.dependencias, progreso, asuntosDeMain, indiceCadenas);
        salida.push({
            id: t.id,
            titulo: t.titulo ?? "",
            ola: t.ola,
            ...(faltan.length ? { esperaA: faltan } : {}),
        });
    }
    return salida;
}

/**
 * Una ola en marcha. (2026-09-23) Alex: «tampoco aparecen las olas activas en el medidor…
 * cada ola, gente y tarea debe mostrar un título y descripción clara con información de
 * archivos en proceso y cambios realizados y estado del progreso, verificación y etapa».
 * El medidor «Ola activa» era un rótulo sin filas que decía «ninguna» con cuatro agentes
 * trabajando en la nube: el campo que lo alimentaba no lo rellenaba nadie.
 */
export interface OlaActiva {
    /** Título legible: «Ola 363», «Ola Dream 2026-09-22 · …». */
    titulo: string;
    /** Archivo de cola, sin ruta. */
    cola: string;
    /** Dónde se ejecuta: «mac» o el medio de nube («nube-gh»). */
    medio: string;
    /** Agentes trabajando en ella ahora mismo (medidos, no supuestos). */
    agentes: number;
    minutos?: number;
    run?: string;
    enlace?: string;
    /** ¿Se sabe qué tarea lleva cada agente? En la nube no: el runner no deja leerse. */
    asignacionConocida: boolean;
    tareas: { id: string; titulo: string; descripcion?: string; archivos?: string[] }[];
}

/** (MAG1120) Un nodo con disco medido, de `~/.starseed/capacidades-nodos.json`. */
export interface NodoAlmacenamiento {
    id: string;
    nombre: string;
    medio: string;
    /** NaN cuando el medio no tiene «libre» propio que se pueda leer (Drive: solo se sabe lo que ocupa StarSeed). */
    discoLibreGb: number;
    almacen: string[];
    /** DIR1125O: capacidad total, para qué es ese medio y cuánto ocupa StarSeed en él (si se sabe). */
    discoTotalGb?: number;
    rol?: string;
    usoGb?: number;
    /** (ALC1125J) Solo en el almacén USB de la Maggabox: si está montado y desde cuándo se midió. */
    conectado?: boolean;
    desde?: string;
    /** (MED1126A) Discos del nodo (Maggabox: interno principal y externo secundario). */
    discos?: DiscoNodo[];
}

/** (MED1126A) Un disco de un nodo, tal como lo da el recolector. */
export interface DiscoNodo {
    rol: "principal" | "secundario";
    punto?: string;
    /** NaN si no se pudo medir. */
    libreGb: number;
    totalGb?: number;
    /** «ok», «aviso» (ámbar: sin montar, SMART dudoso) o «error» (rojo: errores de E/S). */
    estado: "ok" | "aviso" | "error";
    montado?: boolean;
    errores?: number;
    smart?: string;
    /** (ALC1125J) Cuándo se conectó o desconectó ese disco, si el recolector lo sabe. */
    desde?: string;
}

export interface DatosMedidores {
    progreso: Record<
        string,
        {
            estado?: string;
            nota?: string;
            t?: string;
            modelo?: string;
            /** Los modelos que se probaron ANTES del que trabajó: el rastro del enrutado. */
            modelos_fallidos?: string[];
            segundos?: number;
            rama?: string;
            sha?: string;
            revisor?: string;
            motivo_vb?: string;
            faltan?: string[];
            intento?: number;
        }
    >;
    titulos: Record<string, string>;
    /** (2026-09-21) `quietoSegundos`, `bytesLog`, `cola` y `medio` los leia ya
     *  `leerLatidos` y la ruta los tiraba, asi que el medidor de agentes no tenia con que
     *  distinguirse del de tareas. Sin ellos no se puede decir si un agente escribe o
     *  lleva rato callado, que es la unica pregunta interesante sobre un agente. */
    latidos: {
        tarea: string;
        fase: string;
        modelo: string;
        minutos: number;
        donde: string;
        proveedor?: string;
        quietoSegundos?: number;
        bytesLog?: number;
        cola?: string;
        medio?: string;
        /** Título legible (solo lo traen los latidos externos de `latido_externo.py`). */
        titulo?: string;
        /** (2026-09-29) Qué hace la imaginación profunda dentro de «analizando». */
        subfase?: string;
        /** (PDA1012) Nube de GitHub: el paso REAL del job («Enjambre», «Entregar…») y su avance. */
        paso?: string;
        pasos?: string;
        /** (PDA1012) Nube de GitHub: las tareas de la tanda del run y qué trabajador es este. */
        tareasDeTanda?: string[];
        trabajador?: number;
        trabajadores?: number;
        /** (PDA1012) Otro medio (el A1 de Oracle): segundos desde su último latido en el bus. */
        latidoHaceS?: number;
        /** (2026-10-13) Nube de GitHub: el atasco que vio el vigía de runs y lo que hace el director. */
        atasco?: { tipo: string; motivo: string; cancelar: boolean };
        /** (2026-10-13) Nube de GitHub: paso de preparación viejo en un job que ya pasó todos sus topes. */
        pasoViejo?: boolean;
        /** (ALT1022C) Sesión de Claude Code en la nube: su URL. */
        url?: string;
        /** (CRM1024K) Hilo de Cloudroom parado según la última pasada de `seguir`: «cupo» (su proveedor
         *  cortó con 429), «modelo» (su modelo no existe para la cuenta) o «terminado». */
        parado?: string;
        /** (CRM1024K) Veces que MetaGenesis reanudó el hilo (mismo hilo: no gasta otro del cupo). */
        reanudaciones?: number;
        /** (MED1113A) Proceso de la dirección: de dónde salió su última señal medida, su árbol (con «~») y su rama. */
        senal?: string;
        arbol?: string;
        rama?: string;
    }[];
    /**
     * Inventario de contenedores en la nube, tal como lo escribe
     * `scripts/puente/contenedores_nube.py` en `mando/contenedores.json`.
     *
     * (2026-09-22) Alex: «debe incluir toda la información de cada servicio y proveedor de
     * los contenedores en la nube disponibles para que los directores de los agentes
     * también usen esa información para enrutar procesos». Es el MISMO archivo que lee el
     * director de la nube para decidir dónde desplegar: la pantalla y la decisión salen
     * del mismo sitio, que es justo lo que antes no pasaba (el director llevaba sus topes
     * escritos a mano).
     */
    /**
     * Tokens por segundo de Genesis. Lo escribe `tokens_por_segundo.py` leyendo
     * contadores que ya están en disco, sin preguntar a ninguna API.
     */
    tokens?: {
        generado?: string;
        intervalo_s?: number;
        ahora?: { fuentes: Record<string, number>; total: number; segundos: number } | null;
        un_minuto?: { fuentes: Record<string, number>; total: number; segundos: number } | null;
        diez_minutos?: { fuentes: Record<string, number>; total: number; segundos: number } | null;
        fuentes?: { id: string; nombre: string }[];
        sin_contador?: { id: string; nombre: string; porque: string; agentes?: number }[];
        resumen?: string;
    } | null;
    /** (2026-09-27) Lo que Alex declara de su crédito de Claude en la nube (claude.ai →
     *  Ajustes → Uso) en `~/.starseed/credito-claude-nube.json`. No hay API: se dice así. */
    creditoClaude?: ConfigCreditoClaude | null;
    /** (2026-10-04) Los LÍMITES DEL PLAN de Claude (sesión ~5 h, semanal y opcionalmente
     *  modelo concreto) leídos desde `~/.starseed/limites-claude.json`. No hay API: la
     *  dirección los toma manualmente desde claude.ai → Uso y los guarda con
     *  `scripts/puente/limites_claude.py declarar …`. */
    limitesClaude?: unknown;
    /** (1103 · U) `starseed_memory_root/mando/potenciar.json` (`scripts/puente/potenciar_capacidad.py`). */
    potenciar?: {
        activos?: Record<string, { hasta?: number; desde?: number } | undefined>;
        mantener?: Record<string, { hasta?: number } | undefined>;
        preguntas?: Record<string, { t?: number; detalle?: string; gasto?: string; nombre?: string } | undefined>;
    } | null;
    contenedores?: {
        generado?: string;
        contenedores: {
            id: string;
            servicio: string;
            proveedor: string;
            estado: string;
            maquina: string;
            jobs_simultaneos: number;
            agentes_por_job: number;
            agentes_ahora: number;
            runs_ahora: number;
            agentes_libres: number;
            coste: string;
            detalle: string;
            falta: string;
            siguiente_paso: string;
            lanza: string;
            desplegable: boolean;
        }[];
        resumen?: {
            contenedores?: number;
            usables?: number;
            agentes_ahora?: number;
            agentes_libres?: number;
            agentes_tope?: number;
            por_hacer?: number;
        };
    } | null;
    commitsSinPublicar: { sha: string; asunto: string; fecha?: string }[];
    /** (2026-10-08) Los del repo de Astraura 1.58: la pastilla ya los sumaba y la lista no. */
    commitsSinPublicarAstraura?: { sha: string; asunto: string; fecha?: string }[];
    /** (2026-09-23) El diario de la publicación en curso o la última (`publicacion-estado.json`). */
    publicacion?: {
        estado: string;
        empezado?: string;
        terminado?: string | null;
        resumen?: string;
        pasos: { titulo: string; estado: string; detalle?: string }[];
    } | null;
    /** (2026-10-08) Estado de la AUTOPUBLICACIÓN (`~/.starseed/produccion/autopublicar-estado.json`). */
    autopublicacion?: {
        activa: boolean;
        fase?: string;
        detalle?: string;
        /** Última publicación hecha por la autopublicación (ms). */
        ultimaMs?: number;
        /** (MED1111E) Cuándo anotó la autopublicación su fase actual (ms): sin él no se sabe si «ci» sigue vivo. */
        actualizadoMs?: number;
    } | null;
    /** (MED1111E) El carril de Claude y la puerta de integración: lo que corre ahora y lo que acaba de terminar. */
    enMarcha?: EnMarcha | null;
    /** `esperaA`: las dependencias que le faltan. Si viene, la tarea NO se puede coger. */
    ejecutables: { id: string; titulo: string; ola?: string; esperaA?: string[] }[];
    /** Asuntos recientes de `main`; ausente si Git no pudo leerse. */
    asuntosDeMain?: string | null;
    proveedores: { id: string; estado: string; motivo?: string }[];
    olaActiva?: string;
    /** (2026-09-23) Las olas que se ejecutan AHORA, en cualquier medio, con sus tareas. */
    olasActivas?: OlaActiva[];
    /** El encargo de cada tarea, en una o dos frases (primer párrafo útil del prompt). */
    descripciones?: Record<string, string>;
    /** (2026-09-23) Las integradas, leídas de `main`: commits, archivos y dónde vive hoy lo
     *  que implementaron. Solo se calcula cuando se abre ese medidor (cuesta un `git show`). */
    integradas?: {
        total: number;
        lista: {
            id: string;
            titulo: string;
            ola?: string;
            fecha: string;
            commits: {
                sha: string;
                fecha: string;
                asunto: string;
                clase: "integración" | "trabajo del agente";
                archivos: ArchivoCambiado[];
            }[];
            ubicaciones: Ubicacion[];
        }[];
    } | null;
    /** ¿Hay orquestador vivo? ¿Está el enjambre en pausa? Sin esto, «13 listas y 0 agentes»
     *  no se puede explicar, y un número sin explicación parece una avería aunque no lo sea. */
    enjambreVivo?: boolean;
    enjambrePausado?: boolean;
    disco?: { libreGb: number; usadoPct: number };
    memoria?: { libreMb: number; swapMb: number };
    /** (MAG1120) Fichas de disco por nodo, leídas de `~/.starseed/capacidades-nodos.json`. */
    almacenamiento?: { nodos: NodoAlmacenamiento[] } | null;
    /** (2026-09-22) Lo que cada tarea viva está tocando AHORA en su worktree, y su
     *  historial de mensajes. Lo lee la ruta (toca disco) y aquí solo se pinta. */
    obras?: Record<string, { rama?: string; archivos?: string[]; ruta?: string }>;
    /** (2026-10-09) Procesos que ESCRIBEN ahora en esta Mac, por tarea (`opencode run` o
     *  `codex exec` sobre `starseed-wt/<id>`), leídos de `ps`. `null` = no se pudo leer:
     *  entonces no se acusa a nadie de fantasma. */
    escritores?: Record<string, { pid: number; minutos: number }> | null;
    /** (2026-10-09) Tareas cuyo latido decía «escribiendo» sin proceso: ya quitadas de `latidos`. */
    fantasmas?: string[];
    /** (2026-10-09) Decisiones del director aún sin aplicar (`progreso-correcciones.json`). */
    correcciones?: Record<string, { estado?: string; nota?: string; t?: string }>;
    /** (2026-10-10, OPB1011) La última pasada del revisor automático de bloqueadas
     *  (`starseed_memory_root/olas/revisor-bloqueadas.json`). */
    revisorBloqueadas?: EstadoRevisorBloqueadas | null;
    historiales?: Record<string, SucesoDeFila[]>;
    /** Archivos que la cola DECLARÓ para cada tarea, para poder comparar con los tocados. */
    declarados?: Record<string, string[]>;
    /** Dueño del repo en GitHub, para poder enlazar ramas y commits. */
    repoGitHub?: string;
    /** Fila operativa opcional de tareas activas en colas. */
    fila?: FilaContable[];
    /** (2026-10-06) Medidores de crédito por terminal, MC1007F. */
    creditosPago?: DocCreditos | null;
    /** (2026-12-09) Registro crudo de hilos de Cloudroom (`~/.starseed/cloudroom-hilos.json`),
     *  para cruzar con extras.creditos.por_hilo en `construirResumenMedios`. */
    cloudroomRegistro?: Array<{
        tarea?: unknown;
        hilo?: unknown;
        t?: unknown;
        harness?: unknown;
        modelo?: unknown;
        rama_pedida?: unknown;
        final?: unknown;
        visto?: unknown;
        reanudaciones?: unknown;
    }> | null;
    /** (GEM1119D) Créditos completos de Antigravity (`agy`): catálogo y uso de `~/.starseed/`.
     *  Lo lee la ruta con `leerAntigravity`; `null` = todavía no hay archivos (sin medir aún). */
    antigravity?: ResumenAntigravity | null;
    /** (IMG1024B) Propuestas de la imaginación (todas) y sus ajustes, con el ámbito pedido en `?ambito=`.
     *  `null` = no se pudieron leer: la pastilla dice «sin datos». Lo lee la ruta con `leerPropuestas`. */
    imaginacion?: {
        propuestas: PropuestaImaginacion[];
        ajustes: AjustesAutodesarrollo;
        ambito: AmbitoPropuesta | "todos";
        filtro_astraura?: FiltroAstraura;
    } | null;
    /** (2026-11-05, VER1105D) Estado del director de lanzamientos (Centro de Versiones).
     *  Lo lee la ruta desde `~/.starseed/produccion/lanzamientos-estado.json`. */
    lanzamientosEstado?: {
        fase: string;
        detalle?: string;
        version?: string;
        pasos?: { fase: string; t: number; detalle?: string }[];
        jobs?: { medio: string; job: string; estado: string; url?: string; inicio?: string; fin?: string }[];
        medios?: Record<string, { estado: string; faltan?: string[]; pequenos?: string[] }>;
        run_url?: string;
        release_url?: string;
        historial?: { t: number; tipo: string; version?: string }[];
        pausado?: boolean;
        tono?: "normal" | "aviso" | "peligro";
    } | null;
    /** (CAP1119E) Estado de la búsqueda de capacidad (`~/.starseed/buscar-capacidad.json`). */
    buscarCapacidad?: {
        resumen: string;
        lineas: string[];
        sumados: number;
        hechas: string[];
        en_curso: boolean;
        error?: string;
        visto?: string;
    } | null;
}

const FASE_VERIFICANDO: Record<string, string> = {
    tsc: "pasando tsc ahora mismo",
    tests: "pasando las pruebas ahora mismo",
    revision: "en revisión ahora mismo",
    integrando: "puertas en verde: integrando en main",
    "esperando-memoria": "aún sin verificar: esperando memoria para compilar",
    escribiendo: "aún sin verificar: está escribiendo",
    analizando: "imaginación profunda: leyendo y analizando (no escribe código)",
};

/**
 * En qué punto de la VERIFICACIÓN está una tarea, dicho en castellano. Sale del estado que
 * dejó el orquestador en progreso.json y, si la tarea está viva, de la fase de su latido.
 * `aviso` marca lo que merece mirarse (falló, la rechazaron, no llegará). PURA.
 */
export function verificacionDe(
    entrada: DatosMedidores["progreso"][string] | undefined,
    fase?: string,
): { texto: string; aviso: boolean } {
    const estado = (entrada?.estado ?? "").toLowerCase();
    const sha = entrada?.sha ? ` (${entrada.sha.slice(0, 8)})` : "";
    const motivo = entrada?.motivo_vb ? `: ${entrada.motivo_vb}` : "";
    if (TERMINALES.has(estado)) return { texto: `puertas en verde e integrada en main${sha}`, aviso: false };
    if (estado === "informe") return { texto: "imaginación profunda: informe escrito, sin código que integrar (lo verifica un supervisor Claude)", aviso: false };
    if (estado === "rechazada") return { texto: `rechazada${motivo || " por la revisión"}`, aviso: true };
    if (estado === "bloqueante") return { texto: `la revisión puso una pega bloqueante${motivo}`, aviso: true };
    if (estado.startsWith("fallo")) {
        return { texto: `${estado.replace(/_/g, " ")}: no pasó sus puertas`, aviso: true };
    }
    if (estado === "pendiente_aprobacion" || estado === "esperando_aprobacion") {
        return {
            texto: `puertas en verde · esperando visto bueno${entrada?.revisor ? ` de ${entrada.revisor}` : ""}`,
            aviso: false,
        };
    }
    if (estado === "sustituida" || estado === "descartada") {
        return { texto: `${estado}: no se integrará`, aviso: true };
    }
    const f = (fase ?? "").toLowerCase();
    if (FASE_VERIFICANDO[f]) return { texto: FASE_VERIFICANDO[f], aviso: false };
    return { texto: "aún sin verificar", aviso: false };
}

/**
 * Las filas del medidor «Ola activa»: una por ola —qué es, dónde corre, quién la trabaja y
 * cuánto lleva— y detrás una por cada una de sus tareas, con su encargo, su alcance, los
 * archivos que tiene abiertos, los cambios que ya dejó, su verificación y su etapa. Nada se
 * rellena a ojo: lo que no se puede saber se dice que no se sabe. PURA.
 */
export function filasDeOlasActivas(d: DatosMedidores, repo?: string): FilaMedidor[] {
    const filas: FilaMedidor[] = [];
    for (const ola of d.olasActivas ?? []) {
        const hijas: FilaMedidor[] = [];
        let integradas = 0;
        let informes = 0;
        let enCurso = 0;
        let paradas = 0;
        for (const t of ola.tareas) {
            const e = d.progreso[t.id];
            const estado = e?.estado ?? "";
            const latido = d.latidos.find((l) => l.tarea === t.id);
            const verif = verificacionDe(e, latido?.fase);
            if (TERMINALES.has(estado)) integradas += 1;
            else if (estado === "informe") informes += 1;
            else if (verif.aviso) paradas += 1;
            else if (latido) enCurso += 1;

            let estadoFila: string;
            let etapa: string;
            let porcentaje: number | undefined;
            if (TERMINALES.has(estado)) {
                estadoFila = "integrada";
                etapa = "integrada";
                porcentaje = 100;
            } else if (estado === "informe") {
                // Imaginación profunda terminada: su «entrega» es un informe, no un commit.
                estadoFila = "informe escrito";
                etapa = "informe";
                porcentaje = 100;
            } else if (latido) {
                const a = avanceDe(latido.fase, estado);
                estadoFila = "en curso";
                etapa = a.etapa ?? latido.fase;
                porcentaje = a.porcentaje;
            } else if (verif.aviso) {
                estadoFila = estado.replace(/_/g, " ");
                etapa = "parada";
            } else if (!ola.asignacionConocida) {
                estadoFila = "en el run de la nube";
                etapa = "sin dato en vivo";
            } else {
                estadoFila = "por empezar";
                etapa = "en cola";
                porcentaje = 0;
            }

            const descripcion = t.descripcion || d.descripciones?.[t.id] || "";
            const obra = d.obras?.[t.id];
            const alcance = t.archivos?.length ? t.archivos : d.declarados?.[t.id] ?? [];
            const enProceso = obra?.archivos ?? [];
            const rama = obra?.rama ?? e?.rama;
            const ficha: DatoDeFicha[] = [
                { etiqueta: "Ola", valor: ola.titulo },
                { etiqueta: "Encargo", valor: descripcion || "la cola no trae descripción" },
                { etiqueta: "Alcance declarado", valor: alcance.length ? alcance.join(", ") : "no declara archivos" },
                {
                    etiqueta: "Archivos en proceso",
                    valor: enProceso.length
                        ? enProceso.join(", ")
                        : !ola.asignacionConocida && !TERMINALES.has(estado)
                          ? "no se ven hasta que el run entrega: GitHub no deja leer un runner en marcha"
                          : latido
                            ? "ninguno tocado todavía en su árbol de trabajo"
                            : "ninguno abierto ahora",
                },
                {
                    etiqueta: "Cambios realizados",
                    valor: e?.sha
                        ? `commit ${e.sha.slice(0, 8)}${rama ? ` en ${rama}` : ""}`
                        : rama
                          ? `rama ${rama}, sin commit todavía`
                          : "ninguno todavía",
                    enlace: e?.sha && repo ? `https://github.com/${repo}/commit/${e.sha}` : undefined,
                },
                { etiqueta: "Verificación", valor: verif.texto, aviso: verif.aviso },
                { etiqueta: "Etapa", valor: etapa },
            ];
            const agente = latido?.modelo ?? e?.modelo;
            if (agente) {
                ficha.push({ etiqueta: "Agente", valor: `${agente}${latido?.donde ? ` · ${latido.donde}` : ""}` });
            }
            if (e?.intento && e.intento > 1) {
                ficha.push({
                    etiqueta: "Intento",
                    valor: `${e.intento}${e.modelos_fallidos?.length ? ` · antes probaron: ${e.modelos_fallidos.join(", ")}` : ""}`,
                });
            }
            hijas.push({
                id: t.id,
                titulo: `↳ ${t.id} · ${t.titulo || "sin título"}`,
                estado: estadoFila,
                etapa,
                porcentaje,
                porque: descripcion || verif.texto,
                quien: latido ? `${latido.modelo} · ${latido.donde}` : ola.asignacionConocida ? undefined : ola.medio,
                desde: latido ? `${latido.minutos} min` : undefined,
                ficha,
                historial: d.historiales?.[t.id]?.slice(0, 4),
                acciones: [],
                historica: false,
            });
        }
        const n = ola.tareas.length;
        const resto = n - integradas - informes - enCurso - paradas;
        filas.push({
            id: `ola:${ola.cola}`,
            titulo: ola.titulo,
            estado: "en marcha",
            etapa: ola.medio === "mac" ? "en la Mac" : `en ${ola.medio}`,
            porcentaje: n ? Math.round(((integradas + informes) / n) * 100) : 0,
            porque:
                `${n} tarea(s): ${integradas} integrada(s)${informes ? ` · ${informes} informe(s) de imaginación` : ""} · ${enCurso} en curso · ${paradas} parada(s) · ` +
                `${resto} ${ola.asignacionConocida ? "por empezar" : "en el run, sin dato en vivo"}`,
            quien: `${ola.agentes} agente(s) · ${ola.medio}`,
            desde: ola.minutos !== undefined ? `${ola.minutos} min` : undefined,
            enlace: ola.enlace,
            ficha: [
                { etiqueta: "Cola", valor: ola.cola },
                { etiqueta: "Dónde corre", valor: ola.medio === "mac" ? "la Mac" : ola.medio },
                {
                    etiqueta: "Agentes",
                    valor: ola.asignacionConocida
                        ? `${ola.agentes} trabajando; cada tarea dice quién la lleva`
                        : `${ola.agentes} trabajando; qué tarea lleva cada uno no se sabe hasta que el run entrega`,
                },
                ...(ola.run ? [{ etiqueta: "Run", valor: ola.run, enlace: ola.enlace }] : []),
                { etiqueta: "Avance", valor: `${integradas} de ${n} integradas en main` },
            ],
            acciones: [],
            historica: false,
        });
        filas.push(...hijas);
    }
    return filas;
}

/** «363» → «Ola 363»; un título ya escrito se deja como está. PURA. */
export function tituloDeOla(ola: string | undefined): string {
    const limpio = (ola ?? "").trim();
    if (!limpio) return "ola sin nombre";
    return /^\d+$/.test(limpio) ? `Ola ${limpio}` : limpio;
}

/**
 * Las olas que la Mac ejecuta AHORA: las colas que laten sus agentes, con todas las tareas
 * de cada cola —también las que aún nadie ha cogido—. Una cola sin latidos no es una ola en
 * marcha aunque le queden tareas: eso es «Listas». PURA.
 */
export function olasDeLaMac(
    colas: { id: string; ola: string; titulo: string; cola?: string; archivos?: string[]; descripcion?: string }[],
    latidos: { tarea: string; cola?: string; minutos?: number }[],
): OlaActiva[] {
    const norm = (c: string) => c.replace(/^.*\//, "").replace(/^cola-/, "").replace(/\.json$/, "");
    const porCola = new Map<string, { agentes: number; minutos: number }>();
    for (const l of latidos) {
        const c = l.cola ? norm(l.cola) : colas.find((t) => t.id === l.tarea)?.cola;
        if (!c) continue;
        // Los agentes de fuera (Claude en Cowork, Hermes…) laten en `externo-*`: salen en
        // Agentes y Tareas, pero no son una ola de la Mac con tareas que integrar.
        if (c.startsWith("externo-")) continue;
        const previo = porCola.get(c) ?? { agentes: 0, minutos: 0 };
        porCola.set(c, { agentes: previo.agentes + 1, minutos: Math.max(previo.minutos, l.minutos ?? 0) });
    }
    return [...porCola.entries()].map(([c, v]) => {
        const tareas = colas.filter((t) => t.cola !== undefined && norm(t.cola) === c);
        return {
            titulo: tituloDeOla(tareas[0]?.ola ?? c),
            cola: c,
            medio: "mac",
            agentes: v.agentes,
            minutos: v.minutos,
            asignacionConocida: true,
            tareas: tareas.map((t) => ({ id: t.id, titulo: t.titulo, descripcion: t.descripcion, archivos: t.archivos })),
        };
    });
}

const vacios: DatosMedidores = {
    progreso: {},
    titulos: {},
    latidos: [],
    commitsSinPublicar: [],
    ejecutables: [],
    proveedores: [],
};

/** Cuenta por fase de los latidos vivos; ordena más → menos. Puro. */
export function resumenTokensConLatidos(latidos?: DatosMedidores["latidos"]): { texto: string; escribiendo: number; sinLatidos: boolean } {
    const vivos = latidos ?? [];
    const sinLatidos = vivos.length === 0;
    const porFase = new Map<string, number>();
    for (const l of vivos) {
        const fase = (l.fase ?? "").toLowerCase();
        if (!fase) continue;
        porFase.set(fase, (porFase.get(fase) ?? 0) + 1);
    }
    const orden = [...porFase.entries()].sort((a, b) => b[1] - a[1]);
    const partes = orden.map(([f, n]) => `${n} en ${f}`);
    const texto = partes.join(", ");
    const escribiendo = porFase.get("escribiendo") ?? 0;
    return { texto, escribiendo, sinLatidos };
}

/** Una fecha de `progreso.json` («2026-10-20 02:48» o ISO) en milisegundos; NaN si no la hay. */
function msDe(t: unknown): number {
    return Date.parse(String(t ?? "").replace(" ", "T"));
}

/**
 * (2026-10-09) Lo que falló en los últimos 3 días y sigue sin resolver: ni está en main ni lo ha
 * cumplido una sucesora de su cadena. Con quién lo retoma, para que un fallo no sea un número rojo
 * sin dueño. (2026-10-20) Sale a función para que «Fallidas» y «Bloqueadas» usen la MISMA regla.
 */
export function filasFallidasSinResolver(d: DatosMedidores, ahora?: number): FilaMedidor[] {
    const titulo = (id: string) => d.titulos[id] || id;
    const FALLO = /^(fallo.*|sin_cambios|conflicto|interrumpida)$/;
    const limite = (ahora ?? Date.now()) - 3 * 24 * 3600 * 1000;
    const indiceCadenas = indexarCadenas(Object.keys(d.progreso));
    const enMain = (id: string) => typeof d.asuntosDeMain === "string" && idIntegradoEnAsuntos(id, d.asuntosDeMain);
    const filas: FilaMedidor[] = [];
    for (const [id, v] of Object.entries(d.progreso)) {
        const est = String(v?.estado ?? "");
        if (!FALLO.test(est) || enMain(id)) continue;
        const t = msDe(v?.t);
        if (Number.isFinite(t) && t < limite) continue;
        const sucesoras = sucesorasDe(id, indiceCadenas);
        if (sucesoras.some((k) => INTEGRADOS.has(d.progreso[k]?.estado ?? "") || enMain(k))) continue;
        // (2026-10-09) Lo que el director ya resolvió (la retiró por copia de algo integrado,
        // la rechazó) no es una fallida sin dueño aunque el vigilante aún no lo haya aplicado.
        const decidida = d.correcciones?.[id];
        if (decidida && /^(sustituida|rechazada|commit|hecho)$/.test(decidida.estado ?? "")) continue;
        const viva = sucesoras.find((k) => !MUERTOS_CADENA.has(d.progreso[k]?.estado ?? ""));
        const nota = decidida?.nota && decidida.estado !== est ? decidida.nota : String(v?.nota ?? "");
        const intento = /reintento gratuito (\d+)\/(\d+)/.exec(nota);
        const codex = /escalada a Codex[^·]*/.exec(nota);
        filas.push({
            id,
            titulo: titulo(id) !== id ? titulo(id) : "sin título en su cola",
            estado: est.replace(/_/g, " "),
            desde: v?.t,
            porque: viva
                ? `la rehace ${viva} (${d.progreso[viva]?.estado || "pendiente"})`
                : intento
                  ? `la escalera del director la reintenta (intento ${intento[1]} de ${intento[2]}) · ${nota.slice(0, 120)}`
                  : codex
                    ? `la escalera del director la pasa a un modelo capaz: ${codex[0].trim()}`
                    : decidida?.estado === "bloqueante"
                      ? `necesita una persona: ${nota.replace(/^director:\s*/, "").slice(0, 140)}`
                      : nota.slice(0, 160) || "sin nota",
            acciones: accionesDeBloqueada({ estado: est }),
        });
    }
    return filas.sort((a, b) => String(b.desde ?? "").localeCompare(String(a.desde ?? "")));
}

/** Una rechazada que decidió una persona o la dirección no es trabajo perdido: es una decisión.
 *  `M(?:ando)` reconoce las notas antiguas, de antes de que se llamara Genesis (escrito así para que la
 *  guardia `nombre-genesis` no lo tome por un texto de la interfaz). */
const RECHAZO_DECIDIDO = /(desde (el )?Genesis|por la direcci[oó]n|revisada por la direcci[oó]n|desde el medidor|^descartada|^ya hecho)/i;;

/**
 * (2026-10-20) La parte «rechazadas» de «Bloqueadas y rechazadas»: rechazadas de los últimos 3 días
 * (con fecha: sin fecha no se puede decir que sean de estos días) que no están en main, que ninguna
 * sucesora ha cumplido y que NO fueron una decisión (Alex, la dirección o un descarte a mano). Hoy
 * eso son, sobre todo, las de «no tocó ninguno de los archivos que declaraba»: trabajo que se pierde.
 */
export function filasRechazadasSinResolver(d: DatosMedidores, ahora?: number): FilaMedidor[] {
    const titulo = (id: string) => d.titulos[id] || id;
    const limite = (ahora ?? Date.now()) - 3 * 24 * 3600 * 1000;
    const indiceCadenas = indexarCadenas(Object.keys(d.progreso));
    const enMain = (id: string) => typeof d.asuntosDeMain === "string" && idIntegradoEnAsuntos(id, d.asuntosDeMain);
    const filas: FilaMedidor[] = [];
    for (const [id, v] of Object.entries(d.progreso)) {
        if (v?.estado !== "rechazada" || enMain(id)) continue;
        const t = msDe(v?.t);
        if (!Number.isFinite(t) || t < limite) continue;
        const nota = String(v?.nota ?? "");
        if (RECHAZO_DECIDIDO.test(nota)) continue;
        const decidida = d.correcciones?.[id];
        if (decidida && /^(sustituida|commit|hecho)$/.test(decidida.estado ?? "")) continue;
        const sucesoras = sucesorasDe(id, indiceCadenas);
        if (sucesoras.some((k) => INTEGRADOS.has(d.progreso[k]?.estado ?? "") || enMain(k))) continue;
        const viva = sucesoras.find((k) => !MUERTOS_CADENA.has(d.progreso[k]?.estado ?? ""));
        filas.push({
            id,
            titulo: titulo(id) !== id ? titulo(id) : "sin título en su cola",
            estado: "rechazada",
            desde: v?.t,
            porque: viva
                ? `la rehace ${viva} (${d.progreso[viva]?.estado || "pendiente"})`
                : `rechazada sin decisión de nadie y sin sucesora: ${nota.slice(0, 140) || "sin nota"}`,
            acciones: accionesDeBloqueada({ estado: "rechazada" }),
        });
    }
    return filas.sort((a, b) => String(b.desde ?? "").localeCompare(String(a.desde ?? "")));
}

/** Fallidas + rechazadas sin resolver, lo más reciente primero (sin repetir id). */
export function filasSinResolver(d: DatosMedidores, ahora?: number): FilaMedidor[] {
    const vistas = new Set<string>();
    return [...filasFallidasSinResolver(d, ahora), ...filasRechazadasSinResolver(d, ahora)]
        .filter((f) => (vistas.has(f.id) ? false : (vistas.add(f.id), true)))
        .sort((a, b) => String(b.desde ?? "").localeCompare(String(a.desde ?? "")));
}

/**
 * (2026-10-20) UN solo cálculo para «Bloqueadas», «En cadena» y la sección «Bloqueadas y
 * rechazadas» de Ramificación (que lee este mismo medidor). Antes había dos: la sección contaba lo
 * que tenía rama en las olas cargadas y el medidor toda espera, y Alex veía 2 en un sitio y 178 en
 * el otro para la misma pregunta.
 */
function repartoDeBloqueadas(d: DatosMedidores, ahora?: number) {
    const titulo = (id: string) => d.titulos[id] || id;
    // (2026-10-05, BLQ1005B) Una dependencia que está en CUALQUIER cola viva aunque
    // aún no tenga entrada en progreso NO es un fantasma: va a arrancar. Se enseña
    // como «en cola» en vez de «NO EXISTE», que era el diagnóstico que mandaba
    // reparar bloqueos que se resuelven solos.
    const filaPorId = new Map((d.fila ?? []).map((t) => [t.id, t] as const));
    const idsEjecutables = new Set(d.ejecutables.map((t) => t.id));
    const vivaEnCola = (id: string) => filaPorId.has(id) || idsEjecutables.has(id);
    // (2026-10-08) El estado de una dependencia es el de su CADENA (`cadenas.ts`, la regla
    // del orquestador): «RM6 sustituida» con RM6b rehaciéndola es una espera viva, no una
    // muerta; y una sucesora ya integrada la cumple.
    const estadoPropio = (id: string) =>
        d.progreso[id]?.estado ?? (vivaEnCola(id) ? "en cola" : undefined);
    const indiceCadenas = indexarCadenas([
        ...Object.keys(d.progreso),
        ...filaPorId.keys(),
        ...idsEjecutables,
    ]);
    const cacheCadena = new Map<string, ReturnType<typeof estadoDeDependencia>>();
    const enCadena = (id: string) => {
        const previo = cacheCadena.get(id);
        if (previo) return previo;
        const calc = estadoDeDependencia(id, estadoPropio, indiceCadenas);
        cacheCadena.set(id, calc);
        return calc;
    };
    const estadoDeBloqueadas = (id: string) => {
        const r = enCadena(id);
        return r.via ? r.estado : estadoPropio(id);
    };
    const viaDe = (id: string) => enCadena(id).via;
    const idsBloqueadosOperativos = d.fila
        ? obtenerIdsBloqueados(d.fila, d.latidos)
        : null;

    const todasBloqueadasProgreso = Object.entries(d.progreso)
        .filter(([, v]) => v?.estado === "bloqueada" || v?.estado === "bloqueante");

    const filasOperativas: FilaMedidor[] = [];
    const filasHistoricas: FilaMedidor[] = [];

    if (idsBloqueadosOperativos !== null && d.fila) {
        const idsProgresoProcesados = new Set<string>();

        for (const [id, v] of todasBloqueadasProgreso) {
            if (idsBloqueadosOperativos.has(id)) {
                idsProgresoProcesados.add(id);
                const b =
                    v.estado === "bloqueante"
                        ? null
                        : fichaDeBloqueada(v.nota, estadoDeBloqueadas, titulo, v, viaDe);
                filasOperativas.push({
                    id,
                    titulo: titulo(id),
                    estado: b?.muerta ? "bloqueada sin salida" : v.estado,
                    porque:
                        v.estado === "bloqueante"
                            ? "agotó los reintentos gratuitos: necesita una persona"
                            : (b?.veredicto ?? porqueBloqueada(v.nota, estadoDeBloqueadas)),
                    desde: v.t,
                    ficha: b?.ficha,
                    historial: d.historiales?.[id]?.slice(0, 4),
                    acciones: accionesDeBloqueada({
                    estado: b?.muerta ? "bloqueada sin salida" : v.estado,
                    ficha: b?.ficha,
                }),
                    historica: false,
                });
            } else if (!filaPorId.has(id)) {
                filasHistoricas.push({
                    id,
                    titulo: titulo(id),
                    estado: `${v.estado} (ola cerrada)`,
                    porque:
                        v.estado === "bloqueante"
                            ? "de ola cerrada · agotó reintentos"
                            : `de ola cerrada · ${porqueBloqueada(v.nota, estadoDeBloqueadas)}`,
                    desde: v.t,
                    acciones: accionesDeTarea(v.estado),
                    historica: true,
                });
            }
        }

        for (const id of idsBloqueadosOperativos) {
            if (!idsProgresoProcesados.has(id)) {
                const tareaFila = filaPorId.get(id);
                const pend = tareaFila?.dependenciasPendientes ?? [];
                // Misma ficha que las demás: se construye una nota con la forma que
                // `dependenciaDeNota` entiende, para no tener DOS maneras de decir
                // lo mismo (que es como llegamos a tres números distintos).
                const b = pend.length
                    ? fichaDeBloqueada(`dependencia no integrada: ${pend.join(", ")}`, estadoDeBloqueadas, titulo, {
                          estado: "bloqueada",
                      }, viaDe)
                    : null;
                filasOperativas.push({
                    id,
                    titulo: titulo(id),
                    estado: b?.muerta ? "bloqueada sin salida" : "bloqueada",
                    porque: b?.veredicto ?? "bloqueada en cola activa, sin dependencia anotada",
                    ficha: b?.ficha,
                    historial: d.historiales?.[id]?.slice(0, 4),
                    acciones: accionesDeBloqueada({
                        estado: b?.muerta ? "bloqueada sin salida" : "bloqueada",
                        ficha: b?.ficha,
                    }),
                    historica: false,
                });
            }
        }
    } else {
        // Camino de respaldo, sin cola activa que consultar. (2026-09-22) Aquí
        // faltaba la ficha, y por eso este camino daba MENOS información que el
        // otro para la misma tarea: una tercera manera de contar lo mismo, que es
        // exactamente el problema que estamos cerrando. Las dos ramas dicen ya lo
        // mismo; lo detectaron dos pruebas, no una revisión.
        for (const [id, v] of todasBloqueadasProgreso) {
            const b =
                v.estado === "bloqueante" ? null : fichaDeBloqueada(v.nota, estadoDeBloqueadas, titulo, v, viaDe);
            filasOperativas.push({
                id,
                titulo: titulo(id),
                estado: b?.muerta ? "bloqueada sin salida" : v.estado,
                porque:
                    v.estado === "bloqueante"
                        ? "agotó los reintentos gratuitos: necesita una persona"
                        : (b?.veredicto ?? porqueBloqueada(v.nota, estadoDeBloqueadas)),
                desde: v.t,
                ficha: b?.ficha,
                historial: d.historiales?.[id]?.slice(0, 4),
                acciones: accionesDeBloqueada({
                    estado: b?.muerta ? "bloqueada sin salida" : v.estado,
                    ficha: b?.ficha,
                }),
                historica: false,
            });
        }
    }

    // (2026-10-08) Lo que «Listas» manda aquí («N más esperan a otra tarea: están en
    // Bloqueadas») tiene que ESTAR aquí. PRD1005U esperaba a PRD1005S (la rehace
    // PRD1005Sc) desde una cola que no es la activa: «Listas» decía 4 y «Bloqueadas» 3.
    const yaEnFilas = new Set([...filasOperativas, ...filasHistoricas].map((f) => f.id));
    for (const t of d.ejecutables) {
        if (!t.esperaA?.length || yaEnFilas.has(t.id)) continue;
        if (typeof d.asuntosDeMain === "string" && idIntegradoEnAsuntos(t.id, d.asuntosDeMain)) continue;
        yaEnFilas.add(t.id);
        const entrada = d.progreso[t.id];
        const b = fichaDeBloqueada(`dependencia no integrada: ${t.esperaA.join(", ")}`, estadoDeBloqueadas, titulo, {
            ...(entrada ?? {}),
            estado: entrada?.estado || "pendiente",
        }, viaDe);
        filasOperativas.push({
            id: t.id,
            titulo: t.titulo || titulo(t.id),
            estado: b.muerta ? "bloqueada sin salida" : "bloqueada",
            porque: b.veredicto,
            desde: entrada?.t,
            ficha: b.ficha,
            historial: d.historiales?.[t.id]?.slice(0, 4),
            acciones: accionesDeBloqueada({ estado: b.muerta ? "bloqueada sin salida" : "bloqueada", ficha: b.ficha }),
            historica: false,
        });
    }

    filasOperativas.sort((a, b) => a.id.localeCompare(b.id));
    filasHistoricas.sort((a, b) => a.id.localeCompare(b.id));

    const totalOperativas = filasOperativas.length;
    const totalHistoricas = filasHistoricas.length;
    const listas = filasOperativas.filter((f) => f.porque?.includes("puede desbloquearse")).length;
    // (2026-09-22) Las que esperan a algo que no va a llegar. Son las que hay que
    // mirar HOY: las demás se desbloquean solas cuando su dependencia termine.
    const sinSalida = filasOperativas.filter((f) => f.estado === "bloqueada sin salida").length;

    // (2026-10-10, OPB1011) Alex: «hay demasiadas tareas bloqueadas». Eran 40 ESPERAS de dos
    // cadenas. Las filas se reparten en «en cadena», «necesitan a Alex» y «atascadas», y la
    // pastilla cuenta solo lo que de verdad está parado (`bloqueadas.ts`).
    const repartidas = resumirBloqueadas(
        [...filasOperativas, ...filasHistoricas],
        d.revisorBloqueadas ?? null,
        ahora ?? Date.now(),
        filasSinResolver(d, ahora),
    );
    return { repartidas, totalOperativas, totalHistoricas, listas, sinSalida };
}

const utilidadLegible = (u: number) => u.toFixed(2).replace(".", ",");

/** «personal» → «Mi Genesis», «grupo:x» → «grupo x»: el ámbito como lo lee una persona. */
export function nombreDeAmbito(a: AmbitoPropuesta | "todos"): string {
    if (a === "todos") return "todos los ámbitos";
    if (a === "metagenesis") return "MetaGenesis";
    if (a === "personal") return "Mi Genesis";
    const [tipo, id] = a.split(":");
    return `${tipo === "grupo" ? "grupo" : "página"} ${id}`;
}

/**
 * (IMG1024B) La pastilla «Imaginación» del pulso: «N por decidir» arriba y «R reimaginando · I
 * integradas hoy» debajo (`resumenPastilla`, la misma regla que la ruta). Tono aviso si espera algo
 * alto o crítico. Sin datos (no se pudo leer) → «sin datos»; un ámbito sin nada → «sin propuestas».
 */
export function pastillaImaginacion(
    datos: DatosMedidores["imaginacion"],
    ahora: number = Date.now(),
): ResumenImaginacionMedidor {
    if (!datos) {
        return {
            ambito: "metagenesis", valor: "sin datos", detalle: "no se pudieron leer las propuestas",
            tono: "normal", hayDatos: false, total: 0, porDecidir: 0, decidibles: 0, reimaginando: 0,
            integradasHoy: 0, otrosAmbitos: [],
        };
    }
    const propias = filtrarPorAmbito(datos.propuestas, datos.ambito);
    const otros = new Map<AmbitoPropuesta, number>();
    if (datos.ambito !== "todos") {
        for (const p of decidibles(datos.propuestas)) {
            const a = p.ambito ?? "metagenesis";
            if (a !== datos.ambito) otros.set(a, (otros.get(a) ?? 0) + 1);
        }
    }
    const r = resumenPastilla(propias, new Date(ahora));
    const base = {
        ambito: datos.ambito, hayDatos: true, total: propias.length, porDecidir: r.porDecidir,
        decidibles: decidibles(propias).length, reimaginando: r.reimaginando, integradasHoy: r.integradasHoy,
        auto: datos.ajustes.auto,
        filtro_astraura: datos.filtro_astraura,
        otrosAmbitos: [...otros.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([ambito, n]) => ({ ambito, decidibles: n })),
    };
    if (!propias.length) {
        return { ...base, valor: "sin propuestas", detalle: `nada de la imaginación en ${nombreDeAmbito(datos.ambito)}`, tono: "normal" };
    }
    return {
        ...base,
        valor: `${r.porDecidir} por decidir`,
        detalle: `${r.reimaginando} reimaginando · ${r.integradasHoy} integradas hoy`,
        tono: r.tono === "aviso" ? "aviso" : r.tono === "ok" ? "ok" : "normal",
    };
}

/** Las filas genéricas del medidor (para quien lee el detalle sin el panel: vigías, comprobaciones). */
function filasDeImaginacion(propuestas: PropuestaImaginacion[]): FilaMedidor[] {
    const porId = new Map(propuestas.map((p) => [p.id, p]));
    return filasMedidor(propuestas).map((f) => {
        const p = porId.get(f.id) as PropuestaImaginacion;
        const ficha: DatoDeFicha[] = [
            { etiqueta: "Tipo", valor: NOMBRE_TIPO[f.tipo] },
            { etiqueta: "Ámbito", valor: nombreDeAmbito(f.ambito) },
            { etiqueta: "Utilidad", valor: utilidadLegible(f.utilidad) },
            { etiqueta: "Importancia", valor: f.importancia, aviso: f.importancia === "alta" || f.importancia === "crítica" },
            { etiqueta: "Versión", valor: p.version_de ? `${f.version} (de ${p.version_de})` : String(f.version) },
            ...(f.tarea ? [{ etiqueta: "Tarea", valor: f.tarea }] : []),
            ...f.referencias.map((r) => ({ etiqueta: "Referencia", valor: r.titulo, enlace: r.url })),
        ];
        return {
            id: f.id,
            titulo: f.titulo || f.id,
            estado: NOMBRE_ESTADO[f.estado],
            porque: p.motivo || `importancia ${f.importancia} · utilidad ${utilidadLegible(f.utilidad)}`,
            quien: f.agente ? `${NOMBRE_FUENTE[p.fuente]} · ${f.agente}` : NOMBRE_FUENTE[p.fuente],
            desde: p.t || undefined,
            ficha,
            // Las decisiones (integrar, reimaginar, rechazar, posponer) viven en el panel propio
            // (`panel-imaginacion.tsx`) contra `/api/mando/imaginacion`, no en la ruta de medidores.
            acciones: [],
        };
    });
}

/** El detalle completo de un medidor: filas, porqués y acciones. */
const RANGO_ALMACENAMIENTO: Record<string, number> = {
    mac: 0,
    maggabox: 1,
    "maggabox · almacén usb (btrfs)": 1.5,
    a1: 2,
    drive: 3,
};

/** Un GB medido: 0 es un dato (disco lleno), no «sin dato». PURA. */
function discoMedido(valor: unknown): number | null {
    return typeof valor === "number" && Number.isFinite(valor) && valor >= 0 ? valor : null;
}

/** (MAG1120) «mac-local» → «Mac», «maggabox» → «Maggabox», «a1-oracle» → «A1». PURA. */
export function nombreDeNodoAlmacenamiento(nodoId: string, medio?: string): string {
    const id = nodoId.toLowerCase();
    if (id.includes("drive")) return "Drive"; // DIR1125O
    if (id.includes("maggabox")) return "Maggabox";
    if (/(^|[-_])a1|oracle/.test(id)) return "A1";
    if (id.includes("mac") || medio === "mac") return "Mac";
    if (medio === "linux") return "Linux";
    if (medio === "nube") return "Nube";
    return nodoId;
}

/**
 * (MAG1120) Fichas de disco de `capacidades-nodos.json`, sin inventar lo que no se midió:
 * solo entra un nodo con `discoLibreGb` numérico. Acepta `{ nodos: [...] }` o el array. PURA.
 */
export function leerNodosAlmacenamiento(crudo: unknown): NodoAlmacenamiento[] {
    const objeto = crudo && typeof crudo === "object" && !Array.isArray(crudo) ? (crudo as Record<string, unknown>) : null;
    const lista = Array.isArray(crudo) ? crudo : objeto && Array.isArray(objeto.nodos) ? objeto.nodos : [];
    const salida: NodoAlmacenamiento[] = [];
    for (const item of lista) {
        if (!item || typeof item !== "object" || Array.isArray(item)) continue;
        const n = item as Record<string, unknown>;
        const id = typeof n.nodoId === "string" ? n.nodoId : typeof n.id === "string" ? n.id : "";
        if (!id.trim()) continue;
        const medio = typeof n.medio === "string" && n.medio.trim() ? n.medio.trim() : "desconocido";
        const disco =
            discoMedido(n.discoLibreGb) ??
            discoMedido(n.disco_libre_gb) ??
            discoMedido(n.discoLibreGB) ??
            discoMedido(n.disco_gb);
        // DIR1125O: un medio sin «libre» propio (Drive) entra si dice cuánto ocupa StarSeed en él.
        const uso = discoMedido(n.usoGb);
        if (disco === null && uso === null) continue;
        const almacen = Array.isArray(n.almacen)
            ? n.almacen.filter((x): x is string => typeof x === "string" && x.trim() !== "").map((x) => x.trim())
            : [];
        const total = discoMedido(n.discoTotalGb);
        const rol = typeof n.rol === "string" && n.rol.trim() ? n.rol.trim() : undefined;
        const discos = leerDiscosNodo(n.discos);
        // (ALC1125J) El almacén USB llega como una línea de `almacen`. Se separa como medio propio
        // para que no se confunda con el disco interno; si el nodo ya trae el secundario en `discos`,
        // esa fila manda y no se duplica.
        const usb = leerAlmacenUsb(almacen);
        const tieneExterno = discos.some((d) => d.rol === "secundario");
        const propio = usb && !tieneExterno ? almacen.filter((a) => !a.includes(NOMBRE_ALMACEN_USB)) : almacen;
        salida.push({
            id: id.trim(),
            nombre: nombreDeNodoAlmacenamiento(id, medio),
            medio,
            discoLibreGb: disco ?? Number.NaN,
            almacen: propio,
            ...(total !== null ? { discoTotalGb: total } : {}),
            ...(rol ? { rol } : {}),
            ...(uso !== null ? { usoGb: uso } : {}),
            ...(discos.length ? { discos } : {}),
        });
        if (usb && !tieneExterno) {
            salida.push({
                id: `${id.trim()}-almacen-usb`,
                nombre: NOMBRE_ALMACEN_USB,
                medio: "btrfs",
                discoLibreGb: usb.conectado && usb.libreGb !== undefined ? usb.libreGb : Number.NaN,
                almacen: ["/srv/starseed-almacen"],
                conectado: usb.conectado,
                ...(usb.desde ? { desde: usb.desde } : {}),
            });
        }
    }
    const rango = (n: NodoAlmacenamiento) => RANGO_ALMACENAMIENTO[n.nombre.toLowerCase()] ?? 9;
    return salida.sort((a, b) => rango(a) - rango(b) || a.id.localeCompare(b.id));
}

/** DIR1125O: «10.6 GB de 228 GB», o en el Drive «StarSeed usa 1.2 GB de 2048 GB». PURA. */
export function textoDiscoAlmacenamiento(n: NodoAlmacenamiento): string {
    if (n.conectado === false) return `desconectado${n.desde ? ` desde ${n.desde}` : ""}`;
    const de = n.discoTotalGb !== undefined ? ` de ${n.discoTotalGb} GB` : "";
    if (Number.isFinite(n.discoLibreGb)) return `${n.discoLibreGb} GB${de}`;
    return n.usoGb !== undefined ? `StarSeed usa ${n.usoGb} GB${de}` : "sin dato";
}

/** DIR1125O: el porqué de la fila: cuánto queda, de cuánto y para qué es ese medio. Sin datos nuevos, el texto de siempre. PURA. */
function porqueDeAlmacenamiento(n: NodoAlmacenamiento): string {
    if (n.conectado === false) return `${textoDiscoAlmacenamiento(n)} (sin montar)`;
    if (n.discoTotalGb === undefined && n.usoGb === undefined && !n.rol) return `disco libre en ${n.nombre} (${n.medio})`;
    const cifra = Number.isFinite(n.discoLibreGb) ? `${textoDiscoAlmacenamiento(n)} libres` : textoDiscoAlmacenamiento(n);
    return n.rol ? `${cifra} · ${n.rol}` : `${cifra} en ${n.nombre}`;
}

/** (MED1126A) Por debajo de esto un disco está en estado crítico y no recibe datos. */
const LIBRE_CRITICO_GB = 5;

/** (ALC1125J) El nombre con que el contrato manda enseñar el almacén USB de la Maggabox. */
export const NOMBRE_ALMACEN_USB = "Maggabox · almacén USB (btrfs)";

/**
 * (ALC1125J) Lo que el recolector dice del almacén USB en una entrada de `almacen`:
 * «Maggabox · almacén USB (btrfs) · libre 150 GB · desde 2026-11-20» o
 * «… · desconectado desde 2026-11-18». PURA: solo lee texto, nunca inventa cifras.
 */
export interface AlmacenUsb {
    conectado: boolean;
    libreGb?: number;
    desde?: string;
}

/** (ALC1125J) Lee la entrada del almacén USB de `almacen`; `undefined` si ese nodo no la trae. PURA. */
export function leerAlmacenUsb(almacen: readonly string[]): AlmacenUsb | undefined {
    const entrada = almacen.find((a) => typeof a === "string" && a.includes(NOMBRE_ALMACEN_USB));
    if (!entrada) return undefined;
    const libre = /libre\s+([\d.,]+)\s*GB/i.exec(entrada);
    const desde = /desde\s+([^·]+)/i.exec(entrada);
    const numero = libre ? Number(libre[1].replace(",", ".")) : Number.NaN;
    return {
        conectado: !/desconectado/i.test(entrada),
        ...(Number.isFinite(numero) && numero >= 0 ? { libreGb: numero } : {}),
        ...(desde && desde[1].trim() !== "desconocido" ? { desde: desde[1].trim() } : {}),
    };
}

/** «crítico» < 5 GB, «bajo» < 15 GB, «libre» el resto. PURA. */
function estadoPorLibre(libre: number): string {
    return libre < LIBRE_CRITICO_GB ? "crítico" : libre < 15 ? "bajo" : "libre";
}

/** (MED1126A) Lista `discos` del recolector; descarta lo que no tenga rol válido. PURA. */
function leerDiscosNodo(crudo: unknown): DiscoNodo[] {
    if (!Array.isArray(crudo)) return [];
    const salida: DiscoNodo[] = [];
    for (const item of crudo) {
        if (!item || typeof item !== "object" || Array.isArray(item)) continue;
        const d = item as Record<string, unknown>;
        const rol = typeof d.rol === "string" && d.rol.startsWith("secundario") ? "secundario" : d.rol === "principal" ? "principal" : null;
        if (!rol) continue;
        const estado = d.estado === "ok" || d.estado === "aviso" || d.estado === "error" ? d.estado : "aviso";
        const total = discoMedido(d.totalGb);
        const errores = discoMedido(d.errores);
        // (ALC1125J) El recolector llama `ruta` al punto de montaje; se acepta también `punto`.
        const punto = typeof d.punto === "string" && d.punto ? d.punto : typeof d.ruta === "string" && d.ruta ? d.ruta : "";
        salida.push({
            rol,
            libreGb: discoMedido(d.libreGb) ?? Number.NaN,
            estado,
            ...(punto ? { punto } : {}),
            ...(total !== null ? { totalGb: total } : {}),
            ...(typeof d.montado === "boolean" ? { montado: d.montado } : {}),
            ...(errores !== null ? { errores } : {}),
            ...(typeof d.smart === "string" && d.smart ? { smart: d.smart } : {}),
            ...(typeof d.desde === "string" && d.desde ? { desde: d.desde } : {}),
        });
    }
    return salida;
}

/** (MED1126A) Destino solo si el disco está bien Y le queda más del umbral crítico. PURA. */
function discoUsable(d: DiscoNodo, desconectado = false): boolean {
    return !desconectado && d.estado === "ok" && d.montado !== false && Number.isFinite(d.libreGb) && d.libreGb >= LIBRE_CRITICO_GB;
}

/** (ALC1125J) El secundario de la Maggabox es el almacén USB, aunque el recolector no lo nombre. PURA. */
function esAlmacenUsbDeMaggabox(n: NodoAlmacenamiento, d: DiscoNodo, usb?: AlmacenUsb): boolean {
    if (d.rol !== "secundario" || n.nombre !== "Maggabox") return false;
    if (usb) return true;
    // El recolector deja las rutas de `~/StarSeed-almacen` en `almacen`: es la misma Maggabox.
    return n.almacen.some((a) => a.includes("StarSeed-almacen") || a.includes("almacén USB"));
}

/**
 * (MED1126A · ALC1125J) Una fila por disco. El secundario de la Maggabox se llama
 * «Maggabox · almacén USB (btrfs)»; si no está montado dice «desconectado desde …» y
 * NUNCA enseña los 0 GB que el recolector pone cuando no puede medir. PURA.
 */
function filasDeDiscos(n: NodoAlmacenamiento): FilaMedidor[] {
    const usb = leerAlmacenUsb(n.almacen);
    return (n.discos ?? []).map((d) => {
        const esUsb = esAlmacenUsbDeMaggabox(n, d, usb);
        const titulo =
            d.rol === "principal"
                ? `${n.nombre} · interno (principal)`
                : esUsb
                  ? NOMBRE_ALMACEN_USB
                  : `${n.nombre} · disco externo (secundario)`;
        const desconectado = d.montado === false || (esUsb && usb?.conectado === false);
        const desde = d.desde ?? (esUsb ? usb?.desde : undefined);
        // Un 0 del recolector sin `montado: true` no es un disco lleno: es «no se pudo medir».
        const medido =
            Number.isFinite(d.libreGb) &&
            !desconectado &&
            (d.rol !== "secundario" || d.libreGb > 0 || d.montado === true);
        const estado = d.estado !== "ok" ? d.estado : medido ? estadoPorLibre(d.libreGb) : "sin dato";
        const de = d.totalGb !== undefined ? ` de ${d.totalGb} GB` : "";
        const cifra = medido ? `${d.libreGb} GB${de} libres` : "libres sin medir";
        const problemas = [
            desconectado ? `desconectado${desde ? ` desde ${desde}` : ""} (sin montar)` : "",
            d.errores ? `${d.errores} errores` : "",
            d.smart && d.smart.toUpperCase() !== "PASSED" ? `SMART ${d.smart}` : "",
        ].filter(Boolean);
        const usable = discoUsable(d, desconectado);
        const papel = d.rol === "principal" ? "principal" : "secundario: respaldos y datos no fundamentales";
        return {
            id: `${n.id}:${d.rol}`,
            titulo,
            estado,
            porque: [cifra, papel, ...problemas, usable ? "" : "no se usa como destino"].filter(Boolean).join(" · "),
            detalle: {
                ...(medido ? { discoLibres: d.libreGb } : {}),
                origen: n.medio,
                almacen: d.punto ? [d.punto] : [],
                ...(d.totalGb !== undefined ? { discoTotalGb: d.totalGb } : {}),
                rol: papel,
            },
            usableComoDestino: usable,
            acciones: [],
        };
    });
}

/** (ALC1125J) La fila del almacén USB cuando el recolector no manda `discos` pero sí su entrada. PURA. */
function filaDeAlmacenUsb(n: NodoAlmacenamiento, usb: AlmacenUsb): FilaMedidor {
    const medido = usb.conectado && usb.libreGb !== undefined;
    const estado = !usb.conectado ? "aviso" : medido ? estadoPorLibre(usb.libreGb ?? 0) : "sin dato";
    const cifra = medido ? `${usb.libreGb} GB libres` : "libres sin medir";
    const situacion = usb.conectado
        ? usb.desde
            ? `conectado desde ${usb.desde}`
            : ""
        : `desconectado${usb.desde ? ` desde ${usb.desde}` : ""} (sin montar)`;
    const papel = "secundario: respaldos y datos no fundamentales";
    const usable = medido && (usb.libreGb ?? 0) >= LIBRE_CRITICO_GB;
    return {
        id: `${n.id}:usb`,
        titulo: NOMBRE_ALMACEN_USB,
        estado,
        porque: [cifra, papel, situacion, usable ? "" : "no se usa como destino"].filter(Boolean).join(" · "),
        detalle: {
            ...(medido ? { discoLibres: usb.libreGb } : {}),
            origen: n.medio,
            almacen: ["/srv/starseed-almacen"],
            rol: papel,
        },
        usableComoDestino: usable,
        acciones: [],
    };
}

/** (MAG1120 · ALC1125J) Una fila por nodo; con `discos`, una por disco, más el USB si no vino en ellos. PURA. */
export function filasDeAlmacenamiento(nodos: readonly NodoAlmacenamiento[]): FilaMedidor[] {
    return nodos.flatMap((n) => {
        const usb = leerAlmacenUsb(n.almacen);
        const discos = n.discos ?? [];
        const filas = discos.length ? filasDeDiscos(n) : [filaDeNodo(n)];
        const tieneExterno = discos.some((d) => d.rol === "secundario");
        if (usb && !tieneExterno) filas.push(filaDeAlmacenUsb(n, usb));
        return filas;
    });
}

/** (MAG1120) La fila de un nodo sin lista de discos. Sin libres ni uso medido: «sin dato». PURA. */
function filaDeNodo(n: NodoAlmacenamiento): FilaMedidor {
    return {
        id: n.id,
        titulo: n.nombre,
        estado:
            n.conectado === false
                ? "desconectado"
                : Number.isFinite(n.discoLibreGb)
                  ? estadoPorLibre(n.discoLibreGb)
                  : n.usoGb !== undefined
                    ? "libre"
                    : "sin dato",
        desde: n.desde,
        porque: porqueDeAlmacenamiento(n),
        detalle: {
            ...(Number.isFinite(n.discoLibreGb) ? { discoLibres: n.discoLibreGb } : {}),
            origen: n.medio,
            almacen: n.almacen,
            ...(n.discoTotalGb !== undefined ? { discoTotalGb: n.discoTotalGb } : {}),
            ...(n.usoGb !== undefined ? { usoGb: n.usoGb } : {}),
            ...(n.rol ? { rol: n.rol } : {}),
            ...(n.conectado !== undefined ? { conectado: n.conectado } : {}),
        },
        acciones: [],
    };
}

/** (MAG1120) «Nodos con disco libre: Mac (X GB), …». Sin nodos, «sin dato». PURA. */
export function resumenDeAlmacenamiento(nodos: readonly NodoAlmacenamiento[]): string {
    if (!nodos.length) return "sin dato";
    return `Nodos con disco libre: ${nodos.map((n) => `${n.nombre} (${textoDiscoAlmacenamiento(n)})`).join(", ")}`;
}

/** (MAG1120) Aviso cuando todos los nodos medidos son del MISMO medio. PURA. */
export function avisoDeAlmacenamiento(nodos: readonly NodoAlmacenamiento[]): string | undefined {
    if (!nodos.length) return undefined;
    const medios = new Set(nodos.map((n) => n.medio));
    if (medios.size > 1) return undefined;
    const nombres = nodos.map((n) => n.nombre).join(", ");
    return `Medio único: solo ${nombres} declara disco libre; no hay otro medio medido para repartir ni comparar.`;
}

export function detalleDeMedidor(
    clave: ClaveMedidor,
    datos: Partial<DatosMedidores>,
    ahora?: number,
): DetalleMedidor {
    const d = { ...vacios, ...datos };
    const estadoDe = (id: string) => d.progreso[id]?.estado;
    const titulo = (id: string) => d.titulos[id] || id;

    switch (clave) {
        case "bloqueadas": {
            const { repartidas, totalHistoricas, sinSalida } = repartoDeBloqueadas(d, ahora);
            // Solo lo que está PARADO: atascadas, te necesitan y fallidas o rechazadas sin resolver.
            // Las esperas de una cadena van en «En cadena» (se desbloquean solas).
            const todasFilas = repartidas.filas.filter((f) => f.grupo !== "cadena");
            const r = repartidas.resumen;
            const resumenText =
                r.valor === 0 && totalHistoricas === 0
                    ? r.texto
                    : `${r.texto}${sinSalida > 0 ? ` · ${sinSalida} SIN SALIDA` : ""}${
                          totalHistoricas > 0 ? ` · ${totalHistoricas} de olas cerradas` : ""
                      }`;
            return {
                clave,
                titulo: "Bloqueadas",
                resumen: resumenText,
                filas: todasFilas,
                historicas: totalHistoricas,
                bloqueadas: r,
                // «Descartar todas» se quita: nunca se pintaba aquí y, con las fallidas dentro,
                // descartaría trabajo que una sucesora está rehaciendo.
                acciones: [],
                vacio: r.enCadena
                    ? `Nada parado. ${r.enCadena} en cadena: se desbloquean solas (medidor «En cadena»).`
                    : "Nada parado: lo que queda o está en marcha o está hecho.",
            };
        }

        case "en-cadena": {
            const { repartidas, listas } = repartoDeBloqueadas(d, ahora);
            const filas = repartidas.filas.filter((f) => f.grupo === "cadena");
            const r = repartidas.resumen;
            return {
                clave,
                titulo: "En cadena",
                resumen: `${r.textoCadena}${listas > 0 ? ` · ${listas} ya pueden desbloquearse` : ""}`,
                filas,
                bloqueadas: r,
                acciones: [IR_A("Ver la ramificación", "procesos")],
                vacio: "Ninguna tarea espera a otra: nada en cadena.",
            };
        }

        case "sin-publicar": {
            const filasOs: FilaMedidor[] = d.commitsSinPublicar.map((c) => ({
                id: c.sha.slice(0, 8),
                titulo: c.asunto,
                estado: "sin publicar",
                desde: c.fecha,
                // Un commit no se tira desde un panel: solo se publica o se deja.
                acciones: [],
            }));
            // (2026-10-08) Los de Astraura 1.58 también se cuentan en la pastilla: aquí se ven con
            // su repo. Se publican aparte (Commits pendientes → Astraura, con confirmación escrita): la
            // autopublicación y el botón de este medidor solo publican el OS (pestaña «Commits pendientes»).
            const filasAstraura: FilaMedidor[] = (d.commitsSinPublicarAstraura ?? []).map((c) => ({
                id: c.sha.slice(0, 8),
                titulo: `Astraura 1.58 · ${c.asunto}`,
                estado: "sin publicar · Astraura",
                desde: c.fecha,
                acciones: [],
            }));
            const filas: FilaMedidor[] = [...filasOs, ...filasAstraura];
            const carga = cargaDePublicacion(d.publicacion, Date.now());
            const publicando = Boolean(carga && !/parece muerto/.test(carga.texto));
            // (2026-10-08) Alex: «la autopublicación tampoco [funciona] ya que aún hay pendientes».
            // Funcionaba: lo que quedaba eran 11 de ASTRAURA (que la autopublicación no publica) y un
            // aviso de la publicación MANUAL fallida de las 13:56, ya superada por la automática.
            // Ahora el resumen dice quién publica cada cosa y el aviso viejo no se enseña.
            const auto = d.autopublicacion;
            const finManual = d.publicacion?.terminado ? Date.parse(d.publicacion.terminado.replace(" ", "T")) : NaN;
            const superada = Boolean(auto?.ultimaMs && Number.isFinite(finManual) && auto.ultimaMs > finManual);
            const fallo = filasOs.length && !publicando && !superada ? falloDePublicacion(d.publicacion, Date.now()) : undefined;
            const textoOs = !filasOs.length
                ? "el OS está publicado"
                : auto?.activa
                  ? `${filasOs.length} del OS: los publica sola la autopublicación (${(auto.detalle || auto.fase || "en marcha").replace(/\.$/, "")})`
                  : `${filasOs.length} del OS esperando (autopublicación apagada)`;
            const textoAstraura = filasAstraura.length
                ? ` · ${filasAstraura.length} de Astraura 1.58 esperan TU firma (la autopublicación no publica Astraura)`
                : "";
            return {
                clave,
                titulo: "Sin publicar",
                resumen: publicando
                    ? `publicando ${filasOs.length} commit(s)…`
                    : filas.length === 0
                      ? "todo publicado"
                      : `${textoOs}${textoAstraura}`,
                filas,
                cargando: carga,
                aviso: fallo,
                // Mientras publica no se ofrece otra vez: dos publicadores se pisarían el índice.
                acciones: [
                    ...(filasOs.length && !publicando
                        ? [
                              {
                                  clase: "publicar" as const,
                                  texto: fallo ? "Reintentar la publicación" : "Publicar en origin/main",
                                  destructiva: false,
                              },
                          ]
                        : []),
                    ...(filasAstraura.length ? [IR_A("Publicar Astraura 1.58 (Commits pendientes)", "commits#publicar-astraura")] : []),
                ],
                vacio: "No hay nada sin publicar: la rama está igual que el remoto.",
            };
        }

        // PRB1111V: el panel «Pruebas» trae sus propios datos; esto es solo el respaldo barato.
        case "pruebas":
            return {
                clave,
                titulo: "Pruebas",
                resumen: "versiones de prueba: se leen en vivo en su panel",
                filas: [],
                acciones: [],
                vacio: "Abre el panel para ver las pruebas en vivo.",
            };

        case "versiones": {
            const estado = d.lanzamientosEstado;
            if (!estado) {
                return {
                    clave,
                    titulo: "Versiones",
                    resumen: "sin datos del director de lanzamientos",
                    filas: [],
                    acciones: [IR_A("Ver Centro de Versiones", "lanzamientos")],
                    aviso: "No se pudo leer el estado de lanzamientos. ¿Corre el director?",
                    vacio: "Sin estado del director de lanzamientos.",
                };
            }
            const fase = estado.fase ?? "esperando-lista";
            const versionPublicada = estado.historial?.find((h) => h.tipo === "lanzado")?.version ?? "—";
            const versionEnCurso = estado.version ?? "—";
            const tono = estado.tono ?? "normal";
            const medios = estado.medios ?? {};
            const pasos = estado.pasos ?? [];

            const filas: FilaMedidor[] = Object.entries(medios).map(([medio, m]: [string, any]) => {
                const etiqueta = MEDIOS_VERSIONES.find(([k]) => k === medio)?.[1] ?? medio;
                const estadoMedio = m?.estado ?? "desconocido";
                const faltan = m?.faltan ?? [];
                const pequenos = m?.pequenos ?? [];
                let porque = `${estadoMedio}`;
                if (faltan.length) porque += ` · faltan: ${faltan.join(", ")}`;
                if (pequenos.length) porque += ` · pequeños: ${pequenos.join(", ")}`;
                const esIosNoDisponible = medio === "ios" && estadoMedio === "no-disponible";
                if (esIosNoDisponible) {
                    porque += ` (sin cuenta de Apple Developer)`;
                }
                return {
                    id: medio,
                    titulo: etiqueta,
                    estado: estadoMedio,
                    porque,
                    ficha: [
                        { etiqueta: "Medio", valor: etiqueta },
                        { etiqueta: "Estado", valor: estadoMedio },
                        ...(faltan.length ? [{ etiqueta: "Faltan", valor: faltan.join(", "), aviso: true }] : []),
                        ...(pequenos.length ? [{ etiqueta: "Tamaño insuficiente", valor: pequenos.join(", "), aviso: true }] : []),
                        ...(esIosNoDisponible ? [{ etiqueta: "No disponible", valor: "sin cuenta de Apple Developer", aviso: true }] : []),
                    ],
                    acciones: [],
                };
            });

            const resumen = `publicada: v${versionPublicada} · en curso: v${versionEnCurso} · ${fase}${pasos.length ? ` · paso: ${pasos[pasos.length - 1]?.detalle?.slice(0, 60)}` : ""}`;

            return {
                clave,
                titulo: "Versiones",
                resumen,
                filas,
                acciones: [IR_A("Ver Centro de Versiones", "lanzamientos")],
                tono,
                vacio: "Sin medios en el estado del director.",
            };
        }

        // (2026-09-21) Estos DOS medidores compartian rama —`case "en-curso": case "agentes":`—
        // y por construccion enseñaban exactamente las mismas filas. Alex: «en las ventanas de
        // tareas en curso y de agentes son los mismos datos». Son dos preguntas distintas y
        // ahora se responden distinto:
        //   · Tareas en curso  -> el TRABAJO: que tarea es, en que fase va y cuanto lleva hecho.
        //   · Agentes trabajando -> el TRABAJADOR: que modelo, en que medio, desde cuando y si
        //     de verdad esta escribiendo o lleva rato callado.
        // El mismo latido alimenta las dos, pero cada una enseña su lado.
        case "agentes": {
            // (2026-10-09) Alex, con la captura delante: «basta de ilusiones». Esta ventana
            // enseñaba tres tarjetas «freellmapi · auto · callado · trabaja en CPA1007Kb» (latidos
            // de tres tandas), «3 en total» con cinco tarjetas debajo, «callado» para un agente
            // que en realidad pasaba tsc, y una «comprobación» que decía «0 en la Mac». Reglas:
            //   · una tarjeta = UNA TAREA viva, titulada por la tarea (no por el proveedor);
            //   · lo que dice cada tarjeta se contrasta con el proceso REAL (`ps`, `escritores`);
            //   · un latido que dice «escribiendo» sin proceso detrás es un fantasma: no cuenta
            //     como agente y se nombra aparte;
            //   · en tsc/pruebas/revisión no escribe ningún modelo: es el orquestador comprobando,
            //     y se dice así, no «callado».
            const escritores = d.escritores ?? null;
            const filasTodas = unaPorTarea(d.latidos).map((l) => {
                const proveedor = l.proveedor ?? l.modelo.split("/")[0];
                const modelo = l.modelo.split("/").slice(-1)[0];
                const sinModelo = !l.modelo || /^[-–\s]*$/.test(l.modelo);
                const modeloTexto = sinModelo ? "sin modelo asignado" : proveedor && modelo && proveedor !== modelo ? `${proveedor}/${modelo}` : l.modelo;
                const quieto = l.quietoSegundos ?? null;
                const fase = String(l.fase ?? "").toLowerCase();
                const sonando = fase === "analizando";
                const esperandoProveedor =
                    /esperando proveedor/i.test(fase) || (sonando && /esperando proveedor/i.test(String(l.subfase ?? "")));
                const externo = String(l.cola ?? "").startsWith("externo-");
                const enLaMac = (l.donde ?? "mac") === "mac";
                const proceso = escritores?.[l.tarea];
                const puerta = /^(tsc|tests?|testing|probando|revision|revisión|integrando|cableado|alcance|impacto|verificando)$/.test(fase);
                const etapa = avanceDe(l.fase, estadoDe(l.tarea));
                const nEtapa = etapa.etapa ? ETAPAS.indexOf(etapa.etapa as (typeof ETAPAS)[number]) + 1 : 0;
                const etapaTexto = etapa.etapa ? `etapa ${nEtapa} de ${ETAPAS.length} · ${etapa.etapa}` : "sin empezar";
                let estado: string;
                let porque: string;
                const nubeGh = l.donde === "nube-gh";
                const latidoViejo = !enLaMac && !nubeGh && (l.latidoHaceS ?? 0) > 180
                    ? ` · último latido hace ${Math.round((l.latidoHaceS ?? 0) / 60)} min (con el freno de consumo, ese medio late cada 10 min)`
                    : "";
                if (nubeGh) {
                    // (PDA1012) La nube de GitHub: el paso REAL de su job y las tareas de su tanda.
                    const f = l.pasoViejo ? "escribiendo" : faseDePasoNube(l.paso);
                    estado = l.atasco?.cancelar ? "atascado" : f === "escribiendo" ? "escribiendo" : f;
                    const tanda = l.tareasDeTanda ?? [];
                    const quien2 = l.trabajador && l.trabajadores ? `trabajador ${l.trabajador} de ${l.trabajadores}` : "trabajador";
                    porque =
                        `${quien2} en GitHub Actions · paso «${l.paso ?? "sin dato del job todavía"}»${l.pasos ? ` (${l.pasos})` : ""}` +
                        (tanda.length
                            ? ` · su tanda: ${tanda.slice(0, 6).join(", ")}${tanda.length > 6 ? ` y ${tanda.length - 6} más` : ""} · qué tarea lleva cada trabajador lo dice su rama al entregar`
                            : " · su cola ya no está en esta neurona") +
                        (l.pasoViejo
                            ? ` · GitHub sigue dando «${l.paso}», pero el job lleva más de ${MINUTOS_TOPE_PREPARACION} min en marcha y los topes por paso del workflow cortan la preparación antes: ya escribe`
                            : "") +
                        (l.atasco
                            ? ` · ATASCO: ${l.atasco.motivo} · ${l.atasco.cancelar ? "el director de la nube lo cancela y devuelve sus tareas sin gastarles un envío" : "el director avisa y no lo corta (puede estar trabajando)"}`
                            : "");
                } else if (l.donde === DONDE_CLAUDE_NUBE) {
                    estado = "escribiendo";
                    porque = `${TEXTO_CLAUDE_NUBE}${l.url ? ` · ${l.url}` : ""}`;
                } else if (l.donde === DONDE_CLOUDROOM) {
                    // (CRM1024K) Lo que vio `seguir` en el hilo, no un «escribiendo» a ciegas: 14 hilos
                    // parados por un 429 de NIM salían escribiendo (2026-10-24).
                    const base = `${TEXTO_CLOUDROOM}${l.modelo ? ` · ${l.modelo}` : ""}`;
                    const veces = l.reanudaciones ? ` · reanudado ${l.reanudaciones} ${l.reanudaciones === 1 ? "vez" : "veces"}` : "";
                    if (l.parado === "cupo" || l.parado === "modelo") {
                        estado = "esperando modelo";
                        porque = `${base} · ${l.parado === "cupo" ? "su proveedor cortó por cupo (429)" : "su modelo no existe para esta cuenta"}: MetaGenesis lo reanuda en el MISMO hilo (sin gastar otro del cupo) cuando haya hueco, con otro modelo si hace falta${veces}`;
                    } else if (l.parado) {
                        estado = "sin escribir";
                        porque = `${base} · el hilo terminó: MetaGenesis trae su rama o su diff-patch, o devuelve la tarea al enjambre${veces}`;
                    } else {
                        estado = "escribiendo";
                        porque = `${base}${veces}`;
                    }
                } else if (l.donde === DONDE_ORACLE && l.trabajadores) {
                    // (CAP1026O) Los trabajadores del orquestador del A1, leídos del ciclo del nodo: no se
                    // sabe qué tarea lleva cada uno (lo dice su rama al entregar) ni si escribe o comprueba.
                    estado = "trabajando en el A1";
                    const tanda = l.tareasDeTanda ?? [];
                    porque =
                        `${TEXTO_ORACLE} · trabajador ${l.trabajador ?? 1} de ${l.trabajadores}` +
                        (tanda.length
                            ? ` · su tanda: ${tanda.slice(0, 6).join(", ")}${tanda.length > 6 ? ` y ${tanda.length - 6} más` : ""} · qué tarea lleva cada trabajador lo dice su rama al entregar`
                            : " · su cola no está en esta neurona (una de la bandeja de MetaGenesis)") +
                        ` · su estado llega con el ciclo del nodo (cada 30 min; último hace ${Math.round((l.latidoHaceS ?? 0) / 60)} min)`;
                } else if (l.donde === DONDE_DIRECCION) {
                    // MED1113A: un agente de la dirección con señal MEDIDA en los últimos minutos (su árbol, su
                    // carpeta de trabajo o su latido). No se sabe si en este momento escribe o espera una prueba:
                    // se dice «trabajando» y de dónde salió la señal, nunca «escribiendo» a ciegas.
                    estado = "trabajando";
                    porque = `${TEXTO_DIRECCION} · ${l.senal ?? "señal"} hace ${Math.round((l.quietoSegundos ?? 0) / 60)} min${l.fase && l.fase !== "trabajando" ? ` · ${l.fase}` : ""}${l.arbol ? ` · ${l.arbol}` : ""}${l.rama ? ` · rama ${l.rama}` : ""} · no se entrega al enjambre`;
                } else if (l.donde === DONDE_CARRIL_CLAUDE) {
                    // MED1111E: una tarea `en_curso` del registro del carril de Claude con el latido del carril
                    // reciente (con el latido viejo no llega aquí: `agentesDeCarrilClaude` no la cuenta).
                    estado = "escribiendo";
                    porque = `${TEXTO_CARRIL_CLAUDE} · figura en curso en su registro y el latido del carril es reciente`;
                } else if (externo) {
                    estado = "trabajando fuera";
                    porque = `fase: ${l.fase ?? "sin fase"} · avisa al cambiar de fase (no escribe registro en la Mac)`;
                } else if (sonando) {
                    estado = "soñando";
                    porque = `imaginación profunda · ${l.subfase || "analizando"} (lee, no escribe código)`;
                } else if (/esperando aprobaci|visto bueno/.test(fase)) {
                    // La rama está hecha y espera una decisión: no escribe nadie, y no es un fantasma.
                    estado = "esperando aprobación";
                    const revisor = (d.progreso[l.tarea] as { revisor?: string } | undefined)?.revisor;
                    porque =
                        revisor === "bloqueante"
                            ? "rama lista con revisión BLOQUEANTE: la reparación automática la rehace o la decide el director"
                            : "rama lista y en verde: espera tu visto bueno";
                } else if (esperandoProveedor) {
                    estado = "esperando modelo";
                    porque = `ningún modelo con cupo ahora mismo: espera su turno (lleva ${l.minutos} min)`;
                } else if (puerta) {
                    estado = proceso ? "corrigiendo" : "comprobando";
                    porque = proceso
                        ? `el modelo corrige lo que falló en ${fase} · proceso ${proceso.pid} vivo`
                        : `el orquestador pasa ${fase === "tsc" ? "los tipos (tsc)" : fase.startsWith("test") || fase === "probando" ? "las pruebas" : fase.startsWith("revis") ? "la revisión" : fase}: no escribe ningún modelo`;
                } else if (enLaMac && escritores && !proceso && (quieto === null || quieto > 90)) {
                    estado = "sin proceso";
                    porque = "el latido dice que escribe, pero no hay ningún proceso escribiendo esta tarea: es un latido viejo";
                } else if (quieto !== null && quieto > 180) {
                    estado = "sin escribir";
                    porque = `lleva ${Math.round(quieto / 60)} min sin escribir${proceso ? ` · el proceso ${proceso.pid} sigue vivo` : ""}`;
                } else {
                    estado = "escribiendo";
                    // (PDA1012) Nunca «undefined»: sin bytes medidos se dice que no los hay.
                    const escrito = bytesLegibles(l.bytesLog);
                    porque = `${escrito ?? "sin bytes medidos todavía"}${proceso ? ` · proceso ${proceso.pid}` : ""}${enLaMac ? "" : ` · en ${dondeCorto(l.donde)}`}`;
                }
                if (latidoViejo && !nubeGh && !(l.donde === DONDE_ORACLE && l.trabajadores)) porque += latidoViejo;
                const cola = String(l.cola ?? "").replace(/^cola-/, "");
                const fila: FilaMedidor = {
                    id: enLaMac
                        ? l.tarea
                        : nubeGh
                          ? `${l.tarea} · ${l.trabajador && l.trabajadores ? `trabajador ${l.trabajador} de ${l.trabajadores}` : "trabajador"} · ${l.minutos} min`
                          : l.donde === DONDE_ORACLE && l.trabajadores
                            ? `${l.tarea} · A1 de Oracle · trabajador ${l.trabajador ?? 1} de ${l.trabajadores} · ${l.minutos} min`
                            : `${l.tarea} · ${dondeCorto(l.donde)} · ${modelo || "agente"} · ${l.minutos} min`,
                    // El id ya va en la cabecera de la tarjeta: aquí, solo QUÉ es la tarea.
                    titulo: externo && l.titulo ? l.titulo : titulo(l.tarea) !== l.tarea ? titulo(l.tarea) : "sin título en su cola",
                    estado,
                    porcentaje: etapa.porcentaje,
                    etapa: etapaTexto,
                    quien: nubeGh
                        ? `GitHub Actions · ${l.paso ? `paso «${l.paso}»` : "sin paso"}${cola ? ` · tanda ${cola}` : ""}`
                        : `${modeloTexto} · ${dondeCorto(l.donde)}${cola ? ` · tanda ${cola}` : ""}`,
                    desde: `${l.minutos} min`,
                    porque,
                    ficha: fichaDeAgente(l, d.progreso[l.tarea], d.obras?.[l.tarea], d.repoGitHub),
                    historial: d.historiales?.[l.tarea]?.slice(0, 6),
                    acciones: [],
                };
                return fila;
            });
            const fantasmas = [
                ...filasTodas.filter((f) => f.estado === "sin proceso"),
                ...(d.fantasmas ?? []).map((id) => ({ id })),
            ];
            const filas = filasTodas.filter((f) => f.estado !== "sin proceso");
            // MED1111E: las tareas del carril de Claude con el latido viejo NO cuentan como agentes vivos, pero
            // se nombran: «basta de ilusiones» también vale para no esconder lo que se quedó sin latido.
            const carrilSinLatido = vistaCarril(d.enMarcha?.carril, ahora ?? Date.now());
            const avisoCarril =
                carrilSinLatido.estado === "sin-latido" && carrilSinLatido.sinLatido.length
                    ? `Carril de Claude: ${carrilSinLatido.texto}. Sin latido: ${carrilSinLatido.sinLatido.map((t) => t.id).join(", ")}.`
                    : undefined;
            // MED1113A: los de la dirección en silencio tampoco cuentan, pero se nombran con su hora.
            const direccion = vistaDireccion(d.enMarcha?.direccion, ahora ?? Date.now());
            const avisoDireccion = direccion.enSilencio.length
                ? `Dirección: ${direccion.enSilencio.length} en silencio (sin señal en ${VIDA_DIRECCION_MIN} min, no cuentan): ${direccion.enSilencio.map((p) => `${p.id} ${p.linea}`).join(" · ")}.`
                : d.enMarcha?.direccion === null
                  ? "Dirección: no se pudo medir sus procesos ahora (procesos_direccion.py no contestó): esta cifra no los incluye."
                  : undefined;
            const aviso = [avisoCarril, avisoDireccion].filter(Boolean).join(" ") || undefined;
            const cuenta = (e: string) => filas.filter((f) => f.estado === e).length;
            const partes = [
                [cuenta("escribiendo"), "escribiendo"],
                [cuenta("trabajando"), "de la dirección"], // MED1113A
                [cuenta("corrigiendo"), "corrigiendo"],
                [cuenta("sin escribir"), "sin escribir"],
                [cuenta("comprobando"), "comprobando"],
                [cuenta("esperando modelo"), "esperando modelo"],
                [cuenta("esperando aprobación"), "esperando aprobación"],
                [cuenta("soñando"), "soñando"],
                [cuenta("preparando"), "preparando su máquina"],
                [cuenta("atascado"), "atascados (el director actúa)"],
                [cuenta("sin dato del paso"), "trabajando sin dato del paso de GitHub"],
                [cuenta("entregando"), "entregando"],
                [cuenta("esperando máquina"), "esperando máquina"],
                [cuenta("trabajando fuera"), "fuera"],
                [cuenta("trabajando en el A1"), "en el A1 de Oracle"],
            ]
                .filter(([n]) => Number(n) > 0)
                .map(([n, t]) => `${n} ${t}`);
const busca = d.buscarCapacidad;
            const cargando = busca?.en_curso
                ? { texto: "Buscando capacidad en todos los medios…", progreso: undefined }
                : undefined;
            const avisoBusca = busca && !busca.en_curso
                ? (busca.error
                    ? `Búsqueda de capacidad: ${busca.error}${busca.lineas?.length ? ` · ${busca.lineas.slice(-3).join(" · ")}` : ""}`
                    : busca.resumen
                  )
                : undefined;
            return {
                clave,
                titulo: "Agentes",
                resumen:
                    filas.length === 0
                        ? `ningún agente trabajando${fantasmas.length ? ` · ${fantasmas.length} latido(s) viejo(s) descartado(s)` : ""}`
                        : `${filas.length} en total · ${partes.join(" · ")}${
                              fantasmas.length ? ` · ${fantasmas.length} latido(s) viejo(s) descartado(s): ${fantasmas.map((f) => f.id).join(", ")}` : ""
                            }`,
                filas,
                cuenta: filas.length, // MED1113A: la cifra de la pastilla y la que coteja «Comprobar ahora»
                ...(aviso ? { aviso } : {}),
                ...(avisoBusca ? { aviso: [aviso, avisoBusca].filter(Boolean).join(" ") } : {}),
                porcentajeMedio: mediaDeAvance(filas),
                cargando,
                acciones: [...accionesDeCapacidad(d, ahora), IR_A("Ver la ramificación", "procesos")],
                vacio: fantasmas.length
                    ? `Ningún agente trabajando. ${fantasmas.length} latido(s) decían lo contrario sin ningún proceso detrás: descartados.`
                    : "Ningún agente trabajando ahora mismo.",
            };
        }

        case "imaginacion": {
            const im = pastillaImaginacion(d.imaginacion, ahora ?? Date.now());
            if (!d.imaginacion) {
                return {
                    clave,
                    titulo: "Imaginación",
                    resumen: "sin datos",
                    filas: [],
                    acciones: [],
                    aviso: "No se pudieron leer las propuestas de la imaginación: no se enseña ninguna cifra inventada.",
                    vacio: "Sin datos de la imaginación ahora mismo.",
                    imaginacion: im,
                };
            }
            const propias = filtrarPorAmbito(d.imaginacion.propuestas, d.imaginacion.ambito);
            return {
                clave,
                titulo: "Imaginación",
                resumen: propias.length ? `${im.valor} · ${im.detalle}` : "sin propuestas",
                filas: filasDeImaginacion(propias),
                acciones: [],
                vacio: `Ninguna propuesta de la imaginación en ${nombreDeAmbito(d.imaginacion.ambito)}.`,
                imaginacion: im,
            };
        }

        case "fallidas": {
            const filas = filasFallidasSinResolver(d, ahora);
            return {
                clave,
                titulo: "Fallidas sin resolver",
                resumen: filas.length
                    ? [
                          `${filas.length} sin resolver en 3 días`,
                          `${filas.filter((f) => /rehace|escalera/.test(f.porque ?? "")).length} ya con reparación en marcha`,
                          ...(() => {
                              const n = filas.filter((f) => /^necesita una persona/.test(f.porque ?? "")).length;
                              return n ? [`${n} ${n === 1 ? "necesita" : "necesitan"} a alguien`] : [];
                          })(),
                      ].join(" · ")
                    : "nada fallado sin resolver en los últimos 3 días",
                filas,
                acciones: [IR_A("Ver la ramificación", "procesos")],
                vacio: "Nada ha fallado sin resolverse en los últimos 3 días.",
            };
        }

        case "en-curso": {
            // (2026-09-22) Alex: «las tareas en curso y los agentes aún son los mismos
            // procesos cuando en realidad son conceptos diferentes». Y lo eran: esto hacía
            // `d.latidos.map(...)`, o sea UNA FILA POR AGENTE. Cuatro agentes sobre la misma
            // tarea salían como cuatro tareas, y los dos números no podían diferir nunca
            // —ayer los dos decían 8—. Son dos preguntas distintas:
            //   · Agentes        → cuántos TRABAJADORES hay vivos.
            //   · Tareas en curso → cuántas TAREAS DISTINTAS se están haciendo.
            // Así que aquí se agrupa por tarea y se dice cuántos agentes lleva cada una.
            const filas: FilaMedidor[] = agruparPorTarea(d.latidos).map(({ latido: l, agentes }) => {
                const avance = avanceDe(l.fase, estadoDe(l.tarea));
                const quienEs =
                    l.donde === DONDE_DIRECCION
                        ? `${l.modelo} · dirección${l.arbol ? ` · ${l.arbol}` : ""}` // MED1113A
                        : `${l.proveedor ?? l.modelo.split("/")[0]} · ${l.modelo.split("/").slice(-1)[0]} en ${l.donde}`;
                const ola = olaDeTarea(d, l.tarea);
                const quien = agentes > 1 ? `${agentes} agentes · ${quienEs}` : quienEs;
                return {
                    id: l.tarea,
                    titulo: titulo(l.tarea),
                    estado: l.fase,
                    porcentaje: avance.porcentaje,
                    etapa: avance.etapa,
                    quien: ola ? `${ola} · ${quien}` : quien,
                    desde: `${l.minutos} min`,
                    // MED1113A: un agente de la dirección no tiene fases del orquestador: su señal ya se midió.
                    porque:
                        l.donde === DONDE_DIRECCION
                            ? `${TEXTO_DIRECCION} · ${l.senal ?? "señal"} hace ${Math.round((l.quietoSegundos ?? 0) / 60)} min`
                            : l.minutos > 45
                              ? "lleva mucho sin cambiar de fase"
                              : undefined,
                    ficha: fichaDeTarea(
                        l.tarea,
                        d.progreso[l.tarea],
                        d.declarados?.[l.tarea],
                        d.obras?.[l.tarea],
                        d.repoGitHub,
                        l,
                        ola,
                    ),
                    historial: d.historiales?.[l.tarea]?.slice(0, 6),
                    acciones: [
                        { clase: "comprobar-agente", texto: "Comprobar", destructiva: false, objetivo: l.tarea },
                    ],
                };
            });
            // Un `en_curso` sin latido es un estado rancio, y verlo es media reparación.
            // (1103 · P) Los sueños (análisis «Sueño · área × lente», ids SA…) van aparte y al final: mezclados con el
            // trabajo parecía que «hay muchos soñando y pocos trabajando».
            const esSueno = (id: string) => /^SA\d/.test(id) || titulo(id).startsWith("Sueño ·");
            const rancias = Object.entries(d.progreso)
                .filter(([id, v]) => v?.estado === "en_curso" && !d.latidos.some((l) => l.tarea === id))
                .map(([id, v]) => ({
                    id,
                    titulo: titulo(id),
                    estado: esSueno(id) ? "sueño sin agente" : "en_curso sin agente",
                    porcentaje: 0,
                    porque: esSueno(id)
                        ? "un sueño (análisis) figura en curso sin agente: su tanda ya no lo lleva; se vuelve a soñar cuando haya sitio"
                        : "figura en curso pero ningún agente late por ella: estado rancio",
                    desde: v.t,
                    quien: olaDeTarea(d, id),
                    ficha: fichaDeTarea(
                        id,
                        v,
                        d.declarados?.[id],
                        d.obras?.[id],
                        d.repoGitHub,
                        undefined,
                        olaDeTarea(d, id),
                    ),
                    historial: d.historiales?.[id]?.slice(0, 6),
                    // Una rancia no ocupa a nadie: «Reasignar ya» la devuelve a pendiente y la
                    // pone la primera de la cola viva.
                    acciones: [
                        { clase: "asignar-tarea" as const, texto: "Reasignar ya", destructiva: false },
                        ...accionesDeTarea(v.estado),
                    ],
                }));
            const ranciasTrabajo = rancias.filter((r) => !esSueno(r.id));
            const suenosSueltos = rancias.filter((r) => esSueno(r.id));
            const todas = [...ranciasTrabajo, ...filas, ...suenosSueltos];
            const medio = mediaDeAvance([...ranciasTrabajo, ...filas]);
const busca = d.buscarCapacidad;
            const cargando = busca?.en_curso
                ? { texto: "Buscando capacidad en todos los medios…", progreso: undefined }
                : undefined;
            const avisoBusca = busca && !busca.en_curso
                ? (busca.error
                    ? `Búsqueda de capacidad: ${busca.error}${busca.lineas?.length ? ` · ${busca.lineas.slice(-3).join(" · ")}` : ""}`
                    : busca.resumen
                  )
                : undefined;
            return {
                clave,
                titulo: "Tareas en curso",
                resumen:
                    filas.length === 0
                        ? "ninguna tarea en curso"
                        : `${filas.length} en marcha · ${d.latidos.length} agente(s) sobre ellas · ${medio} % de avance medio${
                              ranciasTrabajo.length ? ` · ${ranciasTrabajo.length} rancias` : ""
                            }${suenosSueltos.length ? ` · ${suenosSueltos.length} sueño(s) sin agente` : ""}`,
                filas: todas,
                // MED1113A: la pastilla cuenta lo que ALGUIEN hace ahora; las rancias y los sueños sin agente van en
                // la ventana con su porqué, pero no son «en curso» (antes la pastilla los sumaba y el resumen no).
                cuenta: filas.length,
                porcentajeMedio: medio,
                ...(avisoBusca ? { aviso: avisoBusca } : {}),
                cargando,
                acciones: [...accionesDeCapacidad(d, ahora), IR_A("Ver la ramificación", "procesos")],
                vacio: "Ninguna tarea en curso ahora mismo.",
            };
        }

        case "listas": {
            // Por qué NO las está cogiendo nadie, que es la pregunta de verdad cuando ves
            // «13 listas · 0 agentes». Son tres situaciones distintas y hasta ahora las tres
            // se veían igual: un número en rojo.
            // (2026-09-22) Decía «no hay orquestador vivo» con OCHO agentes escribiendo en la
            // nube: `enjambreVivo` mira el orquestador de la MAC, y con toda la tanda fuera
            // ese orquestador no tiene por qué estar. Un agente midiéndose a sí mismo es
            // mejor prueba de que el enjambre trabaja que cualquier proceso local.
            const agentesAhora = (d.latidos ?? []).length;
            const porQueNadieLasCoge = d.enjambrePausado
                ? "el enjambre está EN PAUSA: nadie las va a coger hasta que se reanude"
                : d.enjambreVivo
                  ? "el enjambre está vivo y las va cogiendo por tandas, según los trabajadores libres"
                  : agentesAhora > 0
                    ? `no hay orquestador en la Mac, pero ${agentesAhora} agente(s) están trabajando en otros medios`
                    : "no hay orquestador vivo; el vigilante lo relanza solo en menos de 90 s";
            const asuntosDeMain = d.asuntosDeMain;
            const asuntosDisponibles = typeof asuntosDeMain === "string";
            // Sin una lectura fiable no se adivina: ocultar trabajo válido sería
            // peor que mostrarlo y avisar con claridad de que falta comprobar Git.
            const ejecutables = asuntosDisponibles
                ? d.ejecutables.filter((t) => !idIntegradoEnAsuntos(t.id, asuntosDeMain))
                : d.ejecutables;
            const avisoGit = asuntosDisponibles
                ? ""
                : " · no se pudieron leer los asuntos de Git; no se filtró por commits";
            // Las que esperan a otra tarea NO se pueden coger, por mucho que estén
            // definidas: decir lo contrario es lo que hacía parecer averiado al enjambre.
            const libres = ejecutables.filter((t) => !t.esperaA?.length);
            const atadas = ejecutables.filter((t) => t.esperaA?.length);

            // (2026-09-22) LA VENTANA ENSEÑA LO QUE CUENTA LA PASTILLA, Y NADA MÁS.
            // Antes se listaban también las atadas, con su etiqueta «espera a otra tarea»:
            // la pastilla decía 1 y debajo había CINCO tarjetas. Peor aún, RM6, RM7 y RM8
            // salían a la vez aquí y en «Bloqueadas», que es donde de verdad viven. Una
            // tarea, un sitio. Las que esperan se nombran en una línea al pie, que dice
            // cuántas son y dónde mirarlas, sin fingir que son trabajo disponible.
            const filas: FilaMedidor[] = libres.map((t) => ({
                id: t.id,
                titulo: t.titulo,
                estado: "lista",
                // 0 % de seis etapas: definida y sin empezar. Con la barra al lado se ve
                // de un vistazo lo que queda por delante de cada una.
                porcentaje: 0,
                porque: t.ola ? `de la ola ${t.ola} · ${porQueNadieLasCoge}` : porQueNadieLasCoge,
                acciones: [
                    { clase: "asignar-tarea" as const, texto: "Asignar ya", destructiva: false },
                    { clase: "comprobar-asignacion" as const, texto: "¿Puede entrar?", destructiva: false },
                    ...accionesDeTarea("pendiente"),
                ],
            }));

            // (PDA1012) Alex: las que esperan a otra van DENTRO de la lista, reordenadas: primero las
            // que se pueden coger ya y después, en el orden en que se irán soltando, las que esperan,
            // cada una con «espera a X, que va por Y». La pastilla sigue contando solo las que se
            // pueden coger (las de abajo llevan `ESPERA_A_OTRA` y `centro-mando` no las suma).
            const ordenadas = ordenarEsperas(atadas);
            for (const t of ordenadas) {
                filas.push({
                    id: t.id,
                    titulo: t.titulo,
                    estado: ESPERA_A_OTRA,
                    porcentaje: 0,
                    etapa: t.turno > 1 ? `después de otra espera (turno ${t.turno})` : "se suelta en cuanto llegue lo que espera",
                    porque: (t.esperaA ?? []).map((dep) => `espera a ${dep}, que va por ${vaPorDe(dep, d)}`).join(" · "),
                    acciones: accionesDeTarea("pendiente"),
                });
            }
            const colaDeAtadas = atadas.length
                ? ` · después, en su orden, ${atadas.length} que espera${atadas.length === 1 ? "" : "n"} a otra tarea`
                : "";
            const resumen =
                libres.length === 0 && atadas.length === 0
                    ? "sin trabajo ejecutable"
                    : libres.length === 0
                      ? `ninguna se puede coger ya${colaDeAtadas}`
                      : `${libres.length} se pueden coger ya · ${porQueNadieLasCoge}${colaDeAtadas}`;

            const busca = d.buscarCapacidad;
            const cargando = busca?.en_curso
                ? { texto: "Buscando capacidad en todos los medios…", progreso: undefined }
                : undefined;
            const avisoBusca = busca && !busca.en_curso
                ? (busca.error
                    ? `Búsqueda de capacidad: ${busca.error}${busca.lineas?.length ? ` · ${busca.lineas.slice(-3).join(" · ")}` : ""}`
                    : busca.resumen
                  )
                : undefined;
            return {
                clave,
                titulo: "Listas para trabajar",
                resumen: resumen + avisoGit,
                filas,
                porcentajeMedio: 0,
                ...(avisoBusca ? { aviso: avisoBusca } : {}),
                cargando,
                acciones: [...accionesDeCapacidad(d, ahora), IR_A("Ver procesos", "procesos")],
                vacio: "No queda trabajo ejecutable: todo lo definido está integrado, bloqueado o esperándote.",
            };
        }

        case "proveedores": {
            const filas: FilaMedidor[] = d.proveedores.map((p) => ({
                id: p.id,
                titulo: p.id,
                estado: p.estado,
                porque: p.motivo,
                acciones: [],
            }));
            const malos = filas.filter((f) => f.estado !== "vivo").length;
            return {
                clave,
                titulo: "Flota de proveedores",
                resumen: `${filas.length - malos} vivos · ${malos} sin cupo o caídos`,
                filas,
                acciones: [IR_A("Ver la flota", "flota")],
                vacio: "No hay pasarelas declaradas en esta máquina.",
            };
        }

        case "tokens": {
            // (2026-09-22) Alex: «un medidor de tokens por segundo en total sumando los de
            // todos los procesos de cada api de todo el puente, en tiempo real».
            //
            // Se midió primero quién publica tokens de verdad: solo Jev, que los saca del
            // `usage` que devuelve la API. Las pasarelas guardan llamadas, coste y
            // milisegundos; opencode y codex no devuelven `usage` en absoluto — por eso el
            // medidor de agentes mide bytes. Así que aquí se suma lo que TIENE contador y
            // lo que no lo tiene se nombra, una fila por proceso, con el porqué. Repartir
            // un tokens/s a ojo entre motores que no dicen sus tokens sería exactamente la
            // cifra inventada que llevamos toda la sesión quitando.
            const tk = d.tokens;
            const cifra = (v: number) => (v < 100 ? v.toFixed(1) : String(Math.round(v)));
            const nombreDe = (id: string) =>
                (tk?.fuentes ?? []).find((f) => f.id === id)?.nombre ?? id;

            const filas: FilaMedidor[] = [];
            for (const [id, v] of Object.entries(tk?.ahora?.fuentes ?? {})) {
                const unMin = tk?.un_minuto?.fuentes?.[id];
                filas.push({
                    id,
                    titulo: nombreDe(id),
                    estado: v > 0 ? "gastando" : "en reposo",
                    porcentaje: 0,
                    etapa: `${cifra(v)} tok/s`,
                    porque:
                        unMin === undefined
                            ? "medido entre las dos últimas muestras"
                            : `${cifra(unMin)} tok/s de media en el último minuto`,
                    acciones: [],
                });
            }
            for (const f of tk?.sin_contador ?? []) {
                // (2026-09-23) Un proceso que NO gasta y uno que gasta pero no lo publica
                // no son lo mismo, y aquí salían iguales. Los cuatro agentes de la nube
                // estaban escribiendo código mientras esta lista decía «no publica tokens»
                // en gris, junto a dos motores que ni siquiera estaban encendidos.
                const cuantos = f.agentes ?? 0;
                filas.push({
                    id: f.id,
                    titulo: f.nombre,
                    estado: cuantos > 0 ? "trabajando sin contador" : "no publica tokens",
                    porcentaje: 0,
                    etapa: cuantos > 0 ? `${cuantos} agente(s)` : "—",
                    porque: f.porque,
                    acciones: [],
                });
            }

            const total = tk?.ahora?.total;
            const media = tk?.un_minuto?.total;
            const sinContador = (tk?.sin_contador ?? []).length;
            // (2026-09-22) La cifra que manda es la MEDIA DEL ÚLTIMO MINUTO, no la de los
            // últimos 5 s. El gasto va a ráfagas —un agente calla un minuto y suelta miles
            // de tokens de golpe—, así que el instantáneo marca 0 casi siempre y parece
            // roto cuando no lo está. Un minuto es lo bastante corto para llamarse «ahora»
            // y lo bastante largo para que el número signifique algo. El instantáneo sigue
            // ahí, detrás, porque para ver un pico también hace falta.
            // (2026-09-23) La frase viene TAL CUAL del archivo cuando el archivo la trae.
            // Ayer esto se calculaba aquí otra vez y el archivo decía «0 tok/s ahora mismo»
            // mientras la pantalla decía «44,2 de media»: el mismo dato, dos cuentas. Una
            // cuenta, un sitio. Lo de abajo solo se usa si el archivo es viejo y no la trae.
            const resumen = !tk
                ? "el medidor de tokens no está escribiendo: ¿corre com.starseed.tokens?"
                : tk.resumen
                  ? tk.resumen
                  : media === 0
                  ? (() => {
                        const r = resumenTokensConLatidos(d.latidos);
                        if (r.sinLatidos) return "0 tok/s: no hay agentes trabajando";
                        if (r.escribiendo > 0) return `0 tok/s: ${r.escribiendo} escribiendo con motores sin contador (codex/pasarelas)`;
                        return `0 tok/s ahora: nadie está escribiendo — ${r.texto || "ninguno en fase conocida"}`;
                      })()
                  : media === undefined || media === null
                  ? total === undefined || total === null
                      ? "aún no hay dos muestras: una tasa necesita dos"
                      : `${cifra(total)} tok/s ahora · aún sin minuto entero${
                            sinContador ? ` · ${sinContador} proceso(s) no publican tokens` : ""
                        }`
                  : `${cifra(media)} tok/s de media en 1 min${
                        total !== undefined && total !== null ? ` · ${cifra(total)} tok/s en los últimos 5 s` : ""
                    }${sinContador ? ` · ${sinContador} proceso(s) no publican tokens` : ""}`;

            return {
                clave,
                titulo: "Tokens por segundo",
                resumen,
                filas,
                porcentajeMedio: 0,
                acciones: [],
                vacio: "Nadie está gastando tokens ahora mismo.",
            };
        }

        case "contenedores": {
            // (2026-09-22) Ni un número de aquí se calcula en esta función: todos vienen
            // medidos de `contenedores_nube.py`, el mismo archivo que usa el director de la
            // nube para elegir dónde desplegar. Si esta ventana y el director dijeran cosas
            // distintas volveríamos a la enfermedad de siempre.
            const inv = d.contenedores;
            const lista = inv?.contenedores ?? [];
            const r = inv?.resumen ?? {};

            const filas: FilaMedidor[] = lista.map((c) => {
                const usable = c.estado === "listo" || c.estado === "usable";
                const ficha: DatoDeFicha[] = [
                    { etiqueta: "Servicio", valor: c.servicio },
                    { etiqueta: "Proveedor", valor: c.proveedor || "—" },
                    { etiqueta: "Máquina", valor: c.maquina || "sin dato" },
                    {
                        etiqueta: "Capacidad",
                        valor: c.jobs_simultaneos
                            ? `${c.jobs_simultaneos} job(s) simultáneo(s) × ${c.agentes_por_job} agentes = ${c.jobs_simultaneos * c.agentes_por_job}`
                            : "sin forma de lanzar agentes todavía",
                    },
                    { etiqueta: "Agentes ahora", valor: `${c.agentes_ahora} en ${c.runs_ahora} ejecución(es)` },
                    {
                        etiqueta: "Sitio libre",
                        valor: `${c.agentes_libres} agente(s)`,
                        aviso: usable && c.agentes_libres === 0,
                    },
                    { etiqueta: "Coste", valor: c.coste || "—" },
                ];
                if (c.detalle) ficha.push({ etiqueta: "Medido", valor: c.detalle });
                if (c.falta) ficha.push({ etiqueta: "Falta", valor: c.falta, aviso: true });
                if (c.siguiente_paso) ficha.push({ etiqueta: "Siguiente paso", valor: c.siguiente_paso });

                return {
                    id: c.id,
                    titulo: `${c.servicio} · ${c.proveedor || c.id}`,
                    estado: c.estado,
                    porque: usable
                        ? `${c.agentes_libres} de ${c.jobs_simultaneos * c.agentes_por_job} agente(s) libres · ${c.maquina}`
                        : c.falta || c.detalle || "no está disponible",
                    quien: c.maquina,
                    ficha,
                    acciones: c.desplegable
                        ? [
                              {
                                  clase: "desplegar-nube" as const,
                                  texto: `Desplegar ${c.agentes_por_job} agentes aquí`,
                                  destructiva: false,
                              },
                          ]
                        : [],
                };
            });

            const libres = r.agentes_libres ?? 0;
            const tope = r.agentes_tope ?? 0;
            const busca = d.buscarCapacidad;
            const cargando = busca?.en_curso
                ? { texto: "Buscando capacidad en todos los medios…", progreso: undefined }
                : undefined;
            const avisoBusca = busca && !busca.en_curso
                ? (busca.error
                    ? `Búsqueda de capacidad: ${busca.error}${busca.lineas?.length ? ` · ${busca.lineas.slice(-3).join(" · ")}` : ""}`
                    : busca.resumen
                  )
                : undefined;
            return {
                clave,
                titulo: "Contenedores en la nube",
                resumen: inv
                    ? `${r.agentes_ahora ?? 0} agente(s) trabajando · ${libres} libre(s) de ${tope} · ${r.usables ?? 0} de ${r.contenedores ?? 0} servicio(s) usable(s)${inv.generado ? ` · medido ${inv.generado}` : ""}`
                    : "sin medir todavía: pulsa «Buscar más capacidad en todos los medios»",
                filas,
                ...(avisoBusca ? { aviso: avisoBusca } : {}),
                cargando,
                acciones: [...accionesDeCapacidad(d, ahora), IR_A("Ver la flota", "flota")],
                vacio: `Ningún contenedor medido aún. «Buscar más capacidad en todos los medios» sondea ${CONTENEDORES_OPCIONES.map(o => o.nombre).join(", ")}.`,
            };
        }

        case "credito-claude": {
            // (2026-10-04) Los LÍMITES DEL PLAN de Claude (sesión ~5 h, semanal y opcionalmente
            // modelo concreto) leídos desde ~/.starseed/limites-claude.json. No hay API: la
            // dirección los toma manualmente desde claude.ai → Uso y los guarda con
            // scripts/puente/limites_claude.py declarar …
            const cfg = d.limitesClaude;
            if (!cfg) {
                return {
                    clave,
                    titulo: "Claude · límites del plan",
                    resumen: "Sin lectura todavía: la dirección la toma de claude.ai → Uso en su próxima revisión.",
                    filas: [],
                    acciones: [],
                    vacio: "Sin lectura todavía: la dirección la toma de claude.ai → Uso en su próxima revisión.",
                };
            }
            const e = estadoLimitesClaude(cfg, Date.now());
            const filas: FilaMedidor[] = [];
            
            // Sesión
            if (e.sesion) {
                filas.push({
                    id: "sesion",
                    titulo: "Sesión (~5 h)",
                    estado: e.sesion.tono,
                    porque: `${e.sesion.pct} % · ${e.sesion.reinicio}, con proyección ${e.sesion.proyeccion !== null ? Math.round(e.sesion.proyeccion) + " %" : "sin coste"}`,
                    enlace: ENLACE_USO_CLAUDE,
                    acciones: [],
                    ficha: [
                        { etiqueta: "Usado", valor: `${e.sesion.pct} %` },
                        { etiqueta: "Queda", valor: `${e.sesion.queda} %` },
                        { etiqueta: "Reinicia", valor: e.sesion.reinicio },
                        { etiqueta: "Coste por revisión", valor: e.sesion.coste !== null ? `≤ ${e.sesion.coste} %` : "sin coste" },
                        { etiqueta: "Revisiones programadas antes del reinicio", valor: e.programadasEnSesion.toString() },
                        { etiqueta: "Leído", valor: e.lecturaHaceMin !== null ? `${e.lecturaHaceMin} min` : "desconocido" },
                    ],
                });
            }
            
            // Semana
            if (e.semana) {
                filas.push({
                    id: "semana",
                    titulo: "Semana",
                    estado: e.semana.tono,
                    porque: `${e.semana.pct} % · ${e.semana.reinicio}`, 
                    enlace: ENLACE_USO_CLAUDE,
                    acciones: [],
                    ficha: [
                        { etiqueta: "Usado", valor: `${e.semana.pct} %` },
                        { etiqueta: "Queda", valor: `${e.semana.queda} %` },
                        { etiqueta: "Reinicia", valor: e.semana.reinicio },
                        { etiqueta: "Coste por revisión", valor: e.semana.coste !== null ? `≤ ${e.semana.coste} %` : "sin coste" },
                        { etiqueta: "Revisiones programadas antes del reinicio", valor: e.programadasEnSemana.toString() },
                    ],
                });
            }
            
            // Semana · <modeloNombre> si hay modelo
            if (e.modelo && e.modeloNombre) {
                filas.push({
                    id: "modelo",
                    titulo: `Semana · ${e.modeloNombre}`,
                    estado: e.modelo.tono,
                    porque: `${e.modelo.pct} % · ${e.modelo.reinicio}`, 
                    enlace: ENLACE_USO_CLAUDE,
                    acciones: [],
                    ficha: [
                        { etiqueta: "Usado", valor: `${e.modelo.pct} %` },
                        { etiqueta: "Queda", valor: `${e.modelo.queda} %` },
                        { etiqueta: "Reinicia", valor: e.modelo.reinicio },
                        { etiqueta: "Coste por revisión", valor: e.modelo.coste !== null ? `≤ ${e.modelo.coste} %` : "sin coste" },
                    ],
                });
            }
            
            return {
                clave,
                titulo: "Claude · límites del plan",
                resumen: resumenLimitesClaude(e),
                filas,
                acciones: [],
                aviso: e.desactualizada || e.recomendacion ? (e.recomendacion || `Desactualizada: la lectura tiene más de 120 min`) : undefined,
                vacio: undefined,
            };
        }

        case "antigravity": {
            // GEM1119D: la decisión (cuota, reserva del 20 %, estado y papeles) vive en el módulo
            // puro; aquí solo se elige el resumen ya leído o el «sin medir aún» de respaldo.
            const r = d.antigravity ?? resumirAntigravity(null, null, ahora ?? Date.now());
            return detalleAntigravity(r);
        }

        case "creditos": {
            const doc = d.creditosPago;
            const progreso = d.progreso ?? {};
            const registro = d.cloudroomRegistro ?? [];
            const ahoraMs = ahora ?? Date.now();

            if (!doc || !doc.medidores) {
                return {
                    clave,
                    titulo: "Créditos de pago",
                    resumen: "Sin lecturas todavía",
                    filas: [],
                    acciones: [],
                    vacio: "Sin lecturas todavía: el servicio com.starseed.medidores lee Claude y Codex por terminal cada 10 min.",
                };
            }

            // Usar estadoCreditos para las filas principales (compatibilidad con tests y UI existente)
            const estados = estadoCreditos(doc, ahoraMs);
            if (estados.length === 0) {
                return {
                    clave,
                    titulo: "Créditos de pago",
                    resumen: "Sin lecturas todavía",
                    filas: [],
                    acciones: [],
                    vacio: "Sin lecturas todavía: el servicio com.starseed.medidores lee Claude y Codex por terminal cada 10 min.",
                };
            }

            // También construir el resumen enriquecido con el nuevo módulo puro para Cloudroom
            const resumenMedios = construirResumenMedios(
                doc.medidores as Record<string, unknown>,
                registro.reduce((acc, h, i) => { acc[String(i)] = h; return acc; }, {} as Record<string, unknown>),
                progreso as Record<string, unknown>,
                ahoraMs
            );

            const fchaReinicio = (iso: string) =>
                new Intl.DateTimeFormat("es", { weekday: "short", hour: "numeric", minute: "2-digit" }).format(new Date(iso));

            // Resumen general: peor medidor y SU ventana más usada
            const peso = { peligro: 2, aviso: 1, ok: 0 } as const;
            const masUsada = (e: (typeof estados)[number]) =>
                e.ventanas.reduce((m, v) => Math.max(m, v.usado_pct), 0);
            const peor = estados.reduce((p, e) => {
                if (peso[e.tono] !== peso[p.tono]) return peso[e.tono] > peso[p.tono] ? e : p;
                return masUsada(e) > masUsada(p) ? e : p;
            }, estados[0]);
            const ventanaPeor = peor.ventanas.reduce((a, b) => (b.usado_pct > a.usado_pct ? b : a), peor.ventanas[0]);
            const resumen = ventanaPeor
                ? `${estados.length} créditos · peor: ${peor.nombre}, ${ventanaPeor.etiqueta} al ${ventanaPeor.usado_pct} %`
                : `${estados.length} créditos · peor: ${peor.nombre}`;

            const filas: FilaMedidor[] = estados.map(e => {
                const porque = [e.resumen, ...e.textoExtras].join(" · ");
                const ficha: DatoDeFicha[] = [];
                for (const v of e.ventanas) {
                    const partes = [`${v.usado_pct} % usado`, `queda ${v.queda} %`];
                    if (v.reiniciada) partes.push("se reinició");
                    else if (v.reinicia) partes.push(`reinicia ${fchaReinicio(v.reinicia)}`);
                    ficha.push({ etiqueta: v.etiqueta, valor: partes.join(" · ") });
                }
                if (e.saldo) {
                    const valor = new Intl.NumberFormat("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(e.saldo.valor);
                    ficha.push({ etiqueta: "Saldo", valor: `${valor} ${e.saldo.unidad}` });
                }
                ficha.push({ etiqueta: "Fuente", valor: doc.medidores[e.id]?.fuente ?? "—" });
                const hace = e.haceMin !== null ? `${e.haceMin} min` : "desconocido";
                ficha.push({ etiqueta: "Leído hace", valor: hace });

                // Cloudroom: sección "En qué se usó" si hay extras - usar el nuevo resumen enriquecido
                const medidorOriginal = doc.medidores[e.id];
                const extras = medidorOriginal?.extras;
                if (extras && (e.id === "cloudroom" || extras.resumen || extras.hilos)) {
                    // Usar el nuevo módulo para datos enriquecidos
                    const cr = resumenMedios.cloudroom;
                    if (cr) {
                        // Créditos detallados
                        if (cr.creditos) {
                            ficha.push({ etiqueta: "—", valor: "Créditos Cloudroom" });
                            ficha.push({ etiqueta: "Usado", valor: String(cr.creditos.usado) });
                            ficha.push({ etiqueta: "Límite", valor: String(cr.creditos.limite) });
                            ficha.push({ etiqueta: "Restante", valor: String(cr.creditos.restante) });
                            ficha.push({ etiqueta: "Porcentaje", valor: `${cr.creditos.pct} %` });
                            if (cr.creditos.reinicia) ficha.push({ etiqueta: "Reinicia", valor: fchaReinicio(cr.creditos.reinicia) });
                            ficha.push({ etiqueta: "Fuente", valor: cr.fuente });
                            if (cr.error) ficha.push({ etiqueta: "Error", valor: cr.error, aviso: true });
                        }

                        if (cr.ritmoPorDia !== null) {
                            ficha.push({ etiqueta: "Ritmo/día", valor: `${cr.ritmoPorDia} créditos/día` });
                        }
                        if (cr.diasRestantes !== null) {
                            ficha.push({ etiqueta: "Días hasta reinicio", valor: `${cr.diasRestantes} día${cr.diasRestantes !== 1 ? "s" : ""}` });
                        }

                        // Por tarea (desde construirResumenMedios)
                        if (cr.porTarea.length > 0) {
                            ficha.push({ etiqueta: "—", valor: "Por tarea" });
                            for (const pt of cr.porTarea.slice(0, 10)) {
                                const harnessModelo = [pt.harness, pt.modelo].filter(Boolean).join("/") || "—";
                                ficha.push({
                                    etiqueta: "·",
                                    valor: `${pt.tarea} · ${harnessModelo} · ${pt.creditos} créditos · ${pt.resultado}`,
                                });
                            }
                            if (cr.porTarea.length > 10) {
                                ficha.push({ etiqueta: "·", valor: `y ${cr.porTarea.length - 10} más` });
                            }
                        }

                        // Catálogo de agentes
                        if (cr.catalogo.length > 0) {
                            ficha.push({ etiqueta: "—", valor: "Catálogo de agentes" });
                            for (const cat of cr.catalogo) {
                                ficha.push({ etiqueta: "·", valor: `${cat.harness}: ${cat.modelos} modelo${cat.modelos !== 1 ? "s" : ""}` });
                            }
                        }

                        // Historial 7 días
                        if (cr.ultimos7 !== null || cr.antes7 !== null) {
                            ficha.push({ etiqueta: "—", valor: "Historial 7 días" });
                            if (cr.ultimos7 !== null) ficha.push({ etiqueta: "Últimos 7", valor: String(cr.ultimos7) });
                            if (cr.antes7 !== null) ficha.push({ etiqueta: "Antes 7", valor: String(cr.antes7) });
                        }

                        // También mantener la sección "En qué se usó" original de leerExtrasCloudroom para compatibilidad
                        const { resumen: crResumen, hilos: crHilos } = leerExtrasCloudroom(extras);
                        if (crResumen || (crHilos && crHilos.length > 0)) {
                            ficha.push({ etiqueta: "—", valor: "En qué se usó" });
                            if (crHilos && crHilos.length > 0) {
                                const hilosOrdenados = [...crHilos].sort((a, b) =>
                                    Date.parse(b.creado) - Date.parse(a.creado)
                                );
                                const maxMostrar = 8;
                                const mostrar = hilosOrdenados.slice(0, maxMostrar);
                                for (const h of mostrar) {
                                    const harnessModelo = [h.harness, h.modelo].filter(Boolean).join("/") || "—";
                                    const entrego = h.entrego ? " · entregó" : "";
                                    ficha.push({
                                        etiqueta: "·",
                                        valor: `${h.tarea} · ${harnessModelo} · ${h.estado}${entrego}`,
                                    });
                                }
                                if (hilosOrdenados.length > maxMostrar) {
                                    ficha.push({
                                        etiqueta: "·",
                                        valor: `y ${hilosOrdenados.length - maxMostrar} más`,
                                    });
                                }
                            }
                            if (crResumen) {
                                ficha.push({
                                    etiqueta: "Cupo",
                                    valor: `${crResumen.usados}/${crResumen.usados + crResumen.quedan}`,
                                });
                                const resumenPartes: string[] = [];
                                if (crResumen.entregados > 0) resumenPartes.push(`${crResumen.entregados} entregado${crResumen.entregados > 1 ? "s" : ""}`);
                                if (crResumen.olvidados > 0) resumenPartes.push(`${crResumen.olvidados} olvidado${crResumen.olvidados > 1 ? "s" : ""}`);
                                if (crResumen.sin_registro > 0) resumenPartes.push(`${crResumen.sin_registro} sin registro`);
                                if (resumenPartes.length > 0) {
                                    ficha.push({ etiqueta: "Resumen", valor: resumenPartes.join(" · ") });
                                }
                            }
                        }
                    }
                }

                return {
                    id: e.id,
                    titulo: e.nombre,
                    estado: e.tono,
                    porque,
                    enlace: doc.medidores[e.id]?.enlace,
                    acciones: [],
                    ficha,
                };
            });

            return {
                clave,
                titulo: "Créditos de pago",
                resumen,
                filas,
                acciones: [],
                vacio: "Sin lecturas todavía: el servicio com.starseed.medidores lee Claude y Codex por terminal cada 10 min.",
            };
        }

        case "disco":
            return {
                clave,
                titulo: "Disco",
                resumen: d.disco ? `${d.disco.libreGb} GB libres · ${d.disco.usadoPct} % usado` : "sin dato",
                filas: [],
                acciones: [IR_A("Ver almacenamiento", "neurona")],
                vacio: "Lo primero que se puede retirar son los worktrees de tareas ya cerradas.",
            };

        case "almacenamiento": {
            const nodos = d.almacenamiento?.nodos ?? [];
            return {
                clave,
                titulo: "Almacenamiento",
                resumen: resumenDeAlmacenamiento(nodos),
                filas: filasDeAlmacenamiento(nodos),
                acciones: [IR_A("Ver mapa de medios", "mapa-medios")],
                aviso: avisoDeAlmacenamiento(nodos),
                vacio: "Ningún nodo declara disco libre: lo mide `scripts/puente/recopilar-capacidades-nodos.py`.",
            };
        }

        case "memoria":
            return {
                clave,
                titulo: "Memoria",
                resumen: d.memoria ? `${d.memoria.libreMb} MB libres · swap ${d.memoria.swapMb} MB` : "sin dato",
                filas: [],
                acciones: [IR_A("Ver la neurona", "neurona")],
                vacio: "El swap alto con el enjambre vivo es normal; con el enjambre parado, no.",
            };

        case "integradas": {
            const ig = d.integradas;
            const repo = d.repoGitHub;
            const enMain = (ruta: string, linea?: number | null) =>
                repo ? `https://github.com/${repo}/blob/main/${ruta}${linea ? `#L${linea}` : ""}` : undefined;
            const enlaceCommit = (sha: string) => (repo ? `https://github.com/${repo}/commit/${sha}` : undefined);
            const cuando = (f: string) => f.slice(0, 16).replace("T", " ");
            const filas: FilaMedidor[] = (ig?.lista ?? []).map((t) => {
                const archivos = t.commits.flatMap((c) => c.archivos);
                const unicos = new Map<string, ArchivoCambiado>();
                for (const a of archivos) {
                    const p = unicos.get(a.ruta);
                    unicos.set(a.ruta, p ? { ruta: a.ruta, mas: p.mas + a.mas, menos: p.menos + a.menos } : { ...a });
                }
                const principal = t.commits.find((c) => c.clase === "integración") ?? t.commits[0];
                const desc = d.descripciones?.[t.id];
                const ficha: DatoDeFicha[] = [];
                if (t.ola) ficha.push({ etiqueta: "Ola", valor: tituloDeOla(t.ola) });
                if (desc) ficha.push({ etiqueta: "Encargo", valor: desc });
                ficha.push({
                    etiqueta: "Verificación",
                    valor: TERMINALES.has(d.progreso[t.id]?.estado ?? "")
                        ? "pasó sus puertas y está en main"
                        : "está en main (el orquestador no dejó constancia de sus puertas)",
                });
                for (const c of t.commits) {
                    ficha.push({
                        etiqueta: c.clase === "integración" ? "Commit de integración" : "Commit del agente",
                        valor: `${c.sha.slice(0, 8)} · ${cuando(c.fecha)} · ${resumenDeCambios(c.archivos)}`,
                        enlace: enlaceCommit(c.sha),
                    });
                }
                const lista = [...unicos.values()];
                for (const a of lista.slice(0, 12)) {
                    ficha.push({ etiqueta: "Archivo", valor: `${a.ruta} · +${a.mas} −${a.menos}`, enlace: enMain(a.ruta) });
                }
                if (lista.length > 12) ficha.push({ etiqueta: "Archivo", valor: `y ${lista.length - 12} más` });
                for (const u of t.ubicaciones.slice(0, 15)) {
                    ficha.push({
                        etiqueta: "Implementa",
                        valor: u.linea
                            ? `${u.tipo} ${u.nombre} · ${u.ruta}:${u.linea}`
                            : `${u.tipo} ${u.nombre} · ya no está en ${u.ruta} (se quitó o se renombró después)`,
                        enlace: u.linea ? enMain(u.ruta, u.linea) : undefined,
                        aviso: !u.linea,
                    });
                }
                if (!t.ubicaciones.length) {
                    ficha.push({ etiqueta: "Implementa", valor: "no define funciones ni tipos nuevos: cambia lo que ya había" });
                }
                return {
                    id: t.id,
                    titulo: `${t.id} · ${t.titulo || d.titulos[t.id] || "sin título"}`,
                    estado: "integrada",
                    etapa: resumenDeCambios(archivos),
                    porque: desc || principal?.asunto || "",
                    desde: cuando(t.fecha),
                    quien: d.progreso[t.id]?.modelo,
                    enlace: principal ? enlaceCommit(principal.sha) : undefined,
                    ficha,
                    acciones: [],
                    historica: false,
                };
            });
            return {
                clave,
                titulo: "Tareas integradas",
                resumen: ig
                    ? filas.length === 0 && ig.total > 0
                        ? `${ig.total} tareas integradas en main · pulsa para ver las ${Math.min(ig.total, 30)} más recientes`
                        : `${ig.total} tareas integradas en main · aquí las ${filas.length} más recientes, con sus cambios y dónde vive hoy lo que implementaron`
                    : "no se pudo leer main",
                filas,
                acciones: [IR_A("Ver olas e informes", "olas")],
                vacio: "Ninguna tarea del enjambre integrada en main.",
            };
        }

        case "ola-activa":
        default: {
            const filas = filasDeOlasActivas(d, d.repoGitHub);
            const olas = d.olasActivas ?? [];
            const agentes = olas.reduce((n, o) => n + o.agentes, 0);
            const tareas = olas.reduce((n, o) => n + o.tareas.length, 0);
            const integradas = filas.filter((f) => !f.id.startsWith("ola:") && f.estado === "integrada").length;
            return {
                clave: "ola-activa",
                titulo: olas.length > 1 ? "Olas activas" : "Ola activa",
                resumen: olas.length
                    ? `${olas.length} ola(s) en marcha: ${olas.map((o) => o.titulo).join(" · ")} — ` +
                      `${agentes} agente(s) · ${integradas} de ${tareas} tarea(s) integradas`
                    : d.olaActiva || "ninguna ola en marcha",
                filas,
                porcentajeMedio: tareas ? Math.round((integradas / tareas) * 100) : undefined,
                acciones: [IR_A("Ver olas e informes", "olas")],
                // MED1113A: «ninguna ola» no es «nada trabaja»: los agentes de la dirección no van en una ola del enjambre.
                vacio: (() => {
                    const n = vistaDireccion(d.enMarcha?.direccion, ahora ?? Date.now()).activos.length;
                    return `Ninguna ola del enjambre en marcha: ni la Mac ni la nube tienen agentes sobre una cola.${
                        n ? ` La dirección tiene ${n} ${n === 1 ? "agente activo" : "agentes activos"} fuera de las olas (ver «Agentes»).` : ""
                    }`;
                })(),
            };
        }
    }
}

export interface ConfiguracionMedidores {
    ocultos: ClaveMedidor[];
    orden: ClaveMedidor[];
    filasMaximas: number;
}

export const ORDEN_POR_DEFECTO: ClaveMedidor[] = [
    "ola-activa",
    "en-curso",
    "agentes",
    // Justo detrás de «agentes» porque responde a la pregunta que sigue: si hay pocos
    // agentes, ¿dónde caben más? (2026-09-22)
    "contenedores",
    "credito-claude",
    "creditos",
    "antigravity", // GEM1119D: los créditos completos de Antigravity, junto a los demás créditos
    "listas",
    "bloqueadas",
    "en-cadena",
    "sin-publicar",
    "versiones",
    "pruebas", // PRB1111V
    "proveedores",
    "memoria",
    "disco",
    "almacenamiento", // MAG1120: el disco de cada nodo, justo detrás del disco de esta Mac
];

export function configuracionPorDefecto(): ConfiguracionMedidores {
    return { ocultos: [], orden: [...ORDEN_POR_DEFECTO], filasMaximas: 40 };
}

/** Recorta el detalle a lo que cabe, diciendo cuántas quedan fuera. */
export function aplicarConfiguracion(detalle: DetalleMedidor, cfg: ConfiguracionMedidores): DetalleMedidor {
    if (detalle.filas.length <= cfg.filasMaximas) return detalle;
    const sobran = detalle.filas.length - cfg.filasMaximas;
    return {
        ...detalle,
        filas: detalle.filas.slice(0, cfg.filasMaximas),
        resumen: `${detalle.resumen} · se muestran ${cfg.filasMaximas}, hay ${sobran} más`,
    };
}

/** Los medidores visibles, en el orden pedido y sin perder ninguno por el camino. */
export function medidoresVisibles(cfg: ConfiguracionMedidores): ClaveMedidor[] {
    const pedidos = cfg.orden.filter((c) => !cfg.ocultos.includes(c));
    const olvidados = ORDEN_POR_DEFECTO.filter((c) => !cfg.orden.includes(c) && !cfg.ocultos.includes(c));
    return [...pedidos, ...olvidados];
}
