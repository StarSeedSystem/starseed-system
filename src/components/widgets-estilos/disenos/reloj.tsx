"use client";
/** Diseños interiores del reloj (EST1222B). Reciben la hora ya calculada; aquí solo se pinta. */
import * as React from "react";
import { horaEnPalabras } from "@/lib/widgets/estilos/hora-palabras";

export interface PropsDisenoReloj {
  diseno: string;
  t: { h: number; m: number; s: number; hhmm: string; fecha: string };
  luna: { nombre: string; iluminada: number };
  ancho: number;
  alto: number;
  acento: string;
  acento2: string;
  /** Escala de letra del aparato. */
  k: number;
  /** Segundos en vivo. */
  vivo: boolean;
  zonas?: React.ReactNode;
}

const CIFRAS: Record<string, string[]> = {
  "0": ["111", "101", "101", "101", "111"], "1": ["010", "110", "010", "010", "111"],
  "2": ["111", "001", "111", "100", "111"], "3": ["111", "001", "111", "001", "111"],
  "4": ["101", "101", "111", "001", "001"], "5": ["111", "100", "111", "001", "111"],
  "6": ["111", "100", "111", "101", "111"], "7": ["111", "001", "010", "010", "010"],
  "8": ["111", "101", "111", "101", "111"], "9": ["111", "101", "111", "001", "111"],
  ":": ["0", "1", "0", "1", "0"],
};

function Fecha({ children, tam }: { children: string; tam: number }) {
  return <p className="max-w-full truncate font-medium text-white/80 first-letter:uppercase" style={{ fontSize: tam }}>{children}</p>;
}

function Esfera({ t, lado, acento, vivo }: { t: PropsDisenoReloj["t"]; lado: number; acento: string; vivo: boolean }) {
  const m = t.m + t.s / 60, h = (t.h % 12) + m / 60;
  const numeros = lado >= 120;
  return (
    <svg width={lado} height={lado} viewBox="-100 -100 200 200" aria-hidden>
      <circle r="96" fill="none" stroke="rgba(255,255,255,.28)" strokeWidth="1.5" />
      {Array.from({ length: 60 }, (_, i) => (
        <line key={i} y1={-91} y2={i % 5 ? -87 : -81} transform={`rotate(${i * 6})`} stroke="#fff" strokeOpacity={i % 5 ? 0.35 : 0.9} strokeWidth={i % 5 ? 1 : 2.4} strokeLinecap="round" />
      ))}
      {numeros && [12, 3, 6, 9].map((n) => {
        const a = (n * 30 * Math.PI) / 180;
        return <text key={n} x={Math.sin(a) * 64} y={-Math.cos(a) * 64} fill="#fff" fontSize="21" textAnchor="middle" dominantBaseline="central">{n}</text>;
      })}
      <g strokeLinecap="round" stroke="#fff">
        <line y1="12" y2="-46" strokeWidth="6.5" transform={`rotate(${h * 30})`} />
        <line y1="14" y2="-72" strokeWidth="4" transform={`rotate(${m * 6})`} />
        {vivo && <line y1="20" y2="-78" strokeWidth="1.6" stroke={acento} transform={`rotate(${t.s * 6})`} />}
      </g>
      <circle r="5" fill={acento} />
    </svg>
  );
}

function Bloques({ texto, ancho, acento }: { texto: string; ancho: number; acento: string }) {
  let x = 0;
  const puntos: React.ReactElement[] = [];
  for (const [c, letra] of [...texto].entries()) {
    const filas = CIFRAS[letra] ?? CIFRAS["0"];
    filas.forEach((f, y) => [...f].forEach((v, i) => {
      if (letra === ":" && v === "0") return;
      puntos.push(<rect key={`${c}-${y}-${i}`} x={x + i + 0.07} y={y + 0.07} width={0.86} height={0.86} rx={0.14} fill={v === "1" ? acento : "#fff"} fillOpacity={v === "1" ? 1 : 0.09} />);
    }));
    x += filas[0].length + (letra === ":" || [...texto][c + 1] === ":" ? 0.5 : 1);
  }
  const total = x - 1;
  return <svg width={ancho} height={(ancho * 5) / total} viewBox={`0 0 ${total} 5`} aria-hidden>{puntos}</svg>;
}

function Orbitas({ t, lado, acento, acento2, vivo, k }: { t: PropsDisenoReloj["t"]; lado: number; acento: string; acento2: string; vivo: boolean; k: number }) {
  const aros = [
    { r: 90, f: ((t.h % 12) + t.m / 60) / 12, c: acento, g: 9 },
    { r: 73, f: (t.m + t.s / 60) / 60, c: acento2, g: 7 },
    ...(vivo ? [{ r: 59, f: t.s / 60, c: "#ffffff", g: 3.5 }] : []),
  ];
  return (
    <div className="relative grid place-items-center" style={{ width: lado, height: lado }}>
      <svg className="absolute inset-0" width={lado} height={lado} viewBox="-100 -100 200 200" aria-hidden>
        {aros.map(({ r, f, c, g }) => {
          const largo = 2 * Math.PI * r, a = f * 2 * Math.PI;
          return (
            <g key={r}>
              <circle r={r} fill="none" stroke="#fff" strokeOpacity=".13" strokeWidth={g} />
              <circle r={r} fill="none" stroke={c} strokeWidth={g} strokeLinecap="round" strokeDasharray={`${f * largo} ${largo}`} transform="rotate(-90)" />
              <circle cx={Math.sin(a) * r} cy={-Math.cos(a) * r} r={g * 0.75} fill="#fff" />
            </g>
          );
        })}
      </svg>
      <span className="relative tabular-nums text-white" style={{ fontSize: lado * 0.2 * k, lineHeight: 1, fontWeight: 500 }}>{t.hhmm}</span>
    </div>
  );
}

export function DisenoReloj({ diseno, t, luna, ancho, alto, acento, acento2, k, vivo, zonas }: PropsDisenoReloj) {
  const fila = ancho > alto * 1.7 && alto < 190;
  const conFecha = alto >= 96 || fila;
  const menor = Math.max(11.5, Math.min(15, ancho * 0.05)) * k;
  const pie = conFecha && (
    <div className={`flex min-w-0 max-w-full flex-col gap-0.5 ${fila ? "items-start" : "items-center text-center"}`}>
      <Fecha tam={menor}>{t.fecha}</Fecha>
      {alto >= 180 && <p className="max-w-full truncate text-white/65" style={{ fontSize: menor * 0.9 }}>{luna.nombre} · {Math.round(luna.iluminada * 100)} %</p>}
      {alto >= 220 && zonas}
    </div>
  );
  const caja = `flex h-full w-full items-center justify-center overflow-hidden ${fila ? "flex-row gap-5" : "flex-col gap-2"}`;

  if (diseno === "palabras") {
    const p = horaEnPalabras(t.h, t.m);
    const tam = Math.min((ancho - 16) / 5.6, (alto - 24) / (conFecha && !fila ? 4.6 : 3.3), 68) * k;
    return (
      <div className="flex h-full w-full flex-col items-start justify-center overflow-hidden px-2" data-diseno="palabras">
        <p className="text-white" style={{ fontSize: tam, lineHeight: 1.02, letterSpacing: "-0.02em" }}>
          <span className="block font-light text-white/70" style={{ fontSize: tam * 0.52 }}>{p.inicio}</span>
          <span className="block font-semibold" style={{ color: acento }}>{p.hora}</span>
          <span className="block font-light">{p.tramo}</span>
        </p>
        {conFecha && <div className="mt-2 min-w-0 max-w-full"><Fecha tam={menor}>{alto >= 150 ? `${p.momento} · ${t.fecha}` : t.fecha}</Fecha></div>}
      </div>
    );
  }
  if (diseno === "agujas" || diseno === "orbitas") {
    const lado = Math.max(44, Math.min(fila ? ancho * 0.5 : ancho, alto - (conFecha && !fila ? menor * (alto >= 180 ? 3.4 : 2) + 10 : 0)));
    return (
      <div className={caja} data-diseno={diseno}>
        {diseno === "agujas" ? <Esfera t={t} lado={lado} acento={acento} vivo={vivo} /> : <Orbitas t={t} lado={lado} acento={acento} acento2={acento2} vivo={vivo} k={k} />}
        {pie}
      </div>
    );
  }
  if (diseno === "bloques") {
    const an = Math.min(fila ? ancho * 0.6 : ancho - 12, (alto - (conFecha && !fila ? menor * 3.4 : 8)) * 3.1);
    return <div className={caja} data-diseno="bloques"><Bloques texto={t.hhmm.replace(/[^0-9:]/g, "")} ancho={Math.max(48, an)} acento={acento} />{pie}</div>;
  }
  // «gigante»
  const tam = Math.min((fila ? ancho * 0.62 : ancho - 8) / 2.75, alto * (conFecha && !fila ? 0.58 : 0.86)) * Math.min(1, k);
  return (
    <div className={caja} data-diseno="gigante">
      <span className="tabular-nums text-white" style={{ fontSize: tam, lineHeight: 0.92, fontWeight: 700, letterSpacing: "-0.045em" }}>{t.hhmm}</span>
      {pie}
    </div>
  );
}
