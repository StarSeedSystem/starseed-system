/**
 * Utilidades puras para Higgsfield (HGF1129J)
 * Funciones sin E/S, solo entrada → salida.
 */

import { createHash } from "node:crypto";
import { shlexSplit } from "@/lib/mando/shlex";

export function hash_comando(comando: string | string[]): string {
    // sha256 del argv normalizado: cambiar un argumento cambia el hash
    const argv = typeof comando === "string" ? shlexSplit(comando) : comando;
    const crudo = JSON.stringify(argv, null, 0);
    return createHash("sha256").update(crudo).digest("hex");
}

export function calcularPorcentaje(usado: number, limite: number): number {
    if (limite <= 0) return 0;
    return Math.round((usado / limite) * 1000) / 10;
}

export function estadoPresupuesto(usado: number, limite: number): "ok" | "aviso" | "agotado" {
    if (limite <= 0) return "ok";
    const pct = (usado / limite) * 100;
    if (pct >= 100) return "agotado";
    if (pct >= 80) return "aviso";
    return "ok";
}

export function formatearCreditos(n: number): string {
    return n % 1 === 0 ? String(n) : n.toFixed(1);
}

export function obtenerColorProyecto(color: string): string {
    const colores: Record<string, string> = {
        cyan: "text-cyan-300 border-cyan-400/30",
        slate: "text-slate-300 border-slate-400/30",
        lime: "text-lime-300 border-lime-400/30",
        violet: "text-violet-300 border-violet-400/30",
        purple: "text-purple-300 border-purple-400/30",
        pink: "text-pink-300 border-pink-400/30",
        yellow: "text-yellow-300 border-yellow-400/30",
    };
    return colores[color] || colores.slate;
}