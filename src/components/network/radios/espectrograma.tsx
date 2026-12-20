"use client";

/**
 * Espectrograma en cascada (RADUI1216): potencia por frecuencia y por tiempo, con lecturas REALES del espectrómetro
 * del aparato. Sin ninguna fuente real dice «Sin lecturas reales de espectro en este aparato». El modo «Simulación»
 * hay que encenderlo a mano, queda rotulado en todo momento y nunca se mezcla con lo medido.
 * RAD1217B: dice de dónde salen los datos (escaneo nativo de la app, escaneo del sistema, malla o ninguno).
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { REGION_BANDS } from "@/ai/astraura/mesh/antennas";
import {
  ETIQUETA_SIMULACION, EDAD_MAX_LECTURA_MS, aMatriz, añadirFila, crearCascada, detalleCasilla, filtrarLecturas, lecturasSimuladas,
  type Cascada, type LecturaEspectro, type ModoCascada,
} from "@/lib/network/radios";
import type { LecturasEspectroEstado } from "./tipos-ui";
import { fDbm, fMhz } from "./formato";

export interface BandaEspectro { id: string; etiqueta: string; desdeKhz: number; hastaKhz: number; resolucionKhz: number; fuente: string }

/** Bandas que se pueden mirar. Wi-Fi: rangos de canales de IEEE 802.11 (2,4 GHz 2400–2500; 5 GHz 5150–5895; 6 GHz 5925–7125 MHz). */
export function bandasEspectro(regionLora: string): BandaEspectro[] {
  const out: BandaEspectro[] = [
    { id: "wifi-2g4", etiqueta: "2,4 GHz (Wi-Fi, BLE)", desdeKhz: 2_400_000, hastaKhz: 2_500_000, resolucionKhz: 1000, fuente: "IEEE 802.11: banda ISM de 2,4 GHz" },
    { id: "wifi-5g", etiqueta: "5 GHz (Wi-Fi)", desdeKhz: 5_150_000, hastaKhz: 5_895_000, resolucionKhz: 5000, fuente: "IEEE 802.11: canales de 5 GHz (U-NII 1 a 4)" },
    { id: "wifi-6g", etiqueta: "6 GHz (Wi-Fi 6E)", desdeKhz: 5_925_000, hastaKhz: 7_125_000, resolucionKhz: 10_000, fuente: "IEEE 802.11ax: banda de 6 GHz" },
  ];
  // Banda de la región LoRa elegida: la misma tabla que usa la malla (REGION_BANDS, firmware de Meshtastic)
  const r = regionLora !== "UNSET" ? REGION_BANDS[regionLora] : undefined;
  if (r) {
    const desdeKhz = Math.round(r.freqStartMhz * 1000), hastaKhz = Math.round(r.freqEndMhz * 1000);
    out.push({ id: "lora", etiqueta: `LoRa ${regionLora.replace("_", " ")} (${fMhz(desdeKhz, 2)} a ${fMhz(hastaKhz, 2)})`, desdeKhz, hastaKhz, resolucionKhz: Math.max(1, Math.round((hastaKhz - desdeKhz) / 100)), fuente: "Regiones de Meshtastic" });
  }
  return out;
}

const SEMILLA_SIMULACION = 1216;
const ESCALA = { minDbm: -110, maxDbm: -30 };

/** Color de una casilla: azul (débil) → rojo (fuerte). null = nadie midió. */
export function colorDbm(p: number | null): string {
  if (p === null) return "rgba(255,255,255,0.05)";
  const t = Math.min(1, Math.max(0, (p - ESCALA.minDbm) / (ESCALA.maxDbm - ESCALA.minDbm)));
  return `hsl(${Math.round(240 - 240 * t)} 85% ${25 + Math.round(30 * t)}%)`;
}

function dibujar(canvas: HTMLCanvasElement | null, c: Cascada): void {
  if (!canvas) return;
  let ctx: CanvasRenderingContext2D | null = null;
  try { ctx = canvas.getContext("2d"); } catch { ctx = null; }
  if (!ctx) return;
  const m = aMatriz(c);
  const cols = m.frecuenciasKhz.length;
  const filas = Math.max(1, m.valores.length);
  canvas.width = cols;
  canvas.height = filas;
  ctx.clearRect(0, 0, cols, filas);
  // La fila más nueva arriba, como una cascada
  m.valores.forEach((fila, i) => {
    const y = m.valores.length - 1 - i;
    fila.forEach((p, x) => { ctx!.fillStyle = colorDbm(p); ctx!.fillRect(x, y, 1, 1); });
  });
}

interface Props {
  lecturas: LecturasEspectroEstado;
  regionLora: string;
  /** Bandas a las que pertenecen las antenas configuradas (para elegir una por defecto). */
  bandaInicial?: string;
  /** Avisa al detector de las lecturas simuladas (o null al dejar la simulación). */
  onSimulacion?: (l: LecturaEspectro[] | null) => void;
}

export function Espectrograma({ lecturas, regionLora, bandaInicial, onSimulacion }: Props) {
  const bandas = bandasEspectro(regionLora);
  const [bandaId, setBandaId] = useState(bandaInicial ?? "wifi-2g4");
  const banda = bandas.find((b) => b.id === bandaId) ?? bandas[0];
  const [modo, setModo] = useState<ModoCascada>("real");
  const [cascada, setCascada] = useState<Cascada | null>(null);
  const ref = useRef<{ clave: string; c: Cascada | null }>({ clave: "", c: null });
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const [detalle, setDetalle] = useState<string | null>(null);
  const clave = `${modo}|${banda.id}|${regionLora}`;

  const aplicar = useCallback((fn: (prev: Cascada | null) => Cascada | null, claveNueva: string) => {
    const prev = ref.current.clave === claveNueva ? ref.current.c : null;
    const next = fn(prev);
    ref.current = { clave: claveNueva, c: next };
    setCascada(next);
  }, []);

  // Real: una fila por cada lectura nueva (solo lecturas medidas, con fuente y hora, de menos de 5 minutos)
  useEffect(() => {
    aplicar((prev) => {
      let c = prev ?? crearCascada({ modo, desdeKhz: banda.desdeKhz, hastaKhz: banda.hastaKhz, resolucionKhz: banda.resolucionKhz, filasMax: 120 });
      if (c && modo === "real" && lecturas.lecturas.length) {
        const { utiles } = filtrarLecturas(lecturas.lecturas, lecturas.ahora, EDAD_MAX_LECTURA_MS, false);
        c = añadirFila(c, utiles, lecturas.ahora);
      }
      return c;
    }, clave);
    setDetalle(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave, lecturas.version]);

  // Simulación: una fila por segundo, solo mientras está activa
  useEffect(() => {
    if (modo !== "simulacion") { onSimulacion?.(null); return; }
    const paso = () => {
      const t = Date.now();
      aplicar((prev) => {
        const c = prev ?? crearCascada({ modo: "simulacion", desdeKhz: banda.desdeKhz, hastaKhz: banda.hastaKhz, resolucionKhz: banda.resolucionKhz, filasMax: 120 });
        if (!c) return null;
        const l = lecturasSimuladas(c, t, SEMILLA_SIMULACION, 4);
        onSimulacion?.(l);
        return añadirFila(c, l, t);
      }, clave);
    };
    paso();
    const id = setInterval(paso, 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modo, clave]);

  useEffect(() => { if (cascada) dibujar(canvas.current, cascada); }, [cascada]);

  const filas = cascada?.filas ?? [];
  const conMedida = filas.some((f) => f.potenciaDbm.some((p) => p !== null));
  const simulando = modo === "simulacion";
  const sinFuentes = !simulando && lecturas.lecturas.length === 0;
  const matriz = cascada ? aMatriz(cascada) : null;
  // La casilla más fuerte de la última fila, para el resumen en texto
  const ultima = filas.length ? filas[filas.length - 1] : null;
  let fuerte: { i: number; p: number } | null = null;
  ultima?.potenciaDbm.forEach((p, i) => { if (p !== null && (fuerte === null || p > fuerte.p)) fuerte = { i, p }; });
  const fuerteFinal = fuerte as { i: number; p: number } | null;

  const alPulsar = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!cascada || !filas.length) return;
    const r = e.currentTarget.getBoundingClientRect();
    const w = r.width || 1, h = r.height || 1;
    const col = Math.min(cascada.frecuenciasKhz.length - 1, Math.max(0, Math.floor(((e.clientX - r.left) / w) * cascada.frecuenciasKhz.length)));
    const filaVista = Math.min(filas.length - 1, Math.max(0, Math.floor(((e.clientY - r.top) / h) * filas.length)));
    const d = detalleCasilla(cascada, filas.length - 1 - filaVista, col);
    const f = fMhz(cascada.frecuenciasKhz[col], 3);
    setDetalle(!d || d.potenciaDbm === null ? `${f}: nadie midió aquí en ese momento.` : `${f} · ${fDbm(d.potenciaDbm)} · ${d.simulada ? "SIMULADO" : `visto por: ${d.fuente}`} · ${d.t ? new Date(d.t).toLocaleTimeString("es-ES") : ""}`);
  };

  return (
    <div className="rounded-xl border border-white/10 bg-white/5 p-3" data-testid="espectrograma">
      <div className="text-[11px] uppercase tracking-widest text-white/45">Espectrograma en cascada</div>
      <p className="mt-1 text-[12px] text-white/55">
        Cada fila es una lectura; arriba lo más nuevo. Solo se pintan lecturas medidas por este aparato (con su fuente y hora, de menos de 5 minutos);
        lo que nadie midió queda en gris.
      </p>
      {/* RAD1217B: siempre se dice de dónde salen los datos; sin escaneo nativo, se dice también */}
      {!simulando && lecturas.origen && (
        <p role="status" data-testid="espectro-origen" data-nativo={lecturas.origen.nativo ? "si" : "no"} className={`mt-1 rounded-md px-2 py-1 text-[12px] ${lecturas.origen.nativo ? "bg-emerald-500/10 text-emerald-100" : "bg-white/5 text-white/60"}`}>
          Datos de: {lecturas.origen.texto}
        </p>
      )}
      <div className="mt-2 flex flex-wrap items-end gap-2">
        <label className="min-w-[200px] flex-1 text-[12px] text-white/60">
          Banda
          <select aria-label="Banda del espectrograma" className="mt-1 w-full cursor-pointer rounded-md border border-white/10 bg-white/5 px-2 py-1.5 text-sm text-white" value={banda.id} onChange={(e) => setBandaId(e.target.value)}>
            {bandas.map((b) => <option key={b.id} value={b.id}>{b.etiqueta}</option>)}
          </select>
        </label>
        {simulando ? (
          <button onClick={() => setModo("real")} className="cursor-pointer rounded-lg border border-rose-400/40 bg-rose-500/15 px-3 py-1.5 text-sm text-rose-100 hover:bg-rose-500/25">Detener la simulación</button>
        ) : (
          <button onClick={() => setModo("simulacion")} className="cursor-pointer rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-sm text-white/80 hover:bg-white/10">Activar simulación (datos de ejemplo)</button>
        )}
      </div>

      {simulando && (
        <div role="status" data-testid="rotulo-simulacion" className="mt-2 rounded-lg border border-rose-400/40 bg-rose-500/10 px-3 py-2 text-[12px] font-medium text-rose-100">
          {ETIQUETA_SIMULACION}. Lo que ves y lo que decide el detector mientras esté activa es de ejemplo.
        </div>
      )}

      {sinFuentes && (
        <div role="status" data-testid="sin-lecturas-espectro" className="mt-2 rounded-lg border border-amber-400/30 bg-amber-500/10 p-3">
          <div className="text-sm font-medium text-amber-100">Sin lecturas reales de espectro en este aparato</div>
          <p className="mt-1 text-[12px] text-white/60">Que no haya lecturas no significa que el aire esté libre: simplemente nadie lo está midiendo. Fuentes consultadas:</p>
          <ul className="mt-1 space-y-0.5 text-[12px] text-white/60">
            {lecturas.fuentes.map((f) => <li key={f.id}><span className="text-white/80">{f.etiqueta}:</span> {f.motivo}</li>)}
          </ul>
        </div>
      )}

      {!sinFuentes && filas.length > 0 && !conMedida && !simulando && (
        <div role="status" data-testid="sin-lecturas-en-banda" className="mt-2 rounded-lg border border-amber-400/30 bg-amber-500/10 p-3 text-[12px] text-white/70">
          Hay lecturas de otras frecuencias, pero ninguna cae en esta banda ({banda.etiqueta}). Elige otra banda.
        </div>
      )}

      {filas.length > 0 && (simulando || conMedida) && (
        <div className="mt-2">
          <div className="relative overflow-hidden rounded-lg border border-white/10 bg-black/40" data-testid="espectro-cascada" data-modo={modo} data-filas={filas.length} data-simulada={simulando ? "si" : "no"}>
            <canvas ref={canvas} role="img" aria-label={`Espectrograma de ${banda.etiqueta}${simulando ? " (SIMULACIÓN)" : ""}`} onClick={alPulsar} className="block h-40 w-full cursor-crosshair" style={{ imageRendering: "pixelated" }} />
            {simulando && <span className="pointer-events-none absolute right-2 top-2 rounded bg-rose-600/80 px-2 py-0.5 text-[11px] font-semibold text-white">SIMULACIÓN</span>}
          </div>
          <div className="mt-1 flex justify-between text-[11px] text-white/45"><span>{fMhz(banda.desdeKhz, 2)}</span><span>{fMhz((banda.desdeKhz + banda.hastaKhz) / 2, 2)}</span><span>{fMhz(banda.hastaKhz, 2)}</span></div>
          <div className="mt-1 flex items-center gap-2 text-[11px] text-white/45">
            <span>{fDbm(ESCALA.minDbm)}</span>
            <span className="h-2 flex-1 rounded" style={{ background: "linear-gradient(90deg, hsl(240 85% 25%), hsl(120 85% 40%), hsl(0 85% 55%))" }} />
            <span>{fDbm(ESCALA.maxDbm)}</span>
          </div>
          <ul data-testid="espectro-resumen" className="mt-2 space-y-0.5 text-[12px] text-white/65">
            <li>{filas.length} fila(s) · {matriz?.frecuenciasKhz.length ?? 0} casillas de {fMhz(banda.resolucionKhz, 3)}</li>
            {fuerteFinal && ultima && cascada && (
              <li>
                Lo más fuerte en la última lectura: {fMhz(cascada.frecuenciasKhz[fuerteFinal.i], 3)} a {fDbm(fuerteFinal.p)}
                {simulando ? " (SIMULADO)" : ` (visto por: ${ultima.fuente[fuerteFinal.i]})`}
              </li>
            )}
            {cascada && cascada.descartadas.length > 0 && <li>Descartadas: {cascada.descartadas.map((d) => `${d.cantidad} por «${d.motivo}»`).join("; ")}</li>}
          </ul>
          {detalle && <p data-testid="espectro-detalle" className="mt-1 rounded-md bg-white/5 px-2 py-1 text-[12px] text-white/80">{detalle}</p>}
        </div>
      )}
    </div>
  );
}
