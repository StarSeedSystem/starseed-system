/**
 * degradado-fondo — vista previa ESTÁTICA y fiel de un fondo, hecha solo con CSS (FON1129).
 *
 * POR QUÉ: las miniaturas de «Elige tu fondo» dependían de un lienzo WebGPU por tarjeta y de un PNG
 * (`SetFondo.vistaPrevia`) que ningún set trae; sin WebGPU (o antes de que cargara el motor) no había
 * nada que pintar y se veía un recuadro negro. Esto devuelve, de forma SÍNCRONA y pura, un degradado
 * con los colores reales del set/efecto, así que cada opción se ve distinta al instante, en cualquier
 * aparato y sin gastar GPU. El motor shader solo se monta encima al pasar el cursor, enfocar o elegir.
 */
import type { SetFondo } from "@/lib/appearance/sets-fondo";
import { EFECTOS_FONDO, type EfectoFondoId } from "@/lib/protomolecula/atomos/fondo-shader";

type Props = Record<string, unknown>;
const HEX = /^#[0-9a-f]{3,8}$/i;
const NOCHE = "#070816";

/** Un color del catálogo (solo hex válido); si no, el de reserva. Nunca deja pasar texto libre al CSS. */
function color(props: Props, clave: string, reserva: string): string {
  const v = props[clave];
  return typeof v === "string" && HEX.test(v) ? v : reserva;
}
function numero(props: Props, clave: string, reserva: number): number {
  const v = props[clave];
  return typeof v === "number" && Number.isFinite(v) ? v : reserva;
}

/** «#rrggbb» + alfa 0..1 → «rgba()» (para mezclar sin depender de `color-mix`). */
export function conAlfa(hex: string, alfa: number): string {
  const h = hex.replace("#", "");
  const c = h.length === 3 ? h.split("").map((x) => x + x).join("") : h.slice(0, 6);
  const n = Number.parseInt(c, 16);
  if (!Number.isFinite(n) || c.length !== 6) return `rgba(255,255,255,${alfa})`;
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.min(1, Math.max(0, alfa))})`;
}

/** El degradado de UN efecto del catálogo `shaders` con sus props reales. */
export function degradadoDeEfecto(tipo: string, props: Props = {}): string {
  switch (tipo) {
    case "Aurora": {
      const a = color(props, "colorA", "#a533f8"), b = color(props, "colorB", "#22ee88"), c = color(props, "colorC", "#1694e8");
      return [
        `radial-gradient(70% 90% at 18% 8%, ${conAlfa(a, 0.9)} 0%, transparent 62%)`,
        `radial-gradient(60% 80% at 52% 0%, ${conAlfa(b, 0.75)} 0%, transparent 60%)`,
        `radial-gradient(70% 90% at 88% 12%, ${conAlfa(c, 0.85)} 0%, transparent 64%)`,
        `linear-gradient(180deg, ${conAlfa(a, 0.18)} 0%, ${NOCHE} 78%)`,
      ].join(", ");
    }
    case "Crystal": {
      const t = color(props, "tintColor", "#e8e0ff");
      return [
        `conic-gradient(from 210deg at 42% 58%, ${conAlfa(t, 0.95)} 0deg, #5b4bd6 70deg, ${conAlfa(t, 0.35)} 130deg, #0e1230 200deg, ${conAlfa(t, 0.8)} 260deg, #3b82f6 310deg, ${conAlfa(t, 0.95)} 360deg)`,
        `linear-gradient(160deg, #1b1f4a, ${NOCHE})`,
      ].join(", ");
    }
    case "Chrome": {
      const t = color(props, "tint", "#ffffff");
      return `linear-gradient(125deg, ${t} 0%, #9aa7bd 18%, #1c2333 38%, #e2e8f0 52%, #5a6477 70%, #0f1522 86%, #cbd5e1 100%)`;
    }
    case "BrushedMetal": {
      const l = color(props, "lightColor", "#e9ebef"), d = color(props, "darkColor", "#26282d");
      return [
        `repeating-linear-gradient(90deg, ${conAlfa("#ffffff", 0.07)} 0 1px, transparent 1px 3px)`,
        `linear-gradient(100deg, ${d} 0%, ${l} 30%, ${d} 52%, ${l} 78%, ${d} 100%)`,
      ].join(", ");
    }
    case "Beam": {
      const i = color(props, "insideColor", "#ff0000"), o = color(props, "outsideColor", "#0000ff");
      return `linear-gradient(105deg, ${NOCHE} 12%, ${conAlfa(o, 0.8)} 34%, ${i} 50%, ${conAlfa(o, 0.8)} 66%, ${NOCHE} 88%)`;
    }
    case "BokehBlur":
      return [
        `radial-gradient(circle at 22% 30%, ${conAlfa("#fde68a", 0.9)} 0 9%, transparent 10%)`,
        `radial-gradient(circle at 70% 24%, ${conAlfa("#f0abfc", 0.85)} 0 12%, transparent 13%)`,
        `radial-gradient(circle at 46% 68%, ${conAlfa("#67e8f9", 0.8)} 0 14%, transparent 15%)`,
        `radial-gradient(circle at 84% 72%, ${conAlfa("#fda4af", 0.8)} 0 8%, transparent 9%)`,
        `radial-gradient(circle at 12% 78%, ${conAlfa("#a5b4fc", 0.8)} 0 10%, transparent 11%)`,
        `linear-gradient(135deg, #1a1633, ${NOCHE})`,
      ].join(", ");
    case "CurlNoise": {
      const a = color(props, "colorA", "#ffffff"), b = color(props, "colorB", "#000000");
      return [
        `radial-gradient(60% 50% at 25% 35%, ${conAlfa(a, 0.9)} 0%, transparent 70%)`,
        `radial-gradient(55% 60% at 75% 65%, ${conAlfa(a, 0.7)} 0%, transparent 70%)`,
        `conic-gradient(from 40deg at 55% 45%, ${b}, ${conAlfa(a, 0.45)}, ${b}, ${conAlfa(a, 0.3)}, ${b})`,
      ].join(", ");
    }
    case "ChromaticAberration":
      return [
        `linear-gradient(90deg, ${conAlfa("#ff2d55", 0.55)} 0 33%, transparent 33%)`,
        `linear-gradient(90deg, transparent 0 66%, ${conAlfa("#22d3ee", 0.55)} 66%)`,
        `radial-gradient(circle at 50% 50%, #f8fafc 0 18%, transparent 19%)`,
        `linear-gradient(135deg, #1e1b4b, ${NOCHE})`,
      ].join(", ");
    case "LinearGradient": {
      const a = color(props, "colorA", "#1aff00"), b = color(props, "colorB", "#0000ff");
      // El ángulo del catálogo gira en el mismo sentido que el de CSS, con 0 = hacia arriba.
      return `linear-gradient(${Math.round(numero(props, "angle", 0))}deg, ${a}, ${b})`;
    }
    default:
      return `linear-gradient(135deg, #2b1b5e, ${NOCHE})`;
  }
}

/** El degradado de un efecto del catálogo por su id (con sus props por defecto). */
export function degradadoDeEfectoId(id: EfectoFondoId): string {
  const e = EFECTOS_FONDO[id];
  return degradadoDeEfecto(e.type, e.props as Props);
}

/** Lo que se ve de «Fondo actual»: el motor base del OS no se puede pintar aquí, así que se enseña un cielo sereno. */
export const DEGRADADO_FONDO_ACTUAL = [
  `radial-gradient(circle at 18% 24%, ${conAlfa("#ffffff", 0.9)} 0 1px, transparent 1.5px)`,
  `radial-gradient(circle at 72% 18%, ${conAlfa("#ffffff", 0.7)} 0 1px, transparent 1.5px)`,
  `radial-gradient(circle at 44% 62%, ${conAlfa("#ffffff", 0.8)} 0 1px, transparent 1.5px)`,
  `radial-gradient(circle at 86% 70%, ${conAlfa("#ffffff", 0.6)} 0 1px, transparent 1.5px)`,
  `radial-gradient(circle at 30% 84%, ${conAlfa("#ffffff", 0.7)} 0 1px, transparent 1.5px)`,
  `radial-gradient(80% 70% at 30% 20%, ${conAlfa("#6d28d9", 0.55)} 0%, transparent 70%)`,
  `radial-gradient(70% 60% at 85% 85%, ${conAlfa("#0e7490", 0.5)} 0%, transparent 70%)`,
  `linear-gradient(160deg, #120d2e, ${NOCHE})`,
].join(", ");

/** El degradado de un set: el de su primera capa shader visible; sin set, el del fondo actual. */
export function degradadoDeSet(set?: SetFondo | null): string {
  const capa = set?.capas.find((c) => c.kind === "shader" && c.visible !== false);
  const comp = (capa?.preset?.components ?? [])[0] as { type?: string; props?: Props } | undefined;
  return comp?.type ? degradadoDeEfecto(comp.type, comp.props ?? {}) : DEGRADADO_FONDO_ACTUAL;
}
