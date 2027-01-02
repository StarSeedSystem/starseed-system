"use client";

/** Lo que pasa entre personas en una petición del Hub: hacerla visible, avisar de que se terminó y confirmar la ayuda. */
import { useState } from "react";
import { CheckCircle2, Clock, Eye, Lock, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { EstadoAyuda, EstadoRed, SolicitudRed } from "@/lib/hub/red-ayudas";

const ESTADO_AYUDA: Record<EstadoAyuda, string> = { apuntada: "Ayudando", terminada: "Dice que terminó", confirmada: "Confirmada" };
const BOTON = "min-h-[40px] cursor-pointer text-xs font-bold";

export interface AyudasSolicitudProps {
    estadoRed: EstadoRed["estado"];
    enRed: SolicitudRed | null;
    mia: boolean;
    /** La persona ya la marcó como terminada en su lado. */
    terminada: boolean;
    semillas: number;
    onPublicar: () => Promise<void>;
    onCerrar: () => Promise<void>;
    onAvisar: () => Promise<void>;
    onConfirmar: (ayudaId: string, si: boolean) => Promise<void>;
}

export function AyudasSolicitud({ estadoRed, enRed, mia, terminada, semillas, onPublicar, onCerrar, onAvisar, onConfirmar }: AyudasSolicitudProps) {
    const [ocupado, setOcupado] = useState(false);
    const hacer = (f: () => Promise<void>) => async () => {
        setOcupado(true);
        try { await f(); } finally { setOcupado(false); }
    };
    if (estadoRed === "cargando") return null;
    const caja = "flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-black/20 p-4 text-sm";

    if (mia && !enRed?.abierta) {
        return (
            <div className="space-y-2">
                <div className={caja}>
                    <span className="flex items-center gap-2 text-muted-foreground"><Lock className="h-4 w-4 shrink-0" aria-hidden /> {enRed ? "Cerrada: ya no la ven personas nuevas." : "Solo la ves tú."}</span>
                    {estadoRed === "lista" && (
                        <Button size="sm" className={BOTON} disabled={ocupado} onClick={hacer(onPublicar)}>
                            <Eye className="mr-1.5 h-4 w-4" aria-hidden /> {enRed ? "Volver a abrirla" : "Hacerla visible para los demás"}
                        </Button>
                    )}
                </div>
                {enRed && enRed.ayudas.length > 0 && <Ayudas enRed={enRed} semillas={semillas} ocupado={ocupado} hacer={hacer} onConfirmar={onConfirmar} />}
            </div>
        );
    }
    if (!enRed) return null;

    if (mia) {
        return (
            <div className="space-y-2">
                <div className={caja}>
                    <span className="flex items-center gap-2 text-muted-foreground"><Eye className="h-4 w-4 shrink-0" aria-hidden /> Visible para los demás, publicada como «{enRed.firma}».</span>
                    <Button size="sm" variant="outline" className={BOTON} disabled={ocupado} onClick={hacer(onCerrar)}>Cerrar petición</Button>
                </div>
                {enRed.ayudas.length > 0 && <Ayudas enRed={enRed} semillas={semillas} ocupado={ocupado} hacer={hacer} onConfirmar={onConfirmar} />}
            </div>
        );
    }

    return (
        <div className={caja}>
            <span className="text-muted-foreground">
                Publicada por «{enRed.firma}» · {enRed.personas === 1 ? "1 persona ayudando" : `${enRed.personas} personas ayudando`}
            </span>
            {enRed.miAyuda === "confirmada" ? (
                <span className="flex items-center gap-1.5 font-semibold text-emerald-300"><CheckCircle2 className="h-4 w-4" aria-hidden /> Tu ayuda está confirmada</span>
            ) : enRed.miAyuda === "terminada" ? (
                <span className="flex items-center gap-1.5 text-amber-200"><Clock className="h-4 w-4" aria-hidden /> Falta que confirme tu ayuda</span>
            ) : terminada ? (
                <span className="flex flex-wrap items-center gap-3">
                    <span className="text-amber-200">Quien la publicó aún no la da por terminada</span>
                    <Button size="sm" className={BOTON} disabled={ocupado} onClick={hacer(onAvisar)}>Avisar de que terminé</Button>
                </span>
            ) : null}
        </div>
    );
}

function Ayudas({ enRed, semillas, ocupado, hacer, onConfirmar }: {
    enRed: SolicitudRed; semillas: number; ocupado: boolean;
    hacer: (f: () => Promise<void>) => () => Promise<void>; onConfirmar: AyudasSolicitudProps["onConfirmar"];
}) {
    return (
        <div className="space-y-3 rounded-2xl border border-white/10 bg-black/20 p-4">
            <p className="text-xs text-muted-foreground">Al confirmar una ayuda, esa persona gana {semillas.toLocaleString("es")} Semillas. No se puede deshacer.</p>
            <ul className="space-y-2">
                {enRed.ayudas.map((a) => (
                    <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                        <span className="min-w-0 break-words"><b>{a.firma}</b>{a.papel ? ` · ${a.papel}` : ""} <span className="text-muted-foreground">({ESTADO_AYUDA[a.estado]})</span></span>
                        {a.estado === "terminada" && (
                            <span className="flex flex-wrap gap-2">
                                <Button size="sm" className={BOTON} disabled={ocupado} onClick={hacer(() => onConfirmar(a.id, true))} aria-label={`Confirmar la ayuda de ${a.firma}`}>
                                    <CheckCircle2 className="mr-1.5 h-4 w-4" aria-hidden /> Confirmar ayuda
                                </Button>
                                <Button size="sm" variant="outline" className={BOTON} disabled={ocupado} onClick={hacer(() => onConfirmar(a.id, false))} aria-label={`La ayuda de ${a.firma} aún no está terminada`}>
                                    <Undo2 className="mr-1.5 h-4 w-4" aria-hidden /> Aún no
                                </Button>
                            </span>
                        )}
                    </li>
                ))}
            </ul>
        </div>
    );
}
