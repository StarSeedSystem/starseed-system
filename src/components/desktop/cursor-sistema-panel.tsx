"use client";

// ════════════════════════════════════════════════════════════════
// StarSeed OS — «En todo tu aparato» (CUR1221D)
// ----------------------------------------------------------------
// Opcional: descarga el cursor StarSeed como tema del sistema para
// Windows, macOS o Linux, con su instalador y los pasos en LEEME.txt.
// El paquete se dibuja aquí mismo, en el navegador; no sale nada a la red.
// ════════════════════════════════════════════════════════════════

import { useEffect, useState } from "react";
import { Download, Loader2, MonitorSmartphone } from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import {
    armarPaquete, rasterizarEnNavegador, sistemaDe, type Rasterizador, type SistemaOperativo,
} from "@/lib/desktop/cursores/sistema/paquete";

const SISTEMAS: { id: SistemaOperativo; nombre: string; como: string }[] = [
    { id: "windows", nombre: "Windows", como: "Clic derecho en instalar.inf › Instalar, y elige el esquema «StarSeed» en Punteros." },
    { id: "macos", nombre: "macOS", como: "Se aplica con Mousecape (gratis): doble clic en StarSeed.cape y Aplicar." },
    { id: "linux", nombre: "Linux", como: "sh instalar.sh: queda para tu usuario y se activa en GNOME y KDE." },
];

function descargarBytes(bytes: Uint8Array, nombre: string): void {
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/zip" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = nombre;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function CursorSistemaPanel({ rasterizar = rasterizarEnNavegador }: { rasterizar?: Rasterizador }) {
    const [propio, setPropio] = useState<SistemaOperativo | null>(null);
    const [armando, setArmando] = useState<SistemaOperativo | null>(null);

    useEffect(() => { setPropio(sistemaDe(navigator.userAgent)); }, []);

    const orden = propio ? [...SISTEMAS].sort((a, b) => Number(b.id === propio) - Number(a.id === propio)) : SISTEMAS;

    const bajar = async (so: SistemaOperativo) => {
        setArmando(so);
        try {
            const { nombre, bytes } = await armarPaquete(so, rasterizar);
            descargarBytes(bytes, nombre);
            toast.success("Paquete listo", { description: "Los pasos para instalarlo vienen en LEEME.txt." });
        } catch (e) {
            toast.error("No se pudo armar el paquete", { description: e instanceof Error ? e.message : String(e) });
        } finally {
            setArmando(null);
        }
    };

    return (
        <section className="space-y-2 rounded-2xl border border-white/10 bg-white/[0.04] p-3" aria-label="Cursor StarSeed en todo tu aparato">
            <h4 className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[0.18em] text-muted-foreground">
                <MonitorSmartphone className="size-3.5" /> En todo tu aparato (opcional)
            </h4>
            <p className="text-[12px] leading-snug text-muted-foreground">
                Fuera de StarSeed el cursor no puede ser el vivo, pero sí el mismo ojo: flecha, texto, enlace, ayuda, precisión,
                «no disponible», y ocupado o trabajando con el ojo que parpadea. Se instala y se quita como cualquier tema del sistema.
            </p>
            <div className="grid gap-2 sm:grid-cols-3">
                {orden.map((s) => (
                    <button key={s.id} type="button" disabled={armando !== null} onClick={() => void bajar(s.id)}
                        aria-label={`Descargar para ${s.nombre}`}
                        className={cn("flex flex-col items-start gap-1 rounded-2xl border p-2.5 text-left transition-all disabled:opacity-60",
                            s.id === propio ? "border-sky-400/50 bg-sky-400/10" : "border-white/10 bg-white/[0.04] hover:bg-white/[0.08]")}>
                        <span className="flex items-center gap-1.5 text-[12px] font-bold">
                            {armando === s.id ? <Loader2 className="size-3.5 animate-spin" /> : <Download className="size-3.5" />}
                            {s.nombre}{s.id === propio ? " · este aparato" : ""}
                        </span>
                        <span className="text-[11px] leading-snug text-muted-foreground">{s.como}</span>
                    </button>
                ))}
            </div>
        </section>
    );
}
