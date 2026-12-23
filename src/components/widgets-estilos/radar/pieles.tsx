/**
 * Pieles del radar de los widgets (EST1222B): cambian el dibujo, nunca los datos. El sitio de cada aparato y el
 * color de la fuente de su posición son los mismos en las seis.
 */
import type { ReactNode } from "react";
import { ZONAS, radioDe } from "@/lib/malla/senales/posiciones-radar";
import type { PielRadar } from "@/lib/widgets/estilos/modelo";
import estilos from "./radar.module.css";

export interface Fondo { cx: number; cy: number; r: number; acento: string; uid: string; vivo: boolean }

const ZONA = [ZONAS.metros.hasta, ZONAS.red.hasta, ZONAS.saltos.hasta];
const rMetros = (m: number) => radioDe({ fuente: "rssi", distanciaM: m, rttMs: null, saltos: null });
/** Dos decimales: el servidor y el navegador escriben el mismo número. */
const n = (v: number) => Math.round(v * 100) / 100;
const punto = (cx: number, cy: number, r: number, a: number) => `${n(cx + Math.cos(a) * r)} ${n(cy + Math.sin(a) * r)}`;

/** Azar fijo: las mismas estrellas en cada pintado. */
function azar(i: number): number {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/** Curva de nivel: un círculo que ondula sin alejarse de su zona. */
export function curvaDeNivel(cx: number, cy: number, r: number, fase: number): string {
  const total = 40;
  const pts = Array.from({ length: total }, (_, i) => {
    const a = (i / total) * Math.PI * 2;
    return punto(cx, cy, r * (1 + 0.028 * Math.sin(a * 3 + fase) + 0.018 * Math.sin(a * 5 - fase * 2)), a);
  });
  return `M${pts.join("L")}Z`;
}

function Aro({ f, r, o, d }: { f: Fondo; r: number; o: number; d?: string }) {
  return <circle cx={f.cx} cy={f.cy} r={n(f.r * r)} fill="none" stroke="#fff" strokeOpacity={o} strokeWidth={1} strokeDasharray={d} />;
}

export function FondoRadar({ piel, f }: { piel: PielRadar; f: Fondo }): ReactNode {
  const { cx, cy, r, acento, uid, vivo } = f;
  switch (piel) {
    case "sonar":
      return (
        <g aria-hidden>
          <defs>
            <radialGradient id={`${uid}-s`}>
              <stop offset="0%" stopColor={acento} stopOpacity={0.28} />
              <stop offset="100%" stopColor={acento} stopOpacity={0.05} />
            </radialGradient>
            <linearGradient id={`${uid}-b`} x1="0" y1="1" x2="1" y2="0">
              <stop offset="35%" stopColor={acento} stopOpacity={0} />
              <stop offset="100%" stopColor={acento} stopOpacity={0.42} />
            </linearGradient>
          </defs>
          <circle cx={cx} cy={cy} r={r} fill={`url(#${uid}-s)`} stroke={acento} strokeOpacity={0.7} strokeWidth={1.5} />
          {ZONA.map((z) => <circle key={z} cx={cx} cy={cy} r={n(r * z)} fill="none" stroke={acento} strokeOpacity={0.32} />)}
          <path d={`M${n(cx - r)} ${cy}H${n(cx + r)}M${cx} ${n(cy - r)}V${n(cy + r)}`} stroke={acento} strokeOpacity={0.2} />
          <path d={Array.from({ length: 36 }, (_, i) => {
            const a = (i / 36) * Math.PI * 2;
            return `M${punto(cx, cy, r, a)}L${punto(cx, cy, r * (i % 3 ? 0.97 : 0.94), a)}`;
          }).join("")} stroke={acento} strokeOpacity={0.6} />
          {vivo && <path className={estilos.barrido} d={`M${cx} ${cy}L${punto(cx, cy, r, -Math.PI / 3)}A${r} ${r} 0 0 1 ${punto(cx, cy, r, 0)}Z`} fill={`url(#${uid}-b)`} />}
        </g>
      );
    case "constelacion":
      return (
        <g aria-hidden>
          {Array.from({ length: 46 }, (_, i) => {
            const a = azar(i) * Math.PI * 2;
            const d = Math.sqrt(azar(i + 90)) * r * 1.02;
            return <circle key={i} cx={n(cx + Math.cos(a) * d)} cy={n(cy + Math.sin(a) * d)} r={n(0.5 + azar(i + 200) * 0.9)} fill="#fff" fillOpacity={n(0.18 + azar(i + 300) * 0.4)} />;
          })}
          <Aro f={f} r={ZONAS.metros.hasta} o={0.12} d="1 7" />
          <Aro f={f} r={1} o={0.2} d="1 9" />
        </g>
      );
    case "topografico":
      return (
        <g aria-hidden>
          {[0.14, 0.23, 0.32, 0.41, 0.5, 0.59].map((k, i) => <path key={k} d={curvaDeNivel(cx, cy, r * k, 1.3 + i * 0.22)} fill="none" stroke={acento} strokeOpacity={0.24} />)}
          {[...ZONA, 0.985].map((k, i) => <path key={k} d={curvaDeNivel(cx, cy, r * k, 2.6 + i * 0.22)} fill={i === 0 ? acento : "none"} fillOpacity={0.05} stroke={acento} strokeOpacity={0.55} strokeWidth={1.4} />)}
        </g>
      );
    case "minimo":
      return <g aria-hidden><Aro f={f} r={ZONAS.metros.hasta} o={0.22} /><Aro f={f} r={1} o={0.22} /></g>;
    case "flor": {
      const p = r / 3;
      const centros: [number, number][] = [];
      for (let q = -2; q <= 2; q++) for (let s = -2; s <= 2; s++) if (Math.abs(q + s) <= 2) centros.push([cx + p * (q + s / 2), cy + p * s * (Math.sqrt(3) / 2)]);
      return (
        <g aria-hidden>
          {centros.map(([x, y], i) => <circle key={i} cx={n(x)} cy={n(y)} r={n(p)} fill="none" stroke={acento} strokeOpacity={0.28} />)}
          <circle cx={cx} cy={cy} r={r} fill={acento} fillOpacity={0.05} stroke={acento} strokeOpacity={0.6} strokeWidth={1.3} />
          <Aro f={f} r={ZONAS.metros.hasta} o={0.14} d="4 6" />
        </g>
      );
    }
    default:
      return (
        <g aria-hidden>
          <circle cx={cx} cy={cy} r={r} fill={acento} fillOpacity={0.06} stroke={acento} strokeOpacity={0.4} strokeWidth={1.3} />
          {[10, 100, 1000].map((m) => <Aro key={m} f={f} r={rMetros(m)} o={0.12} d="4 6" />)}
          {ZONA.map((z) => <Aro key={z} f={f} r={z} o={0.2} />)}
        </g>
      );
  }
}

/** La marca de un aparato, con la forma de la piel. `r` ya viene repartido sin encimarse. */
export function MarcaRadar({ piel, x, y, r, color, acomodada }: { piel: PielRadar; x: number; y: number; r: number; color: string; acomodada: boolean }): ReactNode {
  const comun = { fill: color, fillOpacity: 0.92, stroke: "#0b0f17", strokeWidth: 1.5, strokeDasharray: acomodada ? "3 2" : undefined, strokeLinejoin: "round" as const };
  if (piel === "constelacion") {
    const k = r * 0.3;
    return <path {...comun} d={`M${n(x)} ${n(y - r * 1.25)}L${n(x + k)} ${n(y - k)}L${n(x + r * 1.25)} ${n(y)}L${n(x + k)} ${n(y + k)}L${n(x)} ${n(y + r * 1.25)}L${n(x - k)} ${n(y + k)}L${n(x - r * 1.25)} ${n(y)}L${n(x - k)} ${n(y - k)}Z`} />;
  }
  if (piel === "topografico") return <path {...comun} d={`M${n(x)} ${n(y - r)}L${n(x + r * 0.95)} ${n(y + r * 0.75)}L${n(x - r * 0.95)} ${n(y + r * 0.75)}Z`} />;
  if (piel === "flor") return <path {...comun} d={`M${Array.from({ length: 6 }, (_, i) => punto(x, y, r, (i / 6) * Math.PI * 2 + Math.PI / 6)).join("L")}Z`} />;
  return <circle {...comun} cx={n(x)} cy={n(y)} r={n(piel === "minimo" ? r * 0.75 : r)} />;
}
