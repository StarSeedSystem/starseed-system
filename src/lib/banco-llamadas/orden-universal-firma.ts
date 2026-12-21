/**
 * LAB1220F · la orden universal firmada por la cuenta.
 *
 * No inventa criptografía nueva: reutiliza la del «Control entre mis neuronas» (ORD1114P). La orden viaja como un
 * sobre de control `{ v, carga, firma }` con `aud = starseed.control-neuronas.v1`, firmado con la clave ECDSA P-256 de
 * ESTE aparato (`firmarOrdenControl` de `chats-genesis/firma-aparato.ts`: privada no exportable, `seq` monótono) y
 * con la acción reservada `orden-universal` (o `orden-universal.resultado` para la vuelta). Se verifica con
 * `leerOrden` + `verificarFirma` contra las claves que el DUEÑO del aparato aceptó (los controladores de
 * `control-remoto/sesion.ts`). Una orden de control de otro tipo nunca vale como orden universal, ni al revés: el
 * canal de malla es otro y la puerta de control no conoce esta acción.
 *
 * Al recibir se comprueba, en este orden: forma, acción, misma cuenta, para esta neurona, clave con permiso, firma,
 * la orden en sí (forma estricta y caducidad ≤ 2 h), no repetida (anti-repetición por id con memoria ACOTADA que,
 * llena, rechaza en vez de olvidar) y tope de frecuencia por clave de origen. Puro: sin `node:*`; WebCrypto inyectado.
 */

import { AUD_CONTROL, DESFASE_MAX_MS, leerOrden, verificarFirma } from "@/lib/control-remoto/orden";
import { leerOrdenUniversal, type OrdenUniversal, type ResultadoUniversal, type Veredicto } from "./orden-universal";

export const ACCION_ORDEN_UNIVERSAL = "orden-universal";
export const ACCION_RESULTADO_UNIVERSAL = "orden-universal.resultado";
/** El resultado firmado vale 10 min: basta para volver por la malla. */
export const VIDA_RESULTADO_MS = 10 * 60_000;

export interface SobreFirmado {
    v: 1;
    carga: string;
    firma: string;
}

/** La misma forma que `firmarOrdenControl`: en los aparatos se pasa esa función tal cual. */
export type Firmante = (
    construir: (base: { cuenta: string; de: string; seq: number }) => Record<string, unknown>,
    ctx: { cuenta: string },
) => Promise<SobreFirmado & Record<string, unknown>>;

/** Una clave que el dueño de ESTE aparato aceptó (`Controlador` de la puerta de control). */
export interface ClaveConocida {
    huella: string;
    spki: string;
    cuenta: string;
    /** Neurona a la que pertenece la clave: a ella (y no a quien diga el sobre) se devuelve el resultado. */
    neurona: string;
}

export interface DepsVerificar {
    subtle: SubtleCrypto;
    ahora: () => number;
    /** Id de la neurona de este aparato. */
    yo: () => string;
    cuentaPropia: () => string | null;
    /** Las claves de la cuenta a las que el dueño dio permiso aquí. */
    claves: () => readonly ClaveConocida[];
}

export interface TopesOrdenes {
    porMinuto: number;
    porHora: number;
    /** Cuántos ids de órdenes vivas se recuerdan como mucho. */
    memoria: number;
}
export const TOPES_POR_DEFECTO: TopesOrdenes = { porMinuto: 6, porHora: 60, memoria: 1024 };

export type Verificacion =
    | { ok: true; orden: OrdenUniversal; de: ClaveConocida; nonce: string }
    | { ok: false; motivo: string; de?: ClaveConocida; nonce?: string; id?: string };

const misma = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

function cargaDeControl(base: { cuenta: string; de: string; seq: number }, para: string, nonce: string, t: number, caduca: string, nombre: string, args: Record<string, unknown>) {
    return { aud: AUD_CONTROL, v: 1, de: base.de, cuenta: base.cuenta, para, nivel: "ver", sesion: null, seq: base.seq, nonce, t: new Date(t).toISOString(), caduca, accion: { nombre, args } };
}

/** Firma la orden con la clave de este aparato. El sobre va dirigido a la neurona que la ejecuta (`origen`). */
export async function firmarOrdenUniversal(firmar: Firmante, cuenta: string, u: OrdenUniversal, ahora: number, nonce: string): Promise<SobreFirmado> {
    const f = await firmar((b) => cargaDeControl(b, u.origen, nonce, ahora, u.caduca, ACCION_ORDEN_UNIVERSAL, u as unknown as Record<string, unknown>), { cuenta });
    return { v: 1, carga: f.carga, firma: f.firma };
}

/** Lee el sobre, comprueba la cuenta, la clave y la firma. Común a la orden y al resultado. */
async function abrirSobre(
    x: unknown,
    accion: string,
    d: DepsVerificar,
): Promise<{ ok: true; args: Record<string, unknown>; de: ClaveConocida; nonce: string; caduca: string; t: string } | { ok: false; motivo: string; de?: ClaveConocida; nonce?: string }> {
    const o = leerOrden(x);
    if (!o) return { ok: false, motivo: "forma" };
    const c = o.carga;
    if (c.accion.nombre !== accion) return { ok: false, motivo: accion === ACCION_ORDEN_UNIVERSAL ? "no-es-orden-universal" : "no-es-resultado" };
    const cuenta = d.cuentaPropia();
    if (!cuenta || !misma(c.cuenta, cuenta)) return { ok: false, motivo: "otra-cuenta" };
    if (c.para !== d.yo()) return { ok: false, motivo: "no-es-para-mi" };
    const de = d.claves().find((k) => k.huella === c.de);
    if (!de) return { ok: false, motivo: "clave-desconocida" };
    if (!misma(de.cuenta, cuenta)) return { ok: false, motivo: "otra-cuenta" };
    if (!(await verificarFirma(d.subtle, de.spki, o.bytes, o.firma))) return { ok: false, motivo: "firma" };
    // Desde aquí la carga es auténtica: ya se puede contestar a esa neurona con el motivo.
    const t = Date.parse(c.t);
    if (t - d.ahora() > DESFASE_MAX_MS) return { ok: false, motivo: "reloj", de, nonce: c.nonce };
    if (Date.parse(c.caduca) <= d.ahora()) return { ok: false, motivo: "caducada", de, nonce: c.nonce };
    return { ok: true, args: c.accion.args, de, nonce: c.nonce, caduca: c.caduca, t: c.t };
}

/** La puerta de entrada de las órdenes universales en un aparato. Una por aparato (guarda memoria y frecuencia). */
export class VerificadorOrdenUniversal {
    /** id → hasta cuándo vive (ms). */
    private vistas = new Map<string, number>();
    /** huella → marcas de las órdenes aceptadas en la última hora. */
    private marcas = new Map<string, number[]>();

    constructor(
        private d: DepsVerificar,
        private topes: TopesOrdenes = TOPES_POR_DEFECTO,
    ) {}

    async verificar(sobre: unknown): Promise<Verificacion> {
        const a = await abrirSobre(sobre, ACCION_ORDEN_UNIVERSAL, this.d);
        if (!a.ok) return a;
        const ahora = this.d.ahora();
        const l = leerOrdenUniversal(a.args, { ahora });
        if (!l.ok) return { ok: false, motivo: l.motivo, de: a.de, nonce: a.nonce, id: typeof a.args.id === "string" ? a.args.id : undefined };
        const u = l.orden;
        const con = { de: a.de, nonce: a.nonce, id: u.id };
        if (Date.parse(a.caduca) !== Date.parse(u.caduca)) return { ok: false, motivo: "forma:caduca", ...con };
        if (u.origen !== this.d.yo()) return { ok: false, motivo: "no-es-para-mi", ...con };

        // Anti-repetición por id, con memoria acotada. Lo caducado se olvida (ya no podría ejecutarse).
        for (const [id, hasta] of this.vistas) if (hasta <= ahora) this.vistas.delete(id);
        if (this.vistas.has(u.id)) return { ok: false, motivo: "repetida", ...con };
        if (this.vistas.size >= this.topes.memoria) return { ok: false, motivo: "memoria-llena", ...con };

        // Frecuencia por clave de origen (solo cuentan las firmas válidas: nadie gasta el cupo de otro).
        const marcas = (this.marcas.get(a.de.huella) ?? []).filter((m) => ahora - m < 60 * 60_000);
        const ultimoMinuto = marcas.filter((m) => ahora - m < 60_000).length;
        if (ultimoMinuto >= this.topes.porMinuto || marcas.length >= this.topes.porHora) {
            this.marcas.set(a.de.huella, marcas);
            return { ok: false, motivo: "frecuencia", ...con };
        }
        marcas.push(ahora);
        this.marcas.set(a.de.huella, marcas);
        if (this.marcas.size > this.topes.memoria) this.marcas.delete(this.marcas.keys().next().value as string);
        this.vistas.set(u.id, Date.parse(u.caduca));
        return { ok: true, orden: u, de: a.de, nonce: a.nonce };
    }
}

export interface DatosResultado {
    /** Neurona que lanzó la orden (dueña de la clave que la firmó). */
    para: string;
    ordenId: string;
    nonceOrden: string;
    veredicto: Veredicto;
    resultado?: ResultadoUniversal;
}

/** El ejecutor firma lo que midió y su veredicto, atado al id y al nonce de la orden. */
export async function firmarResultadoUniversal(firmar: Firmante, cuenta: string, r: DatosResultado, ahora: number, nonce: string): Promise<SobreFirmado> {
    const args: Record<string, unknown> = { ordenId: r.ordenId, nonceOrden: r.nonceOrden, veredicto: r.veredicto, ...(r.resultado ? { resultado: r.resultado } : {}) };
    const f = await firmar((b) => cargaDeControl(b, r.para, nonce, ahora, new Date(ahora + VIDA_RESULTADO_MS).toISOString(), ACCION_RESULTADO_UNIVERSAL, args), { cuenta });
    return { v: 1, carga: f.carga, firma: f.firma };
}

export type ResultadoVerificado = { ok: true; veredicto: Veredicto; resultado?: ResultadoUniversal } | { ok: false; motivo: string };

function esVeredicto(x: unknown): x is Veredicto {
    if (!x || typeof x !== "object") return false;
    const v = x as Record<string, unknown>;
    return typeof v.id === "string" && typeof v.estado === "string" && typeof v.verde === "boolean" && typeof v.motivo === "string" && Array.isArray(v.criterios);
}

/** Lo que espera quien lanzó: que lo firme la neurona que debía ejecutarla y que sea la respuesta a ESA orden. */
export async function verificarResultadoUniversal(sobre: unknown, d: DepsVerificar, esperado: { ordenId: string; nonceOrden: string; ejecutor: string }): Promise<ResultadoVerificado> {
    const a = await abrirSobre(sobre, ACCION_RESULTADO_UNIVERSAL, d);
    if (!a.ok) return { ok: false, motivo: a.motivo };
    if (a.de.neurona !== esperado.ejecutor) return { ok: false, motivo: "no-es-el-ejecutor" };
    if (a.args.ordenId !== esperado.ordenId || a.args.nonceOrden !== esperado.nonceOrden) return { ok: false, motivo: "no-es-la-orden" };
    if (!esVeredicto(a.args.veredicto) || a.args.veredicto.id !== esperado.ordenId) return { ok: false, motivo: "forma" };
    const resultado = a.args.resultado;
    if (resultado !== undefined && (!resultado || typeof resultado !== "object" || typeof (resultado as { ok?: unknown }).ok !== "boolean")) return { ok: false, motivo: "forma" };
    return { ok: true, veredicto: a.args.veredicto, ...(resultado ? { resultado: resultado as ResultadoUniversal } : {}) };
}
