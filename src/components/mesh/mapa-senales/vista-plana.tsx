"use client";

/**
 * Vista plana del mapa: el radar 2D de señales reales (SEN1217R).
 * ============================================================================
 * Mejoras: anillos de distancia rotulados, leyenda de medios y colores,
 * una entrada por aparato con antenas desplegables, información al
 * pasar/tocar (neurona, cuenta, perfil activo, medio, intensidad),
 * filtros por medio, frecuencia y capa, zoom.
 */

import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { ANTENNA_SECTOR } from "@/ai/astraura/mesh/signals";
import { TEXTO_ESTADO } from "@/lib/senales/aparatos";
import { ESTILO_ENLACE, valorEnlace } from "@/lib/senales/enlaces";
import type { CentroNeurona } from "@/lib/senales/centro";
import { RADIO_ESCENA, type MarcadorEscena, type ModeloMapa, type MedioMapa } from "@/lib/senales/modelo";
import { colocarRotulos, type Anclaje, type Caja, type Posicion, type Rotulo } from "@/lib/senales/rotulos";
import { COLOR_ESTADO } from "@/lib/senales/aparatos";
import { TrazosIcono } from "./icono-2d";

const C = 50;
const R = 45;
const K = R / RADIO_ESCENA;
const mx = (x: number) => C + x * K;

/** Cuña SVG del sector de una antena. */
function cuna(center: number, half: number): string {
  const a0 = center - half, a1 = center + half;
  const p = (a: number) => `${(C + Math.cos(a) * R).toFixed(2)} ${(C + Math.sin(a) * R).toFixed(2)}`;
  return `M ${C} ${C} L ${p(a0)} A ${R} ${R} 0 ${half > Math.PI / 2 ? 1 : 0} 1 ${p(a1)} Z`;
}

/** Arco de un anillo estimado: solo el trozo de su sector. */
function arco(r: number, a0: number, a1: number): string {
  const p = (a: number) => `${(C + Math.cos(a) * r).toFixed(2)} ${(C + Math.sin(a) * r).toFixed(2)}`;
  return `M ${p(a0)} A ${r} ${r} 0 0 1 ${p(a1)}`;
}

/** Un icono de tipo de señal (rejilla de 12) centrado en (x, y) con la mitad de lado `m`. */
function Icono({ id, x, y, m, relleno, borde, opacidad }: { id: MarcadorEscena["icono"]; x: number; y: number; m: number; relleno: string; borde: string; opacidad: number }) {
  return (
    <g transform={`translate(${(x - m).toFixed(2)} ${(y - m).toFixed(2)}) scale(${((m * 2) / 12).toFixed(4)})`} opacity={opacidad}>
      <TrazosIcono id={id} relleno={relleno} borde={borde} grosor={0.8} />
    </g>
  );
}

/** Foto redonda dentro del SVG (recortada por un círculo). `clave` hace único el recorte. */
function FotoSvg({ clave, url, x, y, r, color }: { clave: string; url: string; x: number; y: number; r: number; color: string }) {
  const id = `ss-foto-${clave.replace(/[^a-zA-Z0-9_-]/g, "_")}`;
  return (
    <g pointerEvents="none">
      <clipPath id={id}><circle cx={x} cy={y} r={r} /></clipPath>
      <circle cx={x} cy={y} r={r} fill="#0b1220" />
      <image href={url} x={x - r} y={y - r} width={r * 2} height={r * 2} preserveAspectRatio="xMidYMid slice" clipPath={`url(#${id})`} />
      <circle cx={x} cy={y} r={r} fill="none" stroke={color} strokeWidth={0.45} />
    </g>
  );
}

/** (RAD1129) Cuántas antenas reúne la marca de un aparato (`marcasPorAparato`); 1 si es una señal suelta. */
export const antenasDe = (m: MarcadorEscena): number => {
  const n = (m as MarcadorEscena & { nAntenas?: number }).nAntenas;
  return typeof n === "number" && n > 0 ? n : 1;
};

const calidadValida = (q: number | null): q is number => typeof q === "number" && Number.isFinite(q);
const radioMarca = (m: MarcadorEscena) => 1.5 + (calidadValida(m.senal.quality) ? m.senal.quality * 1.2 : 0.3);
const anclajeDe = (cos: number): Anclaje => (cos > 0.3 ? "start" : cos < -0.3 ? "end" : "middle");

/** Agrupa marcadores por aparato (neurona) para mostrar una entrada por aparato. */
function agruparPorAparato(marcadores: readonly MarcadorEscena[]): Map<string, MarcadorEscena[]> {
  const grupos = new Map<string, MarcadorEscena[]>();
  for (const m of marcadores) {
    const clave = m.esAparato ? m.senal.id : `suelto:${m.id}`;
    const arr = grupos.get(clave) ?? [];
    arr.push(m);
    grupos.set(clave, arr);
  }
  return grupos;
}

/** Todos los textos que el plano querría dibujar; `rotulosVisibles` decide cuáles caben sin taparse. */
function construirRotulos(
  modelo: ModeloMapa,
  seleccionId: string | null,
  apuntadaId: string | null,
  mini: boolean,
  etiquetaCentro?: string,
  centro?: CentroNeurona | null,
): { rotulos: Rotulo[]; reservadas: Caja[] } {
  const rotulos: Rotulo[] = [];
  const reservadas: Caja[] = [centro ? { x0: C - 5, x1: C + 5, y0: C - 5, y1: C + 5 } : { x0: C - 3.6, x1: C + 3.6, y0: C - 3.6, y1: C + 3.6 }];
  const debajo = (x: number, y: number, r: number): Posicion => ({ x, y: y + r + 3.4, anclaje: "middle" });

  for (const m of modelo.medios) reservadas.push({ x0: mx(m.x) - 1.9, x1: mx(m.x) + 1.9, y0: mx(m.z) - 1.9, y1: mx(m.z) + 1.9 });

  // Reservar espacio para todas las marcas
  for (const m of modelo.marcadores) {
    const r = radioMarca(m);
    const x = mx(m.x), y = mx(m.z);
    reservadas.push({ x0: x - r - 0.3, x1: x + r + 0.3, y0: y - r - 0.3, y1: y + r + 0.3 });
  }

  // Rótulos por aparato (uno por grupo)
  const grupos = agruparPorAparato(modelo.marcadores);
  for (const [clave, marcas] of grupos) {
    const principal = marcas[0];
    const r = radioMarca(principal);
    const x = mx(principal.x), y = mx(principal.z);
    const fuerte = seleccionId === principal.id || apuntadaId === principal.id;
    const nAntenas = marcas.length;
    const tieneCuenta = principal.conCuenta || marcas.some((m) => m.conCuenta);
    const esAparato = principal.esAparato;

    if (!fuerte && (mini || !(esAparato || tieneCuenta || nAntenas > 1))) continue;

    const enlace = fuerte && esAparato && principal.enlaceMapa ? ` · ${valorEnlace(principal.enlaceMapa, principal.estado)}` : "";
    const largo = fuerte ? 24 : nAntenas > 1 || tieneCuenta ? 20 : 16;
    const texto = principal.senal.label.length > largo ? `${principal.senal.label.slice(0, largo - 1)}…` : principal.senal.label;
    const sufijo = nAntenas > 1 ? ` (${nAntenas} antenas)` : "";

    rotulos.push({
      id: `aparato:${clave}`,
      x,
      y: y - r - 1.9,
      texto: `${texto}${sufijo}${enlace}`,
      anclaje: "middle",
      tam: 2.4,
      prioridad: fuerte ? 100 : nAntenas > 1 || tieneCuenta ? 90 : 70,
      alternativas: [
        debajo(x, y, r),
        { x: x + r + 1.6, y: y + 0.8, anclaje: "start" }, { x: x - r - 1.6, y: y + 0.8, anclaje: "end" },
        { x: x + r + 1, y: y - r - 1.2, anclaje: "start" }, { x: x - r - 1, y: y - r - 1.2, anclaje: "end" },
        { x: x + r + 1, y: y + r + 2.8, anclaje: "start" }, { x: x - r - 1, y: y + r + 2.8, anclaje: "end" },
      ],
    });
  }

  if (mini) return { rotulos, reservadas };

  for (const s of modelo.sectores) {
    const sec = ANTENNA_SECTOR[s.familia];
    rotulos.push({ id: `sector:${s.familia}`, x: C + Math.cos(sec.center) * (R + 3.4), y: C + Math.sin(sec.center) * (R + 3.4) + 0.8, texto: s.etiqueta, anclaje: anclajeDe(Math.cos(sec.center)), tam: 2.4, prioridad: 100 });
  }

  for (const a of modelo.anillos) {
    const sec = a.desdeRad !== null && a.hastaRad !== null;
    const ang = sec ? (a.desdeRad! + a.hastaRad!) / 2 : 0.37;
    const r = a.fraccion * R;
    const half = sec ? (a.hastaRad! - a.desdeRad!) / 2 : 0;
    const donde = (g: number, sube = 0.6): Posicion => ({ x: C + Math.cos(g) * r + 0.8, y: C + Math.sin(g) * r - sube, anclaje: "start" });
    const angulos = sec ? [-0.5, 0.5, -0.92, 0.92].map((f) => ang + f * half) : [-0.37, 0.9, -0.9, 2.2, -2.2, Math.PI];
    const otros = [...angulos.map((g) => donde(g)), ...angulos.map((g) => donde(g, 1.5))];
    rotulos.push({ id: `anillo:${a.id}`, x: C + Math.cos(ang) * r + 0.8, y: C + Math.sin(ang) * r - 0.6, texto: a.etiqueta, anclaje: "start", tam: 2.3, prioridad: sec ? 88 : 85, alternativas: otros });
  }

  const textoYo = centro
    ? `${centro.nombreNeurona.slice(0, 22)}${centro.nombrePerfil ? ` · ${centro.nombrePerfil.slice(0, 16)}` : ""}`
    : `Tú${etiquetaCentro ? ` · ${etiquetaCentro}` : ""}`;
  const bajo = centro ? 8.9 : 7.4;
  rotulos.push({
    id: "yo", x: C, y: C + bajo, texto: textoYo, anclaje: "middle", tam: 2.4, prioridad: 95,
    alternativas: [{ x: C, y: C - (centro ? 7.2 : 5.6), anclaje: "middle" }, { x: C + (centro ? 6.4 : 5.4), y: C + 0.9, anclaje: "start" }, { x: C - (centro ? 6.4 : 5.4), y: C + 0.9, anclaje: "end" }],
  });

  if (modelo.resumenVisible.gps > 0) rotulos.push({ id: "norte", x: C, y: 8.2, texto: "N", anclaje: "middle", tam: 2.6, prioridad: 100 });
  for (const a of modelo.antenas) rotulos.push({ id: `antena:${a.kind}`, x: mx(a.x), y: mx(a.z) - 2.1, texto: a.label.slice(0, 18), anclaje: "middle", tam: 2.1, prioridad: 20 });

  return { rotulos, reservadas };
}

export interface VistaPlanaProps {
  modelo: ModeloMapa;
  seleccionId: string | null;
  apuntadaId?: string | null;
  onSeleccionar: (id: string | null) => void;
  onApuntar?: (id: string | null) => void;
  reducido: boolean;
  /** Alto del SVG en px. */
  alto?: number;
  /** Sin rótulos de sectores ni de anillos (mini radar). */
  mini?: boolean;
  etiquetaCentro?: string;
  /** ESTA neurona (nombre, foto y datos): el centro del radar. Sin ella se dibuja el punto «Tú» de siempre. */
  centro?: CentroNeurona | null;
  descripcion: string;
  className?: string;
}

export function VistaPlana({ modelo, seleccionId, apuntadaId = null, onSeleccionar, onApuntar, reducido, alto = 300, mini = false, etiquetaCentro, centro = null, descripcion, className }: VistaPlanaProps) {
  const [hoverId, setHoverId] = useState<string | null>(null);
  const alternar = (id: string) => onSeleccionar(seleccionId === id ? null : id);
  const tecla = (id: string) => (e: React.KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); alternar(id); }
  };
  const apuntar = (id: string | null) => { onApuntar?.(id); setHoverId(id); };
  const pos = (m: MarcadorEscena) => ({ x: mx(m.x), y: mx(m.z) });

  const { rotulos, reservadas } = useMemo(
    () => construirRotulos(modelo, seleccionId, apuntadaId, mini, etiquetaCentro, centro),
    [modelo, seleccionId, apuntadaId, mini, etiquetaCentro, centro],
  );
  const colocados = useMemo(() => colocarRotulos(rotulos, reservadas), [rotulos, reservadas]);
  const rotulo = (id: string, color: string, opacidad = 1) => {
    const p = colocados.get(id);
    const r = p ? rotulos.find((x) => x.id === id) : undefined;
    return p && r ? (
      <text x={p.x} y={p.y} fontSize={r.tam} textAnchor={p.anclaje} fill={color} opacity={opacidad} pointerEvents="none">{r.texto}</text>
    ) : null;
  };

  // Agrupar marcadores por aparato para renderizado
  const gruposAparato = useMemo(() => agruparPorAparato(modelo.marcadores), [modelo.marcadores]);
  const hoverMarca = hoverId ? modelo.marcadores.find((m) => m.id === hoverId) ?? null : null;
  const hoverMedio = hoverId ? modelo.medios.find((m) => m.id === hoverId) ?? null : null;
  const hoverEsYo = hoverId === "yo";

  return (
    <svg viewBox="0 0 100 100" style={{ height: alto }} className={cn("w-full", className)} role="group" aria-label={descripcion} onMouseLeave={() => setHoverId(null)}>
      <defs>
        <radialGradient id="ss-plano-fondo" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.10" />
          <stop offset="70%" stopColor="#38bdf8" stopOpacity="0.025" />
          <stop offset="100%" stopColor="transparent" />
        </radialGradient>
        <clipPath id="ss-plano-disco"><circle cx={C} cy={C} r={R} /></clipPath>
      </defs>
      <circle cx={C} cy={C} r={R} fill="url(#ss-plano-fondo)" stroke="#38bdf8" strokeOpacity={0.3} strokeWidth={0.35} />

      {/* Sectores por familia de antena */}
      {modelo.sectores.map((s) => {
        const sec = ANTENNA_SECTOR[s.familia];
        return (
          <g key={s.familia}>
            <path d={cuna(sec.center, sec.half)} fill="#38bdf8" fillOpacity={s.viva ? 0.045 : 0.012} />
            {rotulo(`sector:${s.familia}`, s.viva ? "#94a3b8" : "#475569")}
          </g>
        );
      })}
      <line x1={C} y1={C - R} x2={C} y2={C + R} stroke="#94a3b8" strokeOpacity={0.1} strokeWidth={0.3} />
      <line x1={C - R} y1={C} x2={C + R} y2={C} stroke="#94a3b8" strokeOpacity={0.1} strokeWidth={0.3} />

      {/* Anillos: círculo = GPS real · arco punteado «≈» = distancia estimada solo en el sector de su antena */}
      {modelo.anillos.map((a) => {
        const r = a.fraccion * R;
        const sec = a.desdeRad !== null && a.hastaRad !== null;
        return (
          <g key={a.id}>
            {a.real || !sec ? (
              <circle cx={C} cy={C} r={r} fill="none" stroke="#22d3ee" strokeOpacity={0.3} strokeWidth={0.4} />
            ) : (
              <path d={arco(r, a.desdeRad!, a.hastaRad!)} fill="none" stroke="#22d3ee" strokeOpacity={0.45} strokeWidth={0.4} strokeDasharray="1.1 0.9" />
            )}
            {rotulo(`anillo:${a.id}`, "#67e8f9", 0.8)}
          </g>
        );
      })}
      {rotulo("norte", "#fbbf24")}

      {/* Halos de precisión: cuánto NO se sabe de esa posición */}
      <g clipPath="url(#ss-plano-disco)">
        {modelo.marcadores.map((m) => {
          const p = pos(m);
          const modo = m.senal.placement.mode;
          return (
            <circle key={`halo-${m.id}`} cx={p.x} cy={p.y} r={Math.max(1.2, m.radioHalo * K)} fill={m.colorContorno}
              fillOpacity={modo === "gps" ? 0.1 : 0.04} stroke={m.colorContorno}
              strokeOpacity={seleccionId === m.id ? 0.7 : 0.26} strokeWidth={0.35} strokeDasharray={modo === "gps" ? undefined : "1.2 1.2"} />
          );
        })}
      </g>

      {/* Enlaces reales hasta ti */}
      {modelo.marcadores.filter((m) => m.enlaceMapa).map((m) => {
        const e = ESTILO_ENLACE[m.enlaceMapa!.clase];
        const p = pos(m);
        return (
          <line key={`enlace-${m.id}`} x1={C} y1={C} x2={p.x} y2={p.y} stroke={e.color} strokeWidth={e.ancho * 0.28}
            strokeOpacity={e.opacidad * (m.tenue ? 0.6 : 1)} strokeDasharray={e.discontinua ? "1.4 1.1" : undefined} />
        );
      })}

      {/* Medios abiertos: satélites de su aparato */}
      {modelo.medios.map((m) => {
        const color = m.medio.visible ? COLOR_ESTADO.activa : COLOR_ESTADO["segundo-plano"];
        const x = mx(m.x), y = mx(m.z);
        const isHover = hoverId === m.id;
        return (
          <g key={m.id} role="button" tabIndex={0} className="cursor-pointer" opacity={m.tenue ? 0.45 : 1}
            aria-label={`Medio ${m.medio.etiqueta}, ${m.medio.visible ? "a la vista" : "en segundo plano"}`}
            onClick={() => alternar(m.id)} onKeyDown={tecla(m.id)} onMouseEnter={() => apuntar(m.id)} onMouseLeave={() => apuntar(null)}>
            <line x1={mx(m.padre.x)} y1={mx(m.padre.z)} x2={x} y2={y} stroke="#c084fc" strokeOpacity={0.4} strokeWidth={0.3} />
            <circle cx={x} cy={y} r={3} fill="transparent" />
            <polygon points={`${x},${y - 1.5} ${x + 1.5},${y} ${x},${y + 1.5} ${x - 1.5},${y}`} fill={color} stroke={seleccionId === m.id ? "#fff" : "#c084fc"} strokeWidth={seleccionId === m.id ? 0.6 : 0.35} />
          </g>
        );
      })}

      {/* Señales agrupadas por aparato */}
      {Array.from(gruposAparato.entries()).map(([clave, marcas]) => {
        const principal = marcas[0];
        const p = pos(principal);
        const sel = seleccionId === principal.id;
        const r = radioMarca(principal);
        const q = principal.senal.quality;
        const isHover = hoverId === principal.id;
        const nAntenas = marcas.length;
        const esAparato = principal.esAparato;
        const tieneCuenta = principal.conCuenta || marcas.some((m) => m.conCuenta);
        const cuentaTexto = principal.senal.starseed?.ownAccount ? "Tu cuenta" : principal.senal.starseed ? "Otra cuenta" : "Sin cuenta StarSeed";
        const perfilActivo = principal.senal.starseed?.capabilities?.includes("perfil-activo") ? "Perfil activo" : "Perfil inactivo";
        const medioPrincipal = principal.senal.antennaLabel;
        const intensidad = calidadValida(q) ? `${Math.round(q * 100)}%` : "No medible";

        return (
          <g key={clave} role="button" tabIndex={0} className="cursor-pointer"
            aria-label={`${principal.senal.label} · ${nAntenas > 1 ? `${nAntenas} antenas` : principal.senal.antennaLabel} · calidad ${intensidad}${principal.estado ? ` · ${TEXTO_ESTADO[principal.estado]}` : ""}`}
            onClick={() => alternar(principal.id)} onKeyDown={tecla(principal.id)}
            onMouseEnter={() => apuntar(principal.id)} onMouseLeave={() => apuntar(null)} onFocus={() => apuntar(principal.id)} onBlur={() => apuntar(null)}>
            <circle cx={p.x} cy={p.y} r={Math.max(3.2, r + 2)} fill="transparent" />
            {principal.reciente && !reducido && !principal.tenue && <circle className="ss-signal-ping" cx={p.x} cy={p.y} r={2} fill="none" stroke={principal.colorNucleo} strokeWidth={0.4} strokeOpacity={0.55} />}
            {sel && <circle cx={p.x} cy={p.y} r={r + 2} fill="none" stroke="#fff" strokeWidth={0.6} strokeOpacity={0.9} />}
            <Icono id={principal.icono} x={p.x} y={p.y} m={r * 1.35} relleno={principal.colorNucleo} borde={principal.simulada ? "#fbbf24" : principal.colorContorno} opacidad={principal.tenue ? 0.45 : 1} />
            {principal.avatarUrl && <FotoSvg clave={principal.id} url={principal.avatarUrl} x={p.x - r * 1.25} y={p.y - r * 1.55} r={1.7} color={principal.colorContorno} />}
            {(principal.colorEstado ?? (tieneCuenta ? "#ffffff" : null)) && (
              <circle cx={p.x + r * 0.9} cy={p.y - r * 0.9} r={principal.colorEstado ? 0.95 : 0.55} fill={principal.colorEstado ?? "#ffffff"} opacity={principal.tenue ? 0.6 : 0.95} />
            )}
            {nAntenas > 1 && (
              <g pointerEvents="none" data-testid={`antenas-${principal.id}`}>
                <circle cx={p.x + r * 1.05} cy={p.y + r * 1.05} r={1.35} fill="#0b1220" stroke={principal.colorContorno} strokeWidth={0.3} />
                <text x={p.x + r * 1.05} y={p.y + r * 1.05 + 0.75} fontSize={1.9} fontWeight={700} textAnchor="middle" fill="#f8fafc">{nAntenas}</text>
              </g>
            )}
            {rotulo(`aparato:${clave}`, principal.colorContorno, 0.95)}
          </g>
        );
      })}

      {/* Antenas propias de esta neurona (referencia de qué puede oír y emitir) */}
      {modelo.antenas.map((a) => (
        <g key={a.kind}>
          <line x1={C} y1={C} x2={mx(a.x)} y2={mx(a.z)} stroke={a.color} strokeOpacity={0.14} strokeWidth={0.3} />
          <circle cx={mx(a.x)} cy={mx(a.z)} r={1.2} fill={a.color} fillOpacity={a.estado === "info" ? 0.45 : 0.9} />
          {rotulo(`antena:${a.kind}`, a.color, 0.7)}
        </g>
      ))}

      {/* Tú: esta neurona, con su foto y su nombre */}
      <g role="button" tabIndex={0} className="cursor-pointer" aria-label={centro ? `Tú, esta neurona · ${centro.nombreNeurona}` : "Tú, esta neurona"} onClick={() => alternar("yo")} onKeyDown={tecla("yo")} onMouseEnter={() => apuntar("yo")} onMouseLeave={() => apuntar(null)}>
        <circle cx={C} cy={C} r={centro ? 6 : 5} fill="transparent" />
        {seleccionId === "yo" && <circle cx={C} cy={C} r={centro ? 5.6 : 5} fill="none" stroke="#fff" strokeWidth={0.6} />}
        {centro ? (
          <>
            <circle cx={C} cy={C} r={4.6} fill="#38bdf8" fillOpacity={0.18} style={{ filter: "drop-shadow(0 0 3px #38bdf8)" }} />
            {centro.avatar.modo === "foto" && centro.avatar.url ? (
              <FotoSvg clave="centro" url={centro.avatar.url} x={C} y={C} r={4} color="#38bdf8" />
            ) : (
              <g pointerEvents="none">
                <circle cx={C} cy={C} r={4} fill="#0b3b57" stroke="#38bdf8" strokeWidth={0.45} />
                <text x={C} y={C + 1.2} fontSize={3.4} fontWeight={700} textAnchor="middle" fill="#e0f2fe">{centro.iniciales}</text>
              </g>
            )}
          </>
        ) : (
          <circle cx={C} cy={C} r={3} fill="#38bdf8" style={{ filter: "drop-shadow(0 0 3px #38bdf8)" }} />
        )}
        {rotulo("yo", "#7dd3fc")}
      </g>

      {/* Tooltip de información al pasar/tocar */}
      {(hoverMarca || hoverMedio || hoverEsYo) && !mini && (
        <g className="ss-tooltip" pointerEvents="none">
          <foreignObject x={0} y={0} width={100} height={100}>
            <div xmlns="http://www.w3.org/1999/xhtml" className="fixed pointer-events-none z-50" style={{ transform: `translate(${C - 50}px, ${C - 80}px)` }}>
              <div className="bg-[#0b1220]/95 border border-white/20 rounded-lg p-2.5 shadow-lg max-w-xs text-[10px] text-white/90">
                {hoverMarca && (
                  <>
                    <div className="font-semibold truncate">{hoverMarca.senal.label}</div>
                    <div className="grid grid-cols-2 gap-1 mt-1 text-white/70">
                      <span>Neurona:</span> <span className="text-right font-mono">{hoverMarca.senal.starseed?.neuronId?.slice(0, 8) ?? "—"}</span>
                      <span>Cuenta:</span> <span className="text-right">{hoverMarca.senal.starseed?.ownAccount ? "Tu cuenta" : hoverMarca.senal.starseed ? "Otra cuenta" : "Sin cuenta"}</span>
                      <span>Perfil:</span> <span className="text-right">{hoverMarca.senal.starseed?.capabilities?.includes("perfil-activo") ? "Activo" : "Inactivo"}</span>
                      <span>Medio:</span> <span className="text-right font-mono">{hoverMarca.senal.antennaLabel}</span>
                      <span>Intensidad:</span> <span className="text-right font-mono">{calidadValida(hoverMarca.senal.quality) ? `${Math.round(hoverMarca.senal.quality * 100)}%` : "No medible"}</span>
                      {hoverMarca.senal.placement.distanceM && (
                        <>
                          <span>Distancia:</span> <span className="text-right font-mono">{hoverMarca.senal.placement.distanceM < 1000 ? `${Math.round(hoverMarca.senal.placement.distanceM)} m` : `${(hoverMarca.senal.placement.distanceM / 1000).toFixed(1)} km`}</span>
                        </>
                      )}
                    </div>
                  </>
                )}
                {hoverMedio && (
                  <>
                    <div className="font-semibold truncate">{hoverMedio.medio.etiqueta}</div>
                    <div className="grid grid-cols-2 gap-1 mt-1 text-white/70">
                      <span>Tipo:</span> <span className="text-right">{hoverMedio.medio.tipo}</span>
                      <span>Estado:</span> <span className="text-right">{hoverMedio.medio.visible ? "A la vista" : "En segundo plano"}</span>
                      <span>Desde:</span> <span className="text-right font-mono">{new Date(hoverMedio.medio.desde).toLocaleTimeString()}</span>
                    </div>
                  </>
                )}
                {hoverEsYo && centro && (
                  <>
                    <div className="font-semibold truncate">Tú ({centro.nombreNeurona})</div>
                    <div className="grid grid-cols-2 gap-1 mt-1 text-white/70">
                      <span>Perfil:</span> <span className="text-right">{centro.nombrePerfil ?? "—"}</span>
                      <span>Plataforma:</span> <span className="text-right">{centro.plataforma ?? "—"}</span>
                      <span>Medio:</span> <span className="text-right">{centro.medio?.etiqueta ?? "—"}</span>
                    </div>
                  </>
                )}
              </div>
            </div>
          </foreignObject>
        </g>
      )}
    </svg>
  );
}

/** (AUD1117) Sitio de una marca en el esquema sin base: reparto por relación, no por coordenadas. */
export function posicionEnEsquema(indice: number, total: number, radio = 30): { x: number; y: number } {
  const n = Math.max(1, total);
  const ang = -Math.PI / 2 + (2 * Math.PI * indice) / n;
  return { x: C + Math.cos(ang) * radio, y: C + Math.sin(ang) * radio };
}

function colorDeMarca(m: import("@/lib/senales/geo/marcas").MarcaGeo): string {
  if (m.esYo) return "#38bdf8";
  if (m.calidad.valor === null) return import("@/lib/senales/geo/capas").COLOR_DESCONOCIDO;
  return import("@/lib/senales/geo/capas").tramoDe(import("@/lib/senales/geo/capas").CAPA_POR_ID["senal-internet"], import("@/lib/senales/geo/capas").tramoDeCalidad(m.calidad.valor)).color;
}

export interface EsquemaSenalesPlanoProps {
  marcas: readonly import("@/lib/senales/geo/marcas").MarcaGeo[];
  seleccionId: string | null;
  onSeleccionar: (id: string | null) => void;
  alto?: number;
  descripcion: string;
  className?: string;
}

/**
 * (AUD1117) Esquema plano de la malla para cuando la base geográfica no carga: las MISMAS marcas de
 * Señales, colocadas por relación alrededor de «Tú». No hay teselas ni coordenadas que inventar.
 */
export function EsquemaSenalesPlano({ marcas, seleccionId, onSeleccionar, alto = 300, descripcion, className }: EsquemaSenalesPlanoProps) {
  const yo = marcas.find((m) => m.esYo) ?? null;
  const otros = marcas.filter((m) => !m.esYo);
  const alternar = (id: string) => onSeleccionar(seleccionId === id ? null : id);
  const tecla = (id: string) => (e: React.KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); alternar(id); }
  };
  return (
    <svg viewBox="0 0 100 100" style={{ height: alto }} className={cn("w-full", className)} role="group" aria-label={descripcion} data-testid="esquema-sin-base">
      <circle cx={C} cy={C} r={R} fill="none" stroke="#38bdf8" strokeOpacity={0.18} strokeWidth={0.3} strokeDasharray="1.2 1.2" />
      {otros.map((m, i) => {
        const p = posicionEnEsquema(i, otros.length);
        const sel = seleccionId === m.id;
        const color = colorDeMarca(m);
        const cuando = m.posicion.tipo === "exacta" ? ` · ${import("@/lib/senales/geo/ficha-geo").horaDe(m.posicion.t)}` : "";
        return (
          <g key={m.id} role="button" tabIndex={0} className="cursor-pointer"
            aria-label={`${m.esYo ? "Este aparato · " : ""}${m.nombre} · ${TEXTO_ESTADO[m.estado]}${cuando}`}
            onClick={() => alternar(m.id)} onKeyDown={tecla(m.id)}>
            <line x1={C} y1={C} x2={p.x} y2={p.y} stroke={color} strokeOpacity={0.22} strokeWidth={0.3}
              strokeDasharray={m.posicion.tipo === "desconocida" ? "1.2 1.1" : undefined} />
            <circle cx={p.x} cy={p.y} r={3.6} fill="transparent" />
            {sel && <circle cx={p.x} cy={p.y} r={3.4} fill="none" stroke="#fff" strokeWidth={0.6} strokeOpacity={0.9} />}
            {m.forma === "rombo" ? (
              <rect x={p.x - 2} y={p.y - 2} width={4} height={4} transform={`rotate(45 ${p.x} ${p.y})`} fill={color} stroke="#0b1220" strokeWidth={0.4} />
            ) : (
              <circle cx={p.x} cy={p.y} r={2} fill={color} stroke="#0b1220" strokeWidth={0.4} />
            )}
            <text x={p.x} y={p.y - 4.4} fontSize={2.3} textAnchor="middle" fill={color}>{m.nombre.slice(0, 18)}</text>
            {m.posicion.tipo === "desconocida" && <text x={p.x} y={p.y + 5.4} fontSize={1.9} textAnchor="middle" fill="#94a3b8">sin posición</text>}
          </g>
        );
      })}
      <g role="button" tabIndex={0} className="cursor-pointer" aria-label={yo ? `Tú, esta neurona · ${yo.nombre}` : "Tú, esta neurona"} onClick={() => alternar(yo?.id ?? "yo")} onKeyDown={tecla(yo?.id ?? "yo")}>
        <circle cx={C} cy={C} r={5} fill="transparent" />
        <circle cx={C} cy={C} r={3} fill="#38bdf8" style={{ filter: "drop-shadow(0 0 3px #38bdf8)" }} />
        <text x={C} y={C + 7.4} fontSize={2.4} textAnchor="middle" fill="#7dd3fc">{(yo?.nombre ?? "Tú").slice(0, 22)}</text>
      </g>
    </svg>
  );
}

export default VistaPlana;