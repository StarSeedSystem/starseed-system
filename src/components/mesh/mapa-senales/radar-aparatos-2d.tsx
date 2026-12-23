"use client";

/**
 * RadarAparatos2D — el radar de Señales en 2D, con cada aparato donde lo ponen sus MEDIDAS (SEN1220R · 2026-12-21).
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * «Tú» en el centro; cada aparato una sola marca (sus antenas van juntas: `agrupar-por-aparato` + huella), colocada
 * por `src/lib/malla/senales/posiciones-radar.ts`: ubicación de los dos extremos, potencia recibida con el modelo de su
 * antena, enlace directo abierto (Bluetooth o red local), ida y vuelta medida, saltos o «sin medir», en zonas que no se mezclan, y una pasada que separa marcas y
 * etiquetas sin cambiar el orden de distancias. Cada marca dice de qué fuente sale; si se acomodó para no encimarse,
 * su borde va discontinuo.
 *
 * El SVG llena el recuadro: mide el contenedor y usa un viewBox de su misma proporción (alto 1000), centrado con
 * `preserveAspectRatio`. Accesible: cada marca es un botón con su descripción y se elige con Intro o Espacio.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { ID_GRUPO_YO, type GrupoAparato } from "@/lib/network/agrupar-por-aparato";
import type { EnlaceMapa } from "@/lib/senales/tipos-vivo";
import { colocarAparatos, LIENZO_POR_DEFECTO, type ContextoMedidas } from "@/lib/malla/senales/agrupar-aparatos";
import { radioDe, ZONAS, type FuentePosicion, type Lienzo } from "@/lib/malla/senales/posiciones-radar";

export const COLOR_FUENTE: Record<FuentePosicion, string> = {
  gps: "#34d399",
  rssi: "#38bdf8",
  "red local": "#22d3ee",
  rtt: "#a78bfa",
  saltos: "#fbbf24",
  "sin medir": "#94a3b8",
};

export const TEXTO_FUENTE: Record<FuentePosicion, string> = {
  gps: "ubicación (GPS)",
  rssi: "potencia recibida (RSSI)",
  "red local": "enlace directo cercano",
  rtt: "ida y vuelta (RTT)",
  saltos: "saltos",
  "sin medir": "sin medir",
};

const ALTO_VB = 1000;

/** Proporción del contenedor → lienzo del viewBox (alto fijo 1000). Sin medida (servidor, pruebas): cuadrado. */
export function lienzoPara(ancho: number, alto: number): Lienzo {
  if (!(ancho > 0) || !(alto > 0)) return LIENZO_POR_DEFECTO;
  const prop = Math.min(2.4, Math.max(0.55, ancho / alto));
  return { ancho: Math.round(ALTO_VB * prop), alto: ALTO_VB };
}

function useLienzo(): [React.RefObject<HTMLDivElement | null>, Lienzo] {
  const ref = useRef<HTMLDivElement | null>(null);
  const [lienzo, setLienzo] = useState<Lienzo>(LIENZO_POR_DEFECTO);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const medir = () => {
      const r = el.getBoundingClientRect();
      const nuevo = lienzoPara(r.width, r.height);
      setLienzo((v) => (v.ancho === nuevo.ancho && v.alto === nuevo.alto ? v : nuevo));
    };
    medir();
    // (1221) Un arrastre de ventana dispara decenas de avisos: se juntan en un fotograma antes de recolocar.
    const raf = typeof requestAnimationFrame === "function" ? requestAnimationFrame : (cb: FrameRequestCallback) => setTimeout(() => cb(Date.now()), 16) as unknown as number;
    const cancelar = typeof cancelAnimationFrame === "function" ? cancelAnimationFrame : (id: number) => clearTimeout(id);
    let pendiente: number | null = null;
    const ro = new ResizeObserver(() => {
      if (pendiente != null) return;
      pendiente = raf(() => {
        pendiente = null;
        medir();
      });
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      if (pendiente != null) cancelar(pendiente);
    };
  }, []);
  return [ref, lienzo];
}

const ANILLOS_METROS: { m: number; texto: string }[] = [
  { m: 10, texto: "10 m" },
  { m: 100, texto: "100 m" },
  { m: 1000, texto: "1 km" },
];

export interface RadarAparatos2DProps {
  /** Aparatos ya agrupados (y filtrados): «Tú» va en el centro, el resto, una marca cada uno. */
  grupos: readonly GrupoAparato[];
  enlaces?: ReadonlyMap<string, EnlaceMapa>;
  relevos?: ReadonlyMap<string, string | null>;
  /** Lo de `useContextoRadar()`: tu ubicación, la de tus otros aparatos, enlaces directos y relevos. */
  miGps?: ContextoMedidas["miGps"];
  posiciones?: ContextoMedidas["posiciones"];
  enlacesDirectos?: ContextoMedidas["enlacesDirectos"];
  ahora?: number;
  /** Lo elegido: `grupo:<clave>` (o el de «Tú»). */
  seleccionId: string | null;
  apuntadaId?: string | null;
  onSeleccionar: (grupoId: string | null) => void;
  onApuntar?: (grupoId: string | null) => void;
  nombreYo?: string | null;
  /** Texto accesible del radar; sin él, cuántos aparatos hay. */
  descripcion?: string;
  /** Superficies pequeñas: sin leyenda debajo. */
  mini?: boolean;
  /** 1 = entero; más, se acerca al centro. */
  zoom?: number;
  className?: string;
}

export function RadarAparatos2D({
  grupos, enlaces, relevos, miGps = null, posiciones: ubicaciones, enlacesDirectos, ahora, seleccionId, apuntadaId = null,
  onSeleccionar, onApuntar, nombreYo, descripcion, mini = false, zoom = 1, className,
}: RadarAparatos2DProps) {
  const [ref, lienzo] = useLienzo();
  const colocacion = useMemo(
    () => colocarAparatos(grupos, lienzo, { enlaces, relevos, miGps, posiciones: ubicaciones, enlacesDirectos, ahora }),
    [grupos, lienzo, enlaces, relevos, miGps, ubicaciones, enlacesDirectos, ahora],
  );
  const porId = useMemo(() => new Map(grupos.map((g) => [g.id, g])), [grupos]);
  const { centro, radioMax, letra, radioCentro, posiciones } = colocacion;
  const cuenta = posiciones.reduce<Partial<Record<FuentePosicion, number>>>((acc, p) => ({ ...acc, [p.fuente]: (acc[p.fuente] ?? 0) + 1 }), {});
  const acomodadas = posiciones.filter((p) => p.desplazadoRad > 0.05 || p.desplazadoRadio > 0.01).length;
  // (1221) Sin rumbo medido (todo menos GPS) el ángulo sale de un valor fijo por aparato: se dice en la leyenda.
  const sinRumbo = posiciones.filter((p) => !p.anguloMedido).length;
  const elegir = (id: string | null) => onSeleccionar(id);
  const teclado = (id: string) => (e: React.KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      elegir(id);
    }
  };
  const circulo = (f: number, k: string, discontinuo = false, opacidad = 0.18) => (
    <circle key={k} cx={centro.x} cy={centro.y} r={f * radioMax} fill="none" stroke="#e2e8f0" strokeOpacity={opacidad} strokeWidth={1.5} strokeDasharray={discontinuo ? "6 8" : undefined} />
  );
  const rotulo = (f: number, texto: string, k: string) => (
    <text key={k} x={centro.x + 6} y={centro.y - f * radioMax + letra * 0.95} fontSize={letra * 0.7} fill="#cbd5e1" fillOpacity={0.55}>{texto}</text>
  );
  const conRumbo = posiciones.length - sinRumbo;
  const z = Math.max(1, zoom);
  const vista = { ancho: lienzo.ancho / z, alto: lienzo.alto / z };
  const yoElegido = seleccionId === ID_GRUPO_YO || seleccionId === "yo";

  return (
    <div className={cn("flex h-full w-full min-w-0 flex-col", className)} data-testid="radar-aparatos-2d">
      <div ref={ref} className="relative min-h-0 w-full flex-1">
        <svg
          viewBox={z === 1 ? `0 0 ${lienzo.ancho} ${lienzo.alto}` : `${centro.x - vista.ancho / 2} ${centro.y - vista.alto / 2} ${vista.ancho} ${vista.alto}`}
          preserveAspectRatio="xMidYMid meet"
          width="100%"
          height="100%"
          className="absolute inset-0 block"
          role="group"
          aria-label={descripcion ?? `Radar 2D de aparatos: ${posiciones.length} ${posiciones.length === 1 ? "aparato" : "aparatos"} alrededor de ti, cada uno por su posición medida`}
        >
          <circle cx={centro.x} cy={centro.y} r={radioMax} fill="#0ea5e9" fillOpacity={0.04} stroke="#38bdf8" strokeOpacity={0.3} strokeWidth={2} />
          {ANILLOS_METROS.map((a) => circulo(radioDe({ fuente: "rssi", distanciaM: a.m, rttMs: null, saltos: null }), `m${a.m}`, true, 0.12))}
          {circulo(ZONAS.metros.hasta, "z-metros", false, 0.22)}
          {circulo(ZONAS.red.hasta, "z-red", false, 0.22)}
          {circulo(ZONAS.saltos.hasta, "z-saltos", false, 0.22)}
          {ANILLOS_METROS.map((a) => rotulo(radioDe({ fuente: "rssi", distanciaM: a.m, rttMs: null, saltos: null }), a.texto, `r${a.m}`))}
          {rotulo(ZONAS.red.hasta, "por red (ms)", "r-red")}
          {rotulo(ZONAS.saltos.hasta, "por saltos", "r-saltos")}
          {rotulo(1, "sin medir", "r-sin")}

          {/* Enlaces: una línea fina de «Tú» a cada aparato, del color de la fuente de su posición. */}
          {posiciones.map((p) => (
            <line key={`l-${p.id}`} x1={centro.x} y1={centro.y} x2={p.x} y2={p.y} stroke={COLOR_FUENTE[p.fuente]} strokeOpacity={0.14} strokeWidth={1.5} />
          ))}

          {/* Halo de incertidumbre (solo lo medido en metros). */}
          {posiciones.map((p) => {
            if (p.distanciaM == null || p.incertidumbreM == null) return null;
            const fuera = radioDe({ fuente: p.fuente, distanciaM: p.distanciaM + p.incertidumbreM, rttMs: null, saltos: null });
            const dentro = radioDe({ fuente: p.fuente, distanciaM: Math.max(1, p.distanciaM - p.incertidumbreM), rttMs: null, saltos: null });
            const r = Math.max(p.radioMarca * 1.4, ((fuera - dentro) / 2) * radioMax);
            return <circle key={`h-${p.id}`} cx={p.x} cy={p.y} r={r} fill={COLOR_FUENTE[p.fuente]} fillOpacity={0.07} aria-hidden />;
          })}

          {/* «Tú» */}
          <g
            role="button"
            tabIndex={0}
            aria-pressed={yoElegido}
            aria-label={nombreYo?.trim() ? `Tú · ${nombreYo.trim()}, en el centro` : "Tú, esta neurona"}
            onClick={() => elegir(ID_GRUPO_YO)}
            onKeyDown={teclado(ID_GRUPO_YO)}
            className="cursor-pointer outline-none focus-visible:[&>circle]:stroke-sky-200"
          >
            <circle cx={centro.x} cy={centro.y} r={radioCentro} fill="#0c4a6e" stroke={yoElegido ? "#e0f2fe" : "#38bdf8"} strokeWidth={yoElegido ? 4 : 2.5} />
            <text x={centro.x} y={centro.y + letra * 0.35} textAnchor="middle" fontSize={letra} fontWeight={700} fill="#e0f2fe">Tú</text>
          </g>

          {posiciones.map((p) => {
            const g = porId.get(p.id);
            const elegido = seleccionId === p.id;
            const apuntado = apuntadaId === p.id;
            const acomodada = p.desplazadoRad > 0.05 || p.desplazadoRadio > 0.01;
            const color = COLOR_FUENTE[p.fuente];
            const estado = g?.estado === "desconectada" ? " · desconectada" : "";
            return (
              <g
                key={p.id}
                role="button"
                tabIndex={0}
                aria-pressed={elegido}
                aria-label={`${g?.nombre ?? p.etiqueta}: posición por ${TEXTO_FUENTE[p.fuente]}. ${p.detalle}${acomodada ? " Acomodada para no encimarse." : ""}${estado}`}
                data-testid={`marca-${p.id}`}
                data-x={p.x.toFixed(2)}
                data-y={p.y.toFixed(2)}
                data-fuente={p.fuente}
                onClick={() => elegir(p.id)}
                onKeyDown={teclado(p.id)}
                onMouseEnter={() => onApuntar?.(p.id)}
                onMouseLeave={() => onApuntar?.(null)}
                onFocus={() => onApuntar?.(p.id)}
                onBlur={() => onApuntar?.(null)}
                className="group cursor-pointer outline-none"
                opacity={g?.estado === "desconectada" ? 0.6 : 1}
              >
                {/* (1221) Anillo de foco propio: el contorno del navegador no se ve en un <g> de SVG. */}
                <circle
                  data-testid={`foco-${p.id}`}
                  cx={p.x}
                  cy={p.y}
                  r={p.radioMarca * 2.3}
                  fill="none"
                  stroke="#7dd3fc"
                  strokeWidth={3}
                  strokeDasharray="5 4"
                  className="pointer-events-none opacity-0 transition-opacity duration-150 group-focus-visible:opacity-100"
                  aria-hidden
                />
                {(elegido || apuntado) && <circle cx={p.x} cy={p.y} r={p.radioMarca * 1.9} fill="none" stroke="#f8fafc" strokeOpacity={0.85} strokeWidth={2.5} />}
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={p.radioMarca}
                  fill={color}
                  fillOpacity={0.9}
                  stroke="#0b0f17"
                  strokeWidth={2}
                  strokeDasharray={acomodada ? "4 3" : undefined}
                />
                <text
                  x={p.caja.x + (p.lado === "der" ? 0 : p.caja.ancho)}
                  y={p.caja.y + p.caja.alto * 0.74}
                  textAnchor={p.lado === "der" ? "start" : "end"}
                  fontSize={letra}
                  fill="#f1f5f9"
                  fontWeight={elegido ? 700 : 500}
                  paintOrder="stroke"
                  stroke="#0b0f17"
                  strokeWidth={letra * 0.22}
                >
                  {p.etiqueta}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Leyenda: de dónde sale cada posición, con cuántos aparatos hay de cada fuente. */}
      {!mini && <ul className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-[10px] text-white/65" aria-label="De dónde sale cada posición">
        {(Object.keys(COLOR_FUENTE) as FuentePosicion[]).filter((f) => cuenta[f]).map((f) => (
          <li key={f} className="inline-flex items-center gap-1">
            <span className="size-2 shrink-0 rounded-full" style={{ background: COLOR_FUENTE[f] }} aria-hidden />
            {TEXTO_FUENTE[f]} · {cuenta[f]}
          </li>
        ))}
        {sinRumbo > 0 && (
          <li className="text-white/50">
            orientación sin medir ({sinRumbo}): el ángulo es fijo por aparato, no su dirección real; solo la ubicación de los dos da rumbo
          </li>
        )}
        {conRumbo > 0 && <li className="text-white/50">arriba es el norte para los que tienen ubicación ({conRumbo})</li>}
        {acomodadas > 0 && <li className="text-white/50">borde discontinuo: posición acomodada para no encimarse ({acomodadas})</li>}
        {posiciones.length === 0 && <li className="text-white/50">Ningún aparato que colocar todavía.</li>}
      </ul>}
    </div>
  );
}

export default RadarAparatos2D;
