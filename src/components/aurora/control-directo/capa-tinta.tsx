"use client";
/**
 * Capa visual de la tinta del modo guía: SVG a pantalla completa que pinta `trazos()` sin tocar nada.
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar), capa de dibujo.
 * Superficie propia (`data-companero`): fuera de la tabla y de la captura. Un Esc borra la tinta y sigue su camino.
 */
import { useEffect, useReducer, type SVGAttributes } from "react";
import type { Orden } from "@/lib/control-directo/gramatica-tipos";
import type { ResultadoTinta, Trazo } from "@/lib/control-directo/tinta";
import { duracionTinta, suavizar } from "@/lib/control-directo/tinta-geometria";
import { usePrefiereMenosMovimiento } from "./companero";
import { esEntradaReal } from "./companero-caja";

const FUNDIDO_MS = 800; // lo que `CapaTinta` conserva un trazo ya caducado
const NOMBRES: Record<string, string> = { box: "recuadro", highlight: "resaltado", circle: "círculo", ellipse: "elipse", line: "línea", arrow: "flecha",
  stroke: "trazo", pen: "trazo", marker: "marcador", step: "paso", label: "etiqueta", card: "tarjeta", text: "texto", answer: "respuesta" };
const textoDe = (z: Trazo) => z.args.label ?? z.args.text;
export interface FuenteTinta<A = never> {
  trazos(): readonly Trazo[];
  aplicar(orden: Orden, extra?: A): ResultadoTinta;
  reubicar?(): void;
  suscribir?(oyente: () => void): () => void;
}
/** Envuelve `CapaTinta` o `anclarTinta(…)` para que la capa visual se entere de cada cambio. */
export function tintaViva<A>(fuente: FuenteTinta<A>): Required<FuenteTinta<A>> {
  const oyentes = new Set<() => void>();
  const avisar = () => oyentes.forEach((f) => f());
  return {
    trazos: () => fuente.trazos(),
    aplicar: (orden, extra) => { const r = fuente.aplicar(orden, extra); avisar(); return r; },
    reubicar: () => { fuente.reubicar?.(); avisar(); },
    suscribir: (f) => { oyentes.add(f); return () => void oyentes.delete(f); },
  };
}
/** Máscara que deja sin tinta el sitio del orbe: nunca se le pinta encima. */
export function recorteOrbe(r: { left: number; top: number; width: number; height: number } | null): string | undefined {
  if (!r) return undefined;
  const radio = Math.max(r.width, r.height) / 2 + 8;
  return `radial-gradient(circle at ${r.left + r.width / 2}px ${r.top + r.height / 2}px, transparent ${radio}px, black ${radio + 1}px)`;
}
function figura(z: Trazo, p: SVGAttributes<SVGElement>) {
  const g = z.geometria;
  if (!g) return null;
  const { x, y, w, h } = g.rect;
  if (g.centro) return <circle {...p} cx={g.centro.x} cy={g.centro.y} r={g.radio} />;
  if (z.forma === "box" || z.forma === "highlight") return <rect {...p} x={x} y={y} width={w} height={h} rx={10} />;
  if (z.forma === "ellipse") return <ellipse {...p} cx={x + w / 2} cy={y + h / 2} rx={w / 2} ry={h / 2} />;
  if (g.puntos.length < 2) return null;
  const [a, b] = g.puntos;
  const c = g.punta?.control;
  const d = g.punta
    ? `M ${a.x} ${a.y} ${c ? `Q ${c.x} ${c.y}` : "L"} ${b.x} ${b.y} M ${g.punta.esquinas[0].x} ${g.punta.esquinas[0].y} L ${b.x} ${b.y} L ${g.punta.esquinas[1].x} ${g.punta.esquinas[1].y}`
    : `M ${a.x} ${a.y} ${suavizar(g.puntos).map((s) => `C ${s.c1.x} ${s.c1.y} ${s.c2.x} ${s.c2.y} ${s.fin.x} ${s.fin.y}`).join(" ")}`;
  return <path {...p} d={d} />;
}
/** Texto en HTML (parte líneas, no se corta): crece hacia el lado con más sitio. */
function rotulo(z: Trazo) {
  const texto = z.forma === "step" ? [z.args.n, textoDe(z)].filter(Boolean).join(" · ") : textoDe(z);
  const a = z.geometria?.ancla, vw = window.innerWidth, vh = window.innerHeight;
  if (!texto || (a && (a.x < 0 || a.y < 0 || a.x > vw || a.y > vh))) return null;
  const lado = !a || a.x <= vw / 2 ? "left" : "right";
  const borde = Math.max(8, !a ? (vw - 280) / 2 : (lado === "left" ? a.x : vw - a.x) - 20);
  const alto = !a ? { top: 72 } : a.y <= vh / 2 ? { top: Math.max(8, a.y) } : { bottom: Math.max(8, vh - a.y - 10) };
  return (
    <div key={z.id} aria-hidden className="absolute w-max whitespace-pre-wrap break-words rounded-xl border bg-zinc-950/90 px-3 py-1.5 text-[13px] leading-snug text-white shadow-xl"
      style={{ [lado]: borde, ...alto, maxWidth: Math.min(280, vw - borde - 8), borderColor: z.color }}>{texto}</div>
  );
}
export function CapaTinta<A>({ tinta, confiarSinteticos = false }: { tinta: FuenteTinta<A>; confiarSinteticos?: boolean }) {
  const [, repintar] = useReducer((n: number) => n + 1, 0);
  const quieto = usePrefiereMenosMovimiento();
  useEffect(() => tinta.suscribir?.(repintar), [tinta]);
  useEffect(() => {
    const reubicar = () => { tinta.reubicar?.(); repintar(); };
    const alTecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.repeat || !esEntradaReal(e, confiarSinteticos) || !tinta.trazos().length) return;
      tinta.aplicar({ tipo: "orden", verbo: "clear", args: {}, raw: "clear", indice: 0, fuente: null } as Orden);
      repintar();
    };
    window.addEventListener("keydown", alTecla, true);
    window.addEventListener("scroll", reubicar, true);
    window.addEventListener("resize", reubicar);
    return () => {
      window.removeEventListener("keydown", alTecla, true);
      window.removeEventListener("scroll", reubicar, true);
      window.removeEventListener("resize", reubicar);
    };
  }, [tinta, confiarSinteticos]);
  const trazos = tinta.trazos(), ahora = Date.now();
  // Un solo temporizador, al próximo cambio: empieza el fundido o desaparece.
  useEffect(() => {
    const t = Date.now();
    const proximo = Math.min(...trazos.flatMap((z) => [z.creado + z.ttl, z.creado + z.ttl + FUNDIDO_MS + 1]).filter((h) => h > t));
    if (!Number.isFinite(proximo)) return;
    const reloj = setTimeout(repintar, proximo - t);
    return () => clearTimeout(reloj);
  });
  const recorte = recorteOrbe((trazos.length && document.querySelector('[data-guide="orbe"]')?.getBoundingClientRect()) || null);
  const dicho = trazos.map((z) => `${NOMBRES[z.forma] ?? z.forma}${textoDe(z) ? ` «${textoDe(z)}»` : ""}`).join("; ");
  return (
    <div data-companero="" data-tinta="" className="pointer-events-none fixed inset-0 z-[89] overflow-hidden" style={{ pointerEvents: "none", maskImage: recorte, WebkitMaskImage: recorte }}>
      {!quieto && <style>{"@keyframes ss-tinta{from{stroke-dasharray:1;stroke-dashoffset:1}to{stroke-dasharray:1;stroke-dashoffset:0}}"}</style>}
      <svg aria-hidden="true" focusable="false" width="100%" height="100%" fill="none" strokeLinecap="round" strokeLinejoin="round">
        {trazos.map((z) => {
          const ancho = z.forma === "marker";
          const segundos = ancho || z.forma === "pen" || z.forma === "stroke" ? duracionTinta(z.geometria?.puntos ?? [], z.args.speed) : 0.45;
          return (
            <g key={z.id} stroke={z.color} style={{ opacity: ahora >= z.creado + z.ttl ? 0 : 1, transition: quieto ? undefined : `opacity ${FUNDIDO_MS}ms ease`,
              filter: `drop-shadow(0 0 1px rgba(0,0,0,.85)) drop-shadow(0 0 6px ${z.color})` }}>
              {figura(z, { "data-forma": z.forma, pathLength: 1, strokeWidth: z.args.width ?? (ancho ? 14 : 3), strokeOpacity: ancho ? 0.45 : 1,
                fill: z.forma === "highlight" ? z.color : "none", fillOpacity: 0.18, style: { animation: quieto ? undefined : `ss-tinta ${segundos}s ease-out` } } as SVGAttributes<SVGElement>)}
            </g>
          );
        })}
      </svg>
      {trazos.map(rotulo)}
      <p role="status" aria-live="polite" className="sr-only">{dicho && `Tinta en pantalla: ${dicho}.`}</p>
    </div>
  );
}
