"use client";
/** Diseños interiores del clima (EST1222B): cifra y paisaje. Datos reales, ya calculados por el widget. */
import * as React from "react";

export interface PropsDisenoClima {
  diseno: string;
  temp: number;
  nombre: string;
  cielo: string;
  max: number | null;
  min: number | null;
  aviso: string | null;
  /** Altura del Sol en grados, si se sabe. */
  altura: number | null;
  dias: { dia: string; max: number; min: number; lluvia: number | null }[];
  lugar: React.ReactNode;
  escena: (tam: number) => React.ReactNode;
  detalles: React.ReactNode;
  pie: React.ReactNode;
  ancho: number;
  alto: number;
  acento: string;
  acento2: string;
  k: number;
}

const COLINAS = ["M0 70C40 52 70 60 110 66S190 48 230 58 300 60 320 54V100H0Z", "M0 82C50 66 90 80 140 78S230 64 270 76 310 78 320 74V100H0Z", "M0 92C60 82 120 94 180 88S280 84 320 90V100H0Z"];

// Los cantos se funden con el material: el dibujo no enseña su recuadro dentro del widget.
const MASCARA = "linear-gradient(90deg, transparent, #000 14%, #000 88%, transparent)";

function Paisaje({ cielo, altura, acento, acento2 }: Pick<PropsDisenoClima, "cielo" | "altura" | "acento" | "acento2">) {
  const noche = cielo.startsWith("luna") || (altura !== null && altura < -4);
  const y = altura === null ? 34 : Math.max(16, Math.min(66, 62 - altura * 0.8));
  const cubierto = /nubes|lluvia|tormenta|nieve|niebla/.test(cielo);
  return (
    <>
      <svg aria-hidden className="absolute right-0 top-[2%] h-[62%] w-[48%]" viewBox="190 8 100 74" preserveAspectRatio="xMaxYMid meet">
        <circle cx="252" cy={y} r="22" fill={noche ? "#e8ecff" : acento} opacity=".16" />
        <circle cx="252" cy={y} r="13" fill={noche ? "#e8ecff" : acento} />
        {noche && <circle cx="257" cy={y - 3} r="11" fill="#0b1024" opacity=".85" />}
        {cubierto && <g fill="#fff" opacity=".6" transform="translate(18 6)"><path d="M196 44a9 9 0 0 1 9-9 13 13 0 0 1 25-2 10 10 0 0 1 14 11Z" /><path d="M238 26a7 7 0 0 1 7-7 10 10 0 0 1 19-1 8 8 0 0 1 10 8Z" opacity=".7" /></g>}
        {/lluvia|tormenta/.test(cielo) && <path d="M226 56l-4 10M238 56l-4 10M250 56l-4 10M260 56l-4 10" stroke={acento2} strokeWidth="1.8" strokeLinecap="round" />}
        {cielo === "nieve" && [224, 236, 248, 260].map((x, i) => <circle key={x} cx={x} cy={i % 2 ? 64 : 58} r="1.7" fill="#fff" />)}
      </svg>
      <svg aria-hidden className="absolute inset-x-0 bottom-0 h-[36%] w-full" viewBox="0 46 320 54" preserveAspectRatio="none" style={{ maskImage: MASCARA, WebkitMaskImage: MASCARA }}>
        {COLINAS.map((d, i) => <path key={i} d={d} fill={[acento2, acento, "#0a0f1d"][i]} opacity={[0.35, 0.4, 0.5][i]} />)}
        {cielo === "niebla" && <path d="M20 62H180M60 70H300M10 78H150" stroke="#fff" strokeOpacity=".5" strokeWidth="3" strokeLinecap="round" />}
      </svg>
    </>
  );
}

export function DisenoClima(p: PropsDisenoClima) {
  const { ancho, alto, k } = p;
  const maxmin = p.max !== null && p.min !== null ? `${p.max}° / ${p.min}°` : null;
  if (p.diseno === "paisaje") {
    const tam = Math.min(alto * 0.36, ancho * 0.24, 76) * k;
    return (
      <div className="relative h-full w-full overflow-hidden" style={{ borderRadius: "inherit" }} data-diseno="paisaje">
        <Paisaje cielo={p.cielo} altura={p.altura} acento={p.acento} acento2={p.acento2} />
        <div className="relative flex h-full flex-col items-start gap-0.5 p-2">
          <span className="font-semibold tabular-nums leading-none text-white" style={{ fontSize: tam, letterSpacing: "-0.03em" }}>{p.temp}°</span>
          <span className="text-[13px] font-medium text-white">{p.nombre}</span>
          {alto >= 100 && maxmin && <span className="text-[12px] tabular-nums text-white/75">{maxmin}</span>}
          {alto >= 140 && p.lugar}
          {p.aviso && alto >= 170 && <span className="text-[12px] text-white">{p.aviso}</span>}
        </div>
      </div>
    );
  }
  const fila = ancho >= alto * 1.4;
  const tam = Math.min(alto * (fila ? 0.62 : 0.4), ancho * (fila ? 0.27 : 0.5), 150) * k;
  return (
    <div className={`flex h-full w-full overflow-hidden p-1 ${fila ? "items-center gap-4" : "flex-col items-start justify-center gap-2"}`} data-diseno="cifra">
      <span className="shrink-0 font-bold tabular-nums text-white" style={{ fontSize: tam, lineHeight: 0.85, letterSpacing: "-0.055em" }}>{p.temp}°</span>
      <div className="flex min-w-0 flex-1 flex-col items-start justify-center gap-1" style={fila ? undefined : { flex: "0 1 auto" }}>
        <span className="flex items-center gap-1.5 text-[14px] font-semibold text-white">{alto >= 90 && p.escena(30)}{p.nombre}</span>
        {maxmin && <span className="text-[12.5px] tabular-nums text-white/75">{maxmin}</span>}
        {alto >= 110 && p.lugar}
        {alto >= 170 && ancho >= 230 && p.detalles}
        {alto >= 210 && p.dias.length > 0 && (
          <ul className="mt-1 flex gap-4">
            {p.dias.slice(0, Math.max(2, Math.floor(ancho / 95))).map((d) => (
              <li key={d.dia} className="text-[12px] text-white/70"><span className="block first-letter:uppercase">{new Date(`${d.dia}T12:00:00`).toLocaleDateString("es-ES", { weekday: "short" })}</span><span className="tabular-nums text-white">{Math.round(d.max)}°</span> {Math.round(d.min)}°</li>
            ))}
          </ul>
        )}
        {alto >= 240 && p.pie}
      </div>
    </div>
  );
}
