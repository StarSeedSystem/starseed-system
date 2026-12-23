"use client";

// Guardar en la Biblioteca y, si se quiere, vincularlo a uno o varios cerebros.

import { useEffect, useState } from "react";
import { Brain as IconoCerebro, Check, Loader2, Save } from "lucide-react";
import { AvisoSesion } from "@/components/auth/aviso-sesion";
import type { ArchivoEntrante } from "@/lib/abrir-con/entrada";
import { guardarEnBiblioteca, type ResultadoGuardar } from "@/lib/abrir-con/guardar";
import { useMyLibraryDestinations } from "@/lib/library/entity-library";
import { cn } from "@/lib/utils";
import { BOTON_PRINCIPAL, CAMPO } from "./estilo";

export function PanelGuardar({ archivo }: { archivo: ArchivoEntrante }) {
    const { destinations, loading } = useMyLibraryDestinations();
    const [clave, setClave] = useState("");
    const [folder, setFolder] = useState("");
    const [folders, setFolders] = useState<Array<{ id: string; name: string }>>([]);
    const [cerebros, setCerebros] = useState<Array<{ id: string; name: string }>>([]);
    const [elegidos, setElegidos] = useState<string[]>([]);
    const [guardando, setGuardando] = useState(false);
    const [r, setR] = useState<ResultadoGuardar | null>(null);
    const destino = destinations.find((d) => `${d.ref.kind}:${d.ref.id}` === clave) ?? destinations[0];
    const claveDestino = destino ? `${destino.ref.kind}:${destino.ref.id}` : "";

    useEffect(() => setR(null), [archivo.id]);
    useEffect(() => {
        let vivo = true;
        void import("@/lib/brains/brains").then((m) => m.listBrains()).then((b) => vivo && setCerebros(b.map(({ id, name }) => ({ id, name })))).catch(() => undefined);
        return () => {
            vivo = false;
        };
    }, []);
    useEffect(() => {
        let vivo = true;
        setFolder("");
        setFolders([]);
        if (!destino) return;
        void import("@/lib/library/entity-library").then((m) => m.listLibrary(destino.ref)).then((d) => vivo && setFolders(d.folders.map(({ id, name }) => ({ id, name })))).catch(() => undefined);
        return () => {
            vivo = false;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps -- `destino` cambia de objeto en cada carga; manda su clave
    }, [claveDestino]);

    if (!loading && !destino) return <AvisoSesion compacto texto="Inicia sesión para guardar en tu Biblioteca" detalle="El archivo sigue aquí mientras tanto." />;

    const guardar = async () => {
        if (!destino) return;
        setGuardando(true);
        try {
            setR(await guardarEnBiblioteca({ archivo: await archivo.archivo(), destino: destino.ref, folderId: folder || null, cerebros: elegidos }));
        } catch (e) {
            setR({ ok: false, motivo: e instanceof Error ? e.message : "No se pudo guardar." });
        } finally {
            setGuardando(false);
        }
    };

    return (
        <div className="flex flex-col gap-3 text-sm">
            <label className="flex flex-col gap-1 text-xs text-white/60">
                Biblioteca
                <select className={CAMPO} value={claveDestino} onChange={(e) => setClave(e.target.value)} disabled={loading}>
                    {destinations.map((d) => <option key={`${d.ref.kind}:${d.ref.id}`} value={`${d.ref.kind}:${d.ref.id}`}>{d.label}</option>)}
                </select>
            </label>
            {folders.length > 0 && (
                <label className="flex flex-col gap-1 text-xs text-white/60">
                    Carpeta
                    <select className={CAMPO} value={folder} onChange={(e) => setFolder(e.target.value)}>
                        <option value="">Sin carpeta</option>
                        {folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                    </select>
                </label>
            )}
            {cerebros.length > 0 && (
                <fieldset className="min-w-0">
                    <legend className="mb-1.5 flex items-center gap-1.5 text-xs text-white/60"><IconoCerebro className="h-3.5 w-3.5" aria-hidden /> Cerebro que lo usará (opcional)</legend>
                    <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">
                        {cerebros.map((c) => {
                            const si = elegidos.includes(c.id);
                            return (
                                <button key={c.id} type="button" aria-pressed={si} onClick={() => setElegidos((v) => (si ? v.filter((x) => x !== c.id) : [...v, c.id]))}
                                    className={cn("max-w-full cursor-pointer truncate rounded-full border px-3 py-1.5 text-xs transition-colors duration-200", si ? "border-[#39FF14]/50 bg-[#39FF14]/10 text-white" : "border-white/15 text-white/70 hover:border-white/35")}>
                                    {c.name}
                                </button>
                            );
                        })}
                    </div>
                </fieldset>
            )}
            <button type="button" className={BOTON_PRINCIPAL} onClick={() => void guardar()} disabled={guardando || loading}>
                {guardando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Save className="h-4 w-4" aria-hidden />} {guardando ? "Guardando…" : "Guardar en la Biblioteca"}
            </button>
            <p className="text-xs text-white/50">Se sube a tu cuenta (hasta 50 MB). No aparece en la red, pero quien tenga su enlace directo puede abrirlo.</p>
            {r && (
                <p role="status" className={cn("flex items-start gap-1.5 text-xs", r.ok ? "text-emerald-200" : "text-rose-200")}>
                    {r.ok && <Check className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />}
                    <span>{r.ok ? r.aviso ?? "Guardado en la Biblioteca." : r.motivo} {r.ok && <a href="/library" className="cursor-pointer underline">Abrir la Biblioteca</a>}</span>
                </p>
            )}
        </div>
    );
}
