"use client";

// Convocar una asamblea presencial, por videollamada o ambas. Avisa sola a las personas afectadas.
import { useState } from "react";
import { MapPin, Plus, Users, Video, X } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { convocarAsamblea, type NuevaAsamblea } from "@/lib/democracia/datos";
import { plural, type Ambito } from "@/lib/democracia/votaciones";
import { Area, Boton, Campo, Casilla, Entrada, Selector } from "./comun";
import { paraInput } from "./crear-votacion";

function manana19() {
    const d = new Date();
    d.setDate(d.getDate() + 3);
    d.setHours(19, 0, 0, 0);
    return paraInput(d);
}

export function ConvocarAsamblea({ abierto, alCerrar, alConvocar, origen, titulo: inicial = "" }: {
    abierto: boolean; alCerrar: () => void; alConvocar?: (id: string) => void;
    /** De dónde sale: una propuesta, una votación o un espacio. */
    origen: { proposal_id?: string; votacion_id?: string; ambito?: Ambito; ambito_ref?: string | null }; titulo?: string;
}) {
    const [titulo, setTitulo] = useState(inicial.slice(0, 200));
    const [motivo, setMotivo] = useState("");
    const [empieza, setEmpieza] = useState(manana19);
    const [horas, setHoras] = useState("2");
    const [presencial, setPresencial] = useState(true);
    const [video, setVideo] = useState(true);
    const [lugar, setLugar] = useState("");
    const [mapa, setMapa] = useState("");
    const [aforo, setAforo] = useState("");
    const [enlace, setEnlace] = useState("");
    const [puntos, setPuntos] = useState<string[]>([""]);
    const [ocupado, setOcupado] = useState(false);
    const inicio = new Date(empieza);
    const falta = !titulo.trim() ? "Pon un título." : !empieza || inicio.getTime() <= Date.now() ? "Elige una fecha futura." : !presencial && !video ? "Elige presencial, videollamada o ambas." : presencial && !lugar.trim() ? "Escribe el lugar." : null;

    const convocar = async () => {
        setOcupado(true);
        const p: NuevaAsamblea = {
            ...origen, titulo: titulo.trim(), motivo: motivo.trim() || undefined, empieza: inicio.toISOString(), termina: new Date(inicio.getTime() + Number(horas) * 3_600_000).toISOString(),
            presencial, video, lugar: presencial ? lugar.trim() : undefined, mapa: presencial ? mapa.trim() || undefined : undefined, aforo: presencial && Number(aforo) > 0 ? Number(aforo) : undefined,
            enlace_video: video ? enlace.trim() || undefined : undefined, orden_dia: puntos.map((x) => x.trim()).filter(Boolean),
        };
        const r = await convocarAsamblea(p);
        setOcupado(false);
        if (r.error || !r.dato) { toast.error(r.error ?? "No se pudo convocar."); return; }
        toast.success(r.dato.avisadas ? `Asamblea convocada. ${plural(r.dato.avisadas, "persona avisada", "personas avisadas")}.` : "Asamblea convocada.");
        alConvocar?.(r.dato.id);
        alCerrar();
    };
    return (
        <Dialog open={abierto} onOpenChange={(o) => !o && alCerrar()}>
            {/* Sin seleccionar el título al abrir: la barra de texto seleccionado taparía el formulario. */}
            <DialogContent onOpenAutoFocus={(e) => { e.preventDefault(); (e.currentTarget as HTMLElement).focus(); }} className="max-w-xl">
                <DialogHeader>
                    <DialogTitle>Convocar asamblea</DialogTitle>
                    <DialogDescription>Las personas afectadas reciben el aviso y pueden responder, añadirla a su calendario o asistir por videollamada.</DialogDescription>
                </DialogHeader>
                <form className="-mx-1 mt-4 min-h-0 flex-1 space-y-4 overflow-y-auto px-1 pb-1" onSubmit={(e) => { e.preventDefault(); if (!falta) void convocar(); }}>
                    <Campo rotulo="Título"><Entrada value={titulo} maxLength={200} onChange={(e) => setTitulo(e.target.value)} /></Campo>
                    <div className="grid grid-cols-[1fr_7rem] gap-3">
                        <Campo rotulo="Empieza"><Entrada type="datetime-local" value={empieza} onChange={(e) => setEmpieza(e.target.value)} /></Campo>
                        <Campo rotulo="Dura"><Selector value={horas} onChange={(e) => setHoras(e.target.value)}>{[["1", "1 hora"], ["2", "2 horas"], ["3", "3 horas"], ["5", "5 horas"]].map(([v, t]) => <option key={v} value={v}>{t}</option>)}</Selector></Campo>
                    </div>
                    <div className="grid gap-1 sm:grid-cols-2">
                        <Casilla rotulo="Presencial" marcada={presencial} alCambiar={setPresencial} />
                        <Casilla rotulo="Por videollamada" marcada={video} alCambiar={setVideo} />
                    </div>
                    {presencial && (
                        <div className="space-y-3 rounded-xl bg-white/[0.04] p-3">
                            <p className="flex items-center gap-2 text-sm font-medium"><MapPin className="h-4 w-4 text-[#34D399]" aria-hidden />Lugar</p>
                            <Campo rotulo="Dónde"><Entrada value={lugar} maxLength={300} placeholder="Sala grande del centro social" onChange={(e) => setLugar(e.target.value)} /></Campo>
                            <div className="grid gap-3 sm:grid-cols-[1fr_7rem]">
                                <Campo rotulo="Enlace al mapa (opcional)"><Entrada type="url" pattern="https://.*" placeholder="https://" value={mapa} onChange={(e) => setMapa(e.target.value)} /></Campo>
                                <Campo rotulo="Aforo"><Entrada type="number" min={1} placeholder="Libre" value={aforo} onChange={(e) => setAforo(e.target.value)} /></Campo>
                            </div>
                        </div>
                    )}
                    {video && (
                        <div className="rounded-xl bg-white/[0.04] p-3">
                            <p className="mb-2 flex items-center gap-2 text-sm font-medium"><Video className="h-4 w-4 text-[#5BB0FF]" aria-hidden />Videollamada</p>
                            <Campo rotulo="Enlace externo (opcional)" ayuda="Sin enlace, abres una llamada de StarSeed al empezar. Admite 8 personas: si esperas más, pega aquí el enlace de otra sala."><Entrada type="url" pattern="https://.*" placeholder="https://" value={enlace} onChange={(e) => setEnlace(e.target.value)} /></Campo>
                        </div>
                    )}
                    <Campo rotulo="Motivo (opcional)"><Area rows={2} maxLength={4000} value={motivo} onChange={(e) => setMotivo(e.target.value)} /></Campo>
                    <fieldset className="space-y-2">
                        <legend className="mb-1.5 text-[13px] font-medium text-white/85">Orden del día</legend>
                        {puntos.map((t, i) => (
                            <div key={i} className="flex items-center gap-2">
                                <span className="w-5 shrink-0 text-center text-sm tabular-nums text-white/60">{i + 1}</span>
                                <Entrada aria-label={`Punto ${i + 1}`} value={t} maxLength={300} onChange={(e) => setPuntos((s) => s.map((x, j) => (j === i ? e.target.value : x)))} />
                                {puntos.length > 1 && <Boton tono="texto" icono={X} aria-label={`Quitar punto ${i + 1}`} onClick={() => setPuntos((s) => s.filter((_, j) => j !== i))} />}
                            </div>
                        ))}
                        {puntos.length < 40 && <Boton icono={Plus} onClick={() => setPuntos((s) => [...s, ""])}>Añadir punto</Boton>}
                    </fieldset>
                    <div className="flex flex-wrap items-center justify-end gap-3">
                        {falta && <span className="text-xs text-white/65">{falta}</span>}
                        <Boton type="submit" tono="fuerte" icono={Users} ocupado={ocupado} disabled={!!falta}>Convocar y avisar</Boton>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    );
}
