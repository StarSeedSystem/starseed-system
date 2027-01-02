"use client";

// Panel «Comprimir varias imágenes» de /convertir: todo en el aparato, sin subir nada.
import { useState } from "react";
import { Download } from "lucide-react";

import { comprimirLote, describirLote, type ComprimirLoteOpts, type ResultadoLote } from "@/lib/files/comprimir-lote";
import { descargarBlob } from "@/lib/conversion/cliente";
import { humanFileSize } from "@/lib/files/os-files";

type Formato = NonNullable<ComprimirLoteOpts["formato"]>;

export function LoteImagenes() {
    const [archivos, setArchivos] = useState<File[]>([]);
    const [formato, setFormato] = useState<Formato>("auto");
    const [calidad, setCalidad] = useState(80);
    const [hechas, setHechas] = useState(0);
    const [ocupado, setOcupado] = useState(false);
    const [resultados, setResultados] = useState<ResultadoLote[]>([]);

    const memoria = typeof navigator === "undefined" ? undefined : (navigator as { deviceMemory?: number }).deviceMemory;
    const aviso = archivos.length ? describirLote(archivos, memoria) : null;

    const comprimir = async () => {
        setOcupado(true);
        setHechas(0);
        setResultados([]);
        setResultados(await comprimirLote(archivos, { formato, calidad: calidad / 100, onAvance: (a) => setHechas(a.hechas) }));
        setOcupado(false);
    };

    return (
        <section className="flex flex-col gap-3 rounded-3xl border border-white/10 bg-black/30 p-4 text-xs text-white/70" aria-label="Comprimir varias imágenes">
            <h2 className="text-sm font-medium text-white">Comprimir varias imágenes</h2>
            <input
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp"
                aria-label="Elegir imágenes para comprimir"
                disabled={ocupado}
                className="cursor-pointer"
                onChange={(e) => {
                    setArchivos(Array.from(e.target.files ?? []));
                    setResultados([]);
                }}
            />
            {aviso && (
                <>
                    <p className={aviso.cabe ? undefined : "text-amber-100"}>{aviso.texto}</p>
                    <label className="flex items-center gap-3">
                        Formato
                        <select value={formato} disabled={ocupado} onChange={(e) => setFormato(e.target.value as Formato)} className="cursor-pointer rounded-xl bg-white/10 px-2 py-1 text-white">
                            <option value="auto">Automático</option>
                            <option value="webp">WebP</option>
                            <option value="jpeg">JPEG</option>
                            <option value="png">PNG</option>
                        </select>
                    </label>
                    {formato !== "png" && (
                        <label className="flex items-center gap-3">
                            Calidad
                            <input type="range" min={30} max={100} value={calidad} disabled={ocupado} onChange={(e) => setCalidad(Number(e.target.value))} className="flex-1 cursor-pointer accent-[#7FB8FF]" />
                            <span className="w-8 text-right tabular-nums">{calidad}</span>
                        </label>
                    )}
                    <button type="button" disabled={ocupado || !aviso.cabe} onClick={() => void comprimir()} className="h-11 cursor-pointer rounded-2xl bg-gradient-to-r from-[#7FB8FF] to-[#c9a6ff] text-sm font-medium text-black disabled:opacity-40">
                        {ocupado ? `Comprimiendo… ${hechas} de ${archivos.length}` : "Comprimir"}
                    </button>
                </>
            )}
            <ul className="flex flex-col gap-1.5" aria-live="polite">
                {resultados.map((r, i) => (
                    <li key={i} className="flex items-center justify-between gap-2">
                        <span className="min-w-0 truncate">
                            {r.resultado.name} · {humanFileSize(r.resultado.size)} · {r.ahorroBytes ? `ahorra ${r.ahorroPct} %` : "se queda el original"}
                        </span>
                        <button type="button" aria-label={`Descargar ${r.resultado.name}`} onClick={() => descargarBlob(r.resultado, r.resultado.name)} className="cursor-pointer rounded-xl bg-white/10 p-2 text-white hover:bg-white/15">
                            <Download className="h-3.5 w-3.5" />
                        </button>
                    </li>
                ))}
            </ul>
        </section>
    );
}
