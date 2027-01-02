/**
 * PSP1224A · una prueba que ejecuta OTRA neurona (`desde`), sin que los datos pasen por la Mac. Quien la pide manda la
 * orden firmada `prueba-malla`; esa neurona contesta «aceptada», la corre con su propio mundo y guarda el resultado, que
 * se lee después con `leer-prueba` (una respuesta de control solo se espera 15 s).
 *
 * Puro: ejecución, reloj, disco y órdenes van inyectados. Contrato: `architecture/automejora-pruebas-malla.md` §18.
 */

import { leerOrdenMalla, topeOrdenMs, type OrdenMalla } from "./ordenes-malla";

export type EstadoPrueba = "en-marcha" | "terminada" | "interrumpida" | "no-consta";
export interface FichaPrueba {
    id: string;
    estado: EstadoPrueba;
    ok?: boolean;
    motivo?: string;
    /** La línea final entera, la misma que va al registro. */
    linea?: string;
}
export interface FinPrueba {
    ok: boolean;
    motivo: string;
    linea?: string;
}
export const MAX_LINEA = 2_000;
const GUARDADAS = 20;

export interface DepsPruebasRemotas {
    ahora(): number;
    /** Los ids con los que se conoce a esta neurona. */
    soyYo(neurona: string): boolean;
    enLlamada(): Promise<boolean>;
    ejecutar(o: OrdenMalla): Promise<FinPrueba>;
    leerGuardadas(): unknown;
    guardar(l: FichaPrueba[]): void;
}

const codigo = (x: unknown): string => String(x ?? "").replace(/[^A-Za-z0-9:._-]+/g, "-").slice(0, 60) || "fallo";

export class PruebasRemotas {
    private viva: string | null = null;
    private fichas: FichaPrueba[];
    constructor(private readonly d: DepsPruebasRemotas) {
        const l = d.leerGuardadas();
        const f = Array.isArray(l) ? (l as FichaPrueba[]).filter((x) => x && typeof x.id === "string") : [];
        // La página se recargó con una a medias: ya no hay nadie corriéndola.
        this.fichas = f.map((x) => (x.estado === "en-marcha" ? { ...x, estado: "interrumpida" } : x));
    }

    leer(id: string): FichaPrueba {
        return this.fichas.find((f) => f.id === id) ?? { id, estado: "no-consta" };
    }

    /** Lanza con el motivo si no la acepta. Pedirla dos veces no la corre dos veces. */
    async aceptar(x: unknown): Promise<FichaPrueba> {
        const o = leerOrdenMalla(x);
        if (!o || !o.desde) throw new Error("orden-no-valida");
        if (!this.d.soyYo(o.desde)) throw new Error("destino-distinto");
        const previa = this.leer(o.id);
        if (previa.estado !== "no-consta") return previa;
        if (o.caduca_ms <= this.d.ahora()) throw new Error("orden-caducada");
        if (this.viva) throw new Error("ocupada");
        this.viva = o.id; // antes de esperar nada: dos órdenes a la vez no entran las dos
        try {
            if (await this.d.enLlamada()) throw new Error("en-llamada");
        } catch (e) {
            this.viva = null;
            throw e;
        }
        const ficha: FichaPrueba = { id: o.id, estado: "en-marcha" };
        this.poner(ficha);
        void this.d
            .ejecutar(o)
            .catch((e: unknown): FinPrueba => ({ ok: false, motivo: `error-${codigo((e as { name?: unknown })?.name)}` }))
            .then((r) => {
                this.viva = null;
                this.poner({ id: o.id, estado: "terminada", ok: r.ok, motivo: r.motivo, ...(r.linea ? { linea: r.linea.slice(0, MAX_LINEA) } : {}) });
            });
        return ficha;
    }

    private poner(f: FichaPrueba): void {
        this.fichas = [...this.fichas.filter((x) => x.id !== f.id), f].slice(-GUARDADAS);
        this.d.guardar(this.fichas);
    }
}

export interface RespuestaCorta {
    ok: boolean;
    motivo?: string;
    resultado?: unknown;
}
/** Motivos que se pasan solos: el enlace se recupera (y con él la clave que trae su saludo) o la persona deja de tocar el aparato. */
const PASAJEROS = new Set(["sin-enlace", "sin-clave-cifrado", "sin-respuesta", "pausa-local", "medio-no-disponible", "fallo"]);
export const CADA_LECTURA_MS = 5_000;
const INSISTIR_MS = 60_000;
const MARGEN_MS = 30_000;

/** Pide la prueba a `o.desde` y espera su resultado. Aguanta cortes: la prueba sigue allí aunque aquí no se vea. */
export async function delegarPrueba(o: OrdenMalla, io: { orden(nombre: string, args: Record<string, unknown>): Promise<RespuestaCorta>; ahora(): number; dormir(ms: number): Promise<void> }): Promise<FinPrueba> {
    const t0 = io.ahora();
    for (;;) {
        const r = await io.orden("prueba-malla", { orden: o });
        if (r.ok) break;
        const motivo = codigo(r.motivo);
        if (!PASAJEROS.has(motivo) || io.ahora() - t0 >= INSISTIR_MS) return { ok: false, motivo: `desde-${motivo}` };
        await io.dormir(CADA_LECTURA_MS);
    }
    const hasta = io.ahora() + topeOrdenMs(o) + MARGEN_MS;
    let ultimo = "";
    while (io.ahora() < hasta) {
        await io.dormir(CADA_LECTURA_MS);
        const r = await io.orden("leer-prueba", { id: o.id });
        if (!r.ok) {
            ultimo = codigo(r.motivo);
            if (PASAJEROS.has(ultimo)) continue;
            return { ok: false, motivo: `desde-${ultimo}` };
        }
        const f = r.resultado as FichaPrueba | undefined;
        if (f?.estado === "terminada") return { ok: f.ok === true, motivo: codigo(f.motivo), ...(typeof f.linea === "string" ? { linea: f.linea.slice(0, MAX_LINEA) } : {}) };
        if (f?.estado === "interrumpida" || f?.estado === "no-consta") return { ok: false, motivo: `desde-${f.estado}` };
        ultimo = "";
    }
    return { ok: false, motivo: ultimo ? `desde-${ultimo}` : "tiempo-agotado" };
}
