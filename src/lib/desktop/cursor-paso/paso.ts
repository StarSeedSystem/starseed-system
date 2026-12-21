// ════════════════════════════════════════════════════════════════
// StarSeed OS — El paso del cursor entre neuronas: geometría y envío (CUR1221E)
// ----------------------------------------------------------------
// Puro y sin DOM: qué orilla se está tocando, dónde aparece el cursor en
// la otra neurona, cómo avanza con el ratón bloqueado (Pointer Lock) y
// cuándo vuelve, y una cola que manda las órdenes «puntero» en orden,
// juntando los movimientos para no saturar la malla.
// ════════════════════════════════════════════════════════════════

import type { Orilla } from "./orillas";

/** Lo que viaja en la orden «puntero» (validado otra vez en `niveles.ts`). */
export type GolpePuntero = "abajo" | "arriba" | "clic" | "doble" | "derecho" | "medio";
export interface ArgsPuntero {
    fase: "entra" | "mueve" | "sale";
    x: number;
    y: number;
    golpe?: GolpePuntero;
    rueda?: [number, number];
    color?: string;
    nombre?: string;
    orilla?: Orilla;
}

/** ¿El puntero toca una orilla (a `margen` px o menos)? La primera que toque, en orden fijo. */
export function orillaTocada(x: number, y: number, ancho: number, alto: number, margen = 2): Orilla | null {
    if (x <= margen) return "izquierda";
    if (x >= ancho - 1 - margen) return "derecha";
    if (y <= margen) return "arriba";
    if (y >= alto - 1 - margen) return "abajo";
    return null;
}

/** Por dónde entra en la otra neurona: por la orilla opuesta, a la misma altura (o anchura). */
export function puntoDeEntrada(orilla: Orilla, x: number, y: number): { x: number; y: number } {
    const borde = 0.004;
    const c = (v: number) => Math.min(1, Math.max(0, v));
    switch (orilla) {
        case "izquierda": return { x: 1 - borde, y: c(y) };
        case "derecha": return { x: borde, y: c(y) };
        case "arriba": return { x: c(x), y: 1 - borde };
        case "abajo": return { x: c(x), y: borde };
    }
}

/**
 * Avanza con el movimiento del ratón bloqueado. Devuelve la nueva posición, o
 * «vuelve» si el cursor cruza de regreso la orilla por la que entró.
 */
export function avanzar(
    orilla: Orilla, pos: { x: number; y: number }, dx: number, dy: number, ancho: number, alto: number,
): { x: number; y: number } | "vuelve" {
    const x = pos.x + dx / Math.max(1, ancho);
    const y = pos.y + dy / Math.max(1, alto);
    if (orilla === "izquierda" && x > 1) return "vuelve";
    if (orilla === "derecha" && x < 0) return "vuelve";
    if (orilla === "arriba" && y > 1) return "vuelve";
    if (orilla === "abajo" && y < 0) return "vuelve";
    const c = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 10_000) / 10_000;
    return { x: c(x), y: c(y) };
}

export function golpeDeBoton(tipo: "mousedown" | "mouseup" | "click" | "dblclick" | "contextmenu" | "auxclick", boton: number): GolpePuntero | null {
    switch (tipo) {
        case "mousedown": return boton === 0 ? "abajo" : null;
        case "mouseup": return boton === 0 ? "arriba" : null;
        case "click": return boton === 0 ? "clic" : null;
        case "dblclick": return "doble";
        case "contextmenu": return "derecho";
        case "auxclick": return boton === 1 ? "medio" : null;
    }
}

export type Mandar = (args: ArgsPuntero) => Promise<{ ok: boolean; motivo?: string }>;

/**
 * Cola de órdenes «puntero»: una en vuelo a la vez (así llegan en orden y con
 * su número de serie), los movimientos seguidos se funden en el último y los
 * golpes, la rueda y la salida nunca se pierden.
 */
export class ColaPuntero {
    private pendientes: ArgsPuntero[] = [];
    private enVuelo = false;
    private parada = false;

    constructor(private readonly mandar: Mandar, private readonly alFallar: (motivo: string) => void = () => { }) { }

    poner(a: ArgsPuntero): void {
        if (this.parada) return;
        const ult = this.pendientes[this.pendientes.length - 1];
        if (a.fase === "mueve" && !a.golpe && !a.rueda && ult && ult.fase === "mueve" && !ult.golpe && !ult.rueda) {
            this.pendientes[this.pendientes.length - 1] = a;
        } else if (a.rueda && ult?.rueda && !ult.golpe && ult.fase === "mueve") {
            ult.rueda = [ult.rueda[0] + a.rueda[0], ult.rueda[1] + a.rueda[1]];
            ult.x = a.x; ult.y = a.y;
        } else {
            this.pendientes.push(a);
        }
        void this.vaciar();
    }

    /** Cuántas esperan (para pruebas y para el indicador). */
    get enEspera(): number {
        return this.pendientes.length;
    }

    parar(): void {
        this.parada = true;
        this.pendientes = [];
    }

    private async vaciar(): Promise<void> {
        if (this.enVuelo) return;
        this.enVuelo = true;
        try {
            while (this.pendientes.length && !this.parada) {
                const a = this.pendientes.shift()!;
                let r: { ok: boolean; motivo?: string };
                try { r = await this.mandar(a); } catch { r = { ok: false, motivo: "sin-respuesta" }; }
                if (!r.ok && r.motivo !== "limite") {
                    this.alFallar(r.motivo ?? "fallo");
                    if (a.fase === "entra") { this.parar(); break; }
                }
            }
        } finally {
            this.enVuelo = false;
        }
    }
}
