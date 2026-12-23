"use client";
/**
 * El radar 2D de los widgets (EST1222B). Mismo reparto que el de Señales (`colocarAparatos`: posición medida y sin
 * encimar), pero medido en píxeles del widget, para que los nombres se lean aunque sea pequeño.
 */
import { useId, useMemo, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { COLOR_FUENTE, TEXTO_FUENTE } from "@/components/mesh/mapa-senales/radar-aparatos-2d";
import { colocarAparatos } from "@/lib/malla/senales/agrupar-aparatos";
import { ZONAS } from "@/lib/malla/senales/posiciones-radar";
import type { GrupoAparato } from "@/lib/network/agrupar-por-aparato";
import type { PielRadar } from "@/lib/widgets/estilos/modelo";
import { FondoRadar, MarcaRadar } from "./pieles";
import estilos from "./radar.module.css";
import type { ContextoColocar } from "./use-aparatos-radar";

export interface RadarAparatosProps {
  grupos: readonly GrupoAparato[];
  contexto: ContextoColocar;
  piel: PielRadar;
  acento: string;
  ancho: number;
  alto: number;
  vivo: boolean;
  tactil?: boolean;
  seleccionId: string | null;
  onSeleccionar: (id: string | null) => void;
  /** Sin botones ni enfoque: dentro de un enlace o en tamaño mínimo. */
  quieto?: boolean;
  etiqueta: string;
}

const AMPLIACIONES = [1, 1.6, 2.4] as const;

/** Caben los nombres si, a unos 95 × 15 px cada uno, ocupan menos de la mitad del recuadro. */
export function cabenNombres(aparatos: number, ancho: number, alto: number): boolean {
  return Math.min(ancho, alto) >= 150 && aparatos * 95 * 15 * 2 <= ancho * alto;
}

const recorte = (nombre: string, letras: number) => (nombre.length > letras ? `${nombre.slice(0, letras - 1).trimEnd()}…` : nombre);

/** Los nombres que se leen sin taparse entre ellos ni al centro; los demás salen al elegir el aparato (y en la lista). */
export function nombresLibres(posiciones: ReturnType<typeof colocarAparatos>["posiciones"], centro: { x: number; y: number }, radioCentro: number): ReadonlySet<string> {
  const cajas = [{ x: centro.x - radioCentro, y: centro.y - radioCentro, ancho: radioCentro * 2, alto: radioCentro * 2 }];
  const marcas = posiciones.map((p) => ({ id: p.id, x: p.x - p.radioMarca, y: p.y - p.radioMarca, ancho: p.radioMarca * 2, alto: p.radioMarca * 2 }));
  const pisa = (a: { x: number; y: number; ancho: number; alto: number }, b: typeof a) =>
    a.x < b.x + b.ancho && b.x < a.x + a.ancho && a.y < b.y + b.alto - 2 && b.y < a.y + a.alto - 2;
  const libres = new Set<string>();
  for (const p of posiciones) {
    if (cajas.some((c) => pisa(p.caja, c)) || marcas.some((m) => m.id !== p.id && pisa(p.caja, m))) continue;
    libres.add(p.id);
    cajas.push(p.caja);
  }
  return libres;
}

export function RadarAparatos({ grupos, contexto, piel, acento, ancho, alto, vivo, tactil = false, seleccionId, onSeleccionar, quieto = false, etiqueta }: RadarAparatosProps) {
  const uid = useId().replace(/:/g, "");
  const [nivel, setNivel] = useState(0);
  const w = Math.max(40, Math.round(ancho));
  const h = Math.max(40, Math.round(alto));
  const zoom = quieto ? 1 : AMPLIACIONES[nivel];
  const lw = Math.round(w * zoom);
  const lh = Math.round(h * zoom);
  const nombres = cabenNombres(grupos.length, lw, lh);

  const c = useMemo(() => {
    // Por debajo de 150 px el reparto (marcas de 7 px como mínimo) no cabe: se calcula al doble y se reduce.
    const escala = Math.min(lw, lh) < 150 ? 2 : 1;
    const letras = Math.max(9, Math.floor((lw * 0.42) / 6.2));
    const g = grupos.map((x) => ({ ...x, nombre: nombres ? recorte(x.nombre, letras) : "" }));
    return { escala, ...colocarAparatos(g, { ancho: lw * escala, alto: lh * escala, margen: 8 }, contexto) };
  }, [grupos, contexto, lw, lh, nombres]);

  const libres = useMemo(() => nombresLibres(c.posiciones, c.centro, c.radioCentro), [c]);
  const porId = useMemo(() => new Map(grupos.map((g) => [g.id, g])), [grupos]);
  const vw = w * c.escala;
  const vh = h * c.escala;
  const vx = c.centro.x - vw / 2;
  const vy = c.centro.y - vh / 2;
  const fuera = c.posiciones.filter((p) => p.x < vx || p.x > vx + vw || p.y < vy || p.y > vy + vh).length;
  const tocar = (tactil ? 20 : 13) * c.escala;
  const lineas = piel !== "minimo";

  return (
    <div className="relative shrink-0" style={{ width: w, height: h }} data-testid="radar-widget" data-piel={piel}>
      <svg width={w} height={h} viewBox={`${vx} ${vy} ${vw} ${vh}`} className="block" role={quieto ? "img" : "group"} aria-label={etiqueta}>
        <FondoRadar piel={piel} f={{ cx: c.centro.x, cy: c.centro.y, r: c.radioMax, acento, uid, vivo }} />
        {nombres && Math.min(lw, lh) >= 230 && piel !== "minimo" && piel !== "constelacion" && (
          <g fontSize={9.5} fill="#cbd5e1" fillOpacity={0.6} aria-hidden>
            <text x={c.centro.x + 4} y={c.centro.y - ZONAS.metros.hasta * c.radioMax + 11}>por distancia</text>
            <text x={c.centro.x + 4} y={c.centro.y - ZONAS.red.hasta * c.radioMax + 11}>por red</text>
          </g>
        )}
        {lineas && c.posiciones.map((p) => (
          <line key={p.id} x1={c.centro.x} y1={c.centro.y} x2={p.x} y2={p.y} stroke={COLOR_FUENTE[p.fuente]} strokeOpacity={piel === "constelacion" ? 0.45 : 0.2} strokeWidth={c.escala} aria-hidden />
        ))}
        <g onClick={quieto ? undefined : () => onSeleccionar(null)} aria-hidden>
          <circle cx={c.centro.x} cy={c.centro.y} r={c.radioCentro} fill="#0b1220" fillOpacity={0.85} stroke={acento} strokeWidth={2 * c.escala} />
          <text x={c.centro.x} y={c.centro.y + c.letra * 0.36} textAnchor="middle" fontSize={c.letra} fontWeight={700} fill="#f8fafc">Tú</text>
        </g>
        {c.posiciones.map((p) => {
          const g = porId.get(p.id);
          const elegido = seleccionId === p.id;
          const acomodada = p.desplazadoRad > 0.05 || p.desplazadoRadio > 0.01;
          const conectada = g?.estado === "activa" || g?.estado === "en-linea";
          const elegir = () => onSeleccionar(elegido ? null : p.id);
          return (
            <g
              key={p.id}
              {...(quieto ? {} : {
                role: "button", tabIndex: 0, "aria-pressed": elegido, onClick: elegir,
                onKeyDown: (e: React.KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); elegir(); } },
                "aria-label": `${g?.nombre ?? "Aparato"}: posición por ${TEXTO_FUENTE[p.fuente]}. ${p.detalle}${acomodada ? " Acomodada para no encimarse." : ""}`,
              })}
              className={quieto ? undefined : "group cursor-pointer outline-none"}
              opacity={g?.estado === "desconectada" ? 0.55 : 1}
              data-aparato={p.id}
            >
              {!quieto && <circle cx={p.x} cy={p.y} r={tocar} fill="transparent" />}
              {vivo && conectada && piel !== "minimo" && <circle className={estilos.latido} cx={p.x} cy={p.y} r={p.radioMarca} fill={COLOR_FUENTE[p.fuente]} aria-hidden />}
              <circle cx={p.x} cy={p.y} r={p.radioMarca * 1.8} fill="none" stroke="#f8fafc" strokeWidth={2 * c.escala}
                className={elegido ? undefined : "opacity-0 transition-opacity duration-150 group-hover:opacity-60 group-focus-visible:opacity-100"} aria-hidden />
              <MarcaRadar piel={piel} x={p.x} y={p.y} r={p.radioMarca} color={COLOR_FUENTE[p.fuente]} acomodada={acomodada} />
              {nombres && (libres.has(p.id) || elegido) && (
                <text x={p.caja.x + (p.lado === "der" ? 0 : p.caja.ancho)} y={p.caja.y + p.caja.alto * 0.74} textAnchor={p.lado === "der" ? "start" : "end"}
                  fontSize={c.letra} fontWeight={elegido ? 700 : 500} fill="#f8fafc" paintOrder="stroke" stroke="#0b0f17" strokeOpacity={0.75} strokeWidth={2.5}>
                  {p.etiqueta}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {!quieto && Math.min(w, h) >= 170 && grupos.length > 1 && (
        <div className="absolute bottom-0 right-0 flex flex-col gap-1">
          {([["Acercar", 1, Plus], ["Alejar", -1, Minus]] as const).map(([texto, paso, Icono]) => (
            <button key={texto} type="button" aria-label={`${texto} el radar`} title={texto} disabled={nivel + paso < 0 || nivel + paso >= AMPLIACIONES.length}
              onClick={() => setNivel((v) => v + paso)}
              className={`grid cursor-pointer place-items-center rounded-full bg-black/45 text-white/85 transition-colors duration-200 hover:bg-black/70 disabled:cursor-default disabled:opacity-35 ${tactil ? "size-10" : "size-6"}`}>
              <Icono aria-hidden className="size-3.5" />
            </button>
          ))}
        </div>
      )}
      {fuera > 0 && <span className="absolute left-0 top-0 rounded-full bg-black/55 px-2 py-0.5 text-[10.5px] text-white/80">{fuera} fuera de la vista</span>}
    </div>
  );
}
