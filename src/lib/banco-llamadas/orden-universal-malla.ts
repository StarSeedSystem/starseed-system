/**
 * LAB1220F · la orden universal viaja por la malla (laboratorio-pruebas-malla-1220.md §3.8).
 *
 * Un mensaje de control nuevo, en su propio canal de aplicación (`orden-universal`), que cualquier neurona de la
 * cuenta con permiso puede lanzar y recibir: así cualquier aparato dirige una prueba de cualquier otro hacia un
 * tercero. Dos tramas:
 *   · `{ t: "ou.orden", sobre }`     — la orden firmada, para la neurona que la ejecuta (`origen` de la orden);
 *   · `{ t: "ou.resultado", sobre }` — lo medido y el veredicto, firmados por el ejecutor, para quien la lanzó.
 *
 * Todo entra inyectado (enviar por la malla, verificar con WebCrypto, firmar, el mundo donde se ejecuta): el MISMO
 * código corre en los aparatos (con el mundo real del banco) y en el simulador (con el arnés SIM1220). Nunca lanza.
 *
 * Seguridad: un sobre que no se puede verificar (otra cuenta, clave sin permiso, firma rota) no se ejecuta ni se
 * contesta, solo se anota. Uno auténtico pero no ejecutable (caducado, repetido, por encima del tope) se contesta
 * «rechazada» con su motivo, a la neurona dueña de la clave y nunca a quien diga el sobre. Una orden a la vez.
 * El sobre va firmado, no cifrado: lleva una prueba y sus métricas, nunca contenido ni claves.
 */

import type { MundoMalla } from "./ordenes-malla";
import { ejecutarOrdenUniversal, evaluarCriterios, leerOrdenUniversal, type OrdenUniversal, type ResultadoUniversal, type Veredicto } from "./orden-universal";
import {
    firmarOrdenUniversal,
    firmarResultadoUniversal,
    verificarResultadoUniversal,
    VerificadorOrdenUniversal,
    type AlmacenAntiRepeticion,
    type DepsVerificar,
    type Firmante,
    type SobreFirmado,
    type TopesOrdenes,
} from "./orden-universal-firma";

export const CANAL_ORDEN_UNIVERSAL = "orden-universal";
export const ESPERA_RESULTADO_MS = 5 * 60_000;

export type MensajeOrdenUniversal = { t: "ou.orden"; sobre: SobreFirmado } | { t: "ou.resultado"; sobre: SobreFirmado };

export interface DepsNodoOrdenes extends DepsVerificar {
    /** La firma de este aparato (en los aparatos, `firmarOrdenControl`). */
    firmar: Firmante;
    /** Manda una trama a una neurona de la cuenta por la malla (el mejor enlace vivo). true si salió. */
    enviar: (neurona: string, cuerpo: MensajeOrdenUniversal) => Promise<boolean>;
    /** Dónde se ejecuta: el mundo real del banco en un aparato, el arnés en el simulador. */
    mundo: () => MundoMalla;
    nonce: () => string;
    /** ¿La persona de ESTE aparato dice que ya cumplió los pasos a mano? Sin esto, nunca. */
    pasosAManoHechos?: (pasos: string[]) => boolean | Promise<boolean>;
    anotar?: (linea: string) => void;
    topes?: TopesOrdenes;
    /** LAB1221: dónde guarda la anti-repetición lo visto, para que valga tras reiniciar (en los aparatos, el almacenamiento local). */
    almacen?: AlmacenAntiRepeticion;
    topeLlamadaExtraMs?: number;
}

export interface Lanzamiento {
    /** El veredicto que vale: lo evalúa quien lanzó con lo medido (no se fía solo del otro). */
    veredicto: Veredicto;
    resultado?: ResultadoUniversal;
    /** Lo que dijo el ejecutor, para comparar. */
    veredictoEjecutor?: Veredicto;
}

export interface NodoOrdenes {
    recibir(cuerpo: unknown): Promise<void>;
    lanzar(u: OrdenUniversal, opc?: { esperaMs?: number }): Promise<Lanzamiento>;
}

function esSobre(x: unknown): x is SobreFirmado {
    return !!x && typeof x === "object" && (x as SobreFirmado).v === 1 && typeof (x as SobreFirmado).carga === "string" && typeof (x as SobreFirmado).firma === "string";
}

export function esMensajeOrdenUniversal(x: unknown): x is MensajeOrdenUniversal {
    if (!x || typeof x !== "object") return false;
    const m = x as { t?: unknown; sobre?: unknown };
    return (m.t === "ou.orden" || m.t === "ou.resultado") && esSobre(m.sobre);
}

const veredictoDe = (id: string, estado: Veredicto["estado"], motivo: string): Veredicto => ({ id, estado, verde: false, motivo, criterios: [] });

export function crearNodoOrdenes(d: DepsNodoOrdenes): NodoOrdenes {
    const verificador = new VerificadorOrdenUniversal(d, d.topes, d.almacen);
    const esperando = new Map<string, { u: OrdenUniversal; resolver: (l: Lanzamiento) => void; reloj?: ReturnType<typeof setTimeout> }>();
    let ocupado = false;
    /** LAB1221 · huella → marcas de las respuestas «rechazada» del último minuto: con tope, para no hacer de altavoz. */
    const rechazosContestados = new Map<string, number[]>();
    const topeRechazos = d.topes?.porMinuto ?? 6;
    function puedoContestarRechazo(huella: string): boolean {
        const ahora = d.ahora();
        const marcas = (rechazosContestados.get(huella) ?? []).filter((m) => ahora - m < 60_000);
        if (marcas.length >= topeRechazos) {
            rechazosContestados.set(huella, marcas);
            return false;
        }
        marcas.push(ahora);
        rechazosContestados.set(huella, marcas);
        if (rechazosContestados.size > 64) rechazosContestados.delete(rechazosContestados.keys().next().value as string);
        return true;
    }
    const anotar = (l: string) => {
        try {
            d.anotar?.(l);
        } catch {
            /* el registro nunca tumba la malla */
        }
    };

    async function contestar(para: string, ordenId: string, nonceOrden: string, veredicto: Veredicto, resultado?: ResultadoUniversal): Promise<void> {
        try {
            const cuenta = d.cuentaPropia();
            if (!cuenta) return;
            const sobre = await firmarResultadoUniversal(d.firmar, cuenta, { para, ordenId, nonceOrden, veredicto, resultado }, d.ahora(), d.nonce());
            await d.enviar(para, { t: "ou.resultado", sobre });
        } catch {
            anotar(`orden-universal id=${ordenId} sin-contestar motivo=sin-firma`);
        }
    }

    async function recibirOrden(sobre: SobreFirmado): Promise<void> {
        const v = await verificador.verificar(sobre);
        if (!v.ok) {
            anotar(`orden-universal id=${v.id ?? "?"} estado=rechazada motivo=${v.motivo}`);
            // Solo se contesta a una neurona cuya clave firmó de verdad (v.de existe solo tras la firma válida).
            // LAB1221: con tope por clave; pasado el tope solo se anota.
            if (v.de && v.nonce && v.id && puedoContestarRechazo(v.de.huella)) await contestar(v.de.neurona, v.id, v.nonce, veredictoDe(v.id, "rechazada", v.motivo));
            return;
        }
        const u = v.orden;
        if (ocupado) {
            anotar(`orden-universal id=${u.id} estado=rechazada motivo=ocupado`);
            if (puedoContestarRechazo(v.de.huella)) await contestar(v.de.neurona, u.id, v.nonce, veredictoDe(u.id, "rechazada", "ocupado"));
            return;
        }
        ocupado = true;
        let ej: { veredicto: Veredicto; resultado?: ResultadoUniversal };
        try {
            ej = await ejecutarOrdenUniversal(u, d.mundo(), {
                ...(d.pasosAManoHechos ? { pasosAManoHechos: d.pasosAManoHechos } : {}),
                ...(d.topeLlamadaExtraMs !== undefined ? { topeLlamadaExtraMs: d.topeLlamadaExtraMs } : {}),
            });
        } catch {
            ej = { veredicto: veredictoDe(u.id, "fallo", "error-al-ejecutar") };
        } finally {
            ocupado = false;
        }
        anotar(`orden-universal id=${u.id} estado=${ej.veredicto.estado} motivo=${ej.veredicto.motivo} de=${v.de.neurona.slice(0, 8)}`);
        await contestar(v.de.neurona, u.id, v.nonce, ej.veredicto, ej.resultado);
    }

    async function recibirResultado(sobre: SobreFirmado): Promise<void> {
        // No se sabe de qué orden es hasta abrirlo: se prueba con cada espera (pocas a la vez).
        for (const [nonce, e] of esperando) {
            const r = await verificarResultadoUniversal(sobre, d, { ordenId: e.u.id, nonceOrden: nonce, ejecutor: e.u.origen });
            if (!r.ok) continue;
            esperando.delete(nonce);
            if (e.reloj !== undefined) clearTimeout(e.reloj); // LAB1221: la espera termina aquí
            if (r.resultado) e.resolver({ veredicto: evaluarCriterios(e.u, r.resultado), resultado: r.resultado, veredictoEjecutor: r.veredicto });
            else e.resolver({ veredicto: { ...r.veredicto, verde: false }, veredictoEjecutor: r.veredicto });
            return;
        }
        anotar("orden-universal resultado-ignorado motivo=sin-orden-o-firma");
    }

    return {
        async recibir(cuerpo) {
            try {
                if (!esMensajeOrdenUniversal(cuerpo)) return;
                if (cuerpo.t === "ou.orden") await recibirOrden(cuerpo.sobre);
                else await recibirResultado(cuerpo.sobre);
            } catch {
                /* una trama rota nunca tumba la recepción */
            }
        },

        async lanzar(u, opc = {}) {
            const l = leerOrdenUniversal(u, { ahora: d.ahora() });
            if (!l.ok) return { veredicto: veredictoDe(typeof u?.id === "string" ? u.id : "?", "rechazada", l.motivo) };
            const orden = l.orden;
            const cuenta = d.cuentaPropia();
            if (!cuenta) return { veredicto: veredictoDe(orden.id, "rechazada", "sin-cuenta") };
            const nonce = d.nonce();
            let sobre: SobreFirmado;
            try {
                sobre = await firmarOrdenUniversal(d.firmar, cuenta, orden, d.ahora(), nonce);
            } catch (e) {
                const codigo = (e as { codigo?: unknown })?.codigo;
                return { veredicto: veredictoDe(orden.id, "rechazada", typeof codigo === "string" ? codigo : "sin-firma") };
            }
            const vuelta = new Promise<Lanzamiento>((resolver) => {
                const e: { u: OrdenUniversal; resolver: (l: Lanzamiento) => void; reloj?: ReturnType<typeof setTimeout> } = { u: orden, resolver };
                esperando.set(nonce, e);
                e.reloj = setTimeout(() => {
                    if (esperando.delete(nonce)) resolver({ veredicto: veredictoDe(orden.id, "sin-respuesta", "sin-respuesta") });
                }, opc.esperaMs ?? ESPERA_RESULTADO_MS);
            });
            let salio = false;
            try {
                salio = (await d.enviar(orden.origen, { t: "ou.orden", sobre })) === true; // LAB1221: también si lanza en síncrono
            } catch {
                salio = false;
            }
            if (!salio) {
                const e = esperando.get(nonce);
                esperando.delete(nonce);
                if (e?.reloj !== undefined) clearTimeout(e.reloj);
                return { veredicto: veredictoDe(orden.id, "sin-respuesta", "sin-enlace") };
            }
            return vuelta;
        },
    };
}
