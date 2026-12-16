"use client";

import { FilaLlamable } from "@/lib/llamadas/neuronas-llamables";

interface Props {
  filas: FilaLlamable[];
  onLlamar: (id: string, tipo: "audio" | "video" | "pantalla") => void;
  cargando?: boolean;
}

const medioEtiqueta: Record<string, string> = {
  "enlace-local": "Enlace directo",
  bluetooth: "Bluetooth",
  internet: "Internet",
};

export function ListaNeuronasLlamables({ filas, onLlamar, cargando }: Props) {
  if (cargando) {
    return <p className="text-[13px] text-white/60">Buscando tus neuronas…</p>;
  }

  if (filas.length === 0) {
    return <p className="text-[13px] text-white/60">Aún no hay otras neuronas vinculadas.</p>;
  }

  return (
    <ul aria-label="Mis neuronas" className="space-y-1.5">
      {filas.map((fila) => (
        <li
          key={fila.id}
          className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2"
        >
          <span className="min-w-0 flex-1 truncate text-[14px]">{fila.nombre}</span>
          {fila.mejorMedio && (
            <span className="text-[11px] text-white/50">{medioEtiqueta[fila.mejorMedio]}</span>
          )}
          {(!fila.puedeLlamar || fila.tipos.length === 0) && (
            <span className="text-[11px] text-white/50">{fila.motivo}</span>
          )}
          {fila.tipos.map((tipo) => (
            <button
              key={tipo}
              type="button"
              disabled={!fila.puedeLlamar || !fila.tipos.includes(tipo)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-violet-300/30 bg-violet-400/15 px-3 py-1.5 text-[13px] text-violet-50 transition-colors duration-200 hover:bg-violet-400/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300/80 disabled:cursor-not-allowed disabled:opacity-40"
              aria-label={`Llamar por ${tipo === "audio" ? "voz" : tipo === "video" ? "vídeo" : "pantalla"} a ${fila.nombre}`}
              onClick={() => onLlamar(fila.id, tipo)}
            >
              {tipo === "audio" ? "Voz" : tipo === "video" ? "Vídeo" : "Pantalla"}
            </button>
          ))}
        </li>
      ))}
    </ul>
  );
}