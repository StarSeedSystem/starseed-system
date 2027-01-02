"use client";

// Las votaciones de un espacio: el widget que va en grupos, páginas, eventos y en /decisiones.
import { useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useIds, votacionesDe, votacionesMias } from "@/lib/democracia/datos";
import { PLANTILLAS, type Ambito } from "@/lib/democracia/votaciones";
import { CrearVotacion } from "./crear-votacion";
import { TarjetaVotacion } from "./tarjeta-votacion";
import { Aviso, Boton, Cargando, temaDe } from "./comun";

export function TableroVotaciones({ ambito, ambitoRef, titulo = "Votaciones", color, mias, className, columnas = true }: {
    ambito: Ambito; ambitoRef: string | null; titulo?: string; color?: string;
    /** Las de todos mis espacios, además de las de este ámbito al crear. */
    mias?: boolean; className?: string; columnas?: boolean;
}) {
    const { ids, error, recargar } = useIds(() => (mias ? votacionesMias(20) : votacionesDe(ambito, ambitoRef)), `${mias}:${ambito}:${ambitoRef}`);
    const [creando, setCreando] = useState<{ tema?: string } | null>(null);
    const [todas, setTodas] = useState(false);
    const temas = ambito === "event" ? ["musica", "evento", "reserva"] : ["musica", "politica", "educacion"];
    const visibles = todas ? ids : ids?.slice(0, 4);
    return (
        <section aria-label={titulo} className={cn("@container min-w-0 space-y-3", className)} style={{ ["--dem" as string]: color ?? "#34D399" }}>
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-semibold text-white">{titulo}</h2>
                {!error && <Boton tono="fuerte" icono={Plus} onClick={() => setCreando({})}>Abrir votación</Boton>}
            </div>
            {error ? <Aviso tono="error" alReintentar={() => void recargar()}>{error}</Aviso>
                : !ids ? <Cargando />
                : ids.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-white/15 p-4">
                        <p className="text-sm text-white/80">{mias ? "No tienes votaciones abiertas en tus espacios." : "Aquí aún no se ha votado nada. Empieza por una de estas:"}</p>
                        <div className="mt-3 flex flex-wrap gap-2">
                            {temas.map((t) => { const x = temaDe(t); return PLANTILLAS.some((p) => p.tema === t) && <Boton key={t} icono={x.icono} onClick={() => setCreando({ tema: t })}>{x.nombre}</Boton>; })}
                        </div>
                    </div>
                ) : (
                    <>
                        <div className={cn("grid items-start gap-3", columnas && ids.length > 1 && "@3xl:grid-cols-2")}>{visibles?.map((id) => <TarjetaVotacion key={id} id={id} />)}</div>
                        {ids.length > 4 && <Boton onClick={() => setTodas((x) => !x)}>{todas ? "Ver menos" : `Ver las ${ids.length}`}</Boton>}
                    </>
                )}
            {creando && <CrearVotacion abierto tema={creando.tema} ambito={ambito} ambitoRef={ambitoRef} alCerrar={() => setCreando(null)} alCrear={() => { toast.success("Votación abierta"); void recargar(); }} />}
        </section>
    );
}

/** El mismo tablero, para el panel personal. */
export function MisVotacionesWidget() {
    return <div className="h-full overflow-y-auto p-3"><TableroVotaciones ambito="global" ambitoRef={null} mias titulo="Mis votaciones" /></div>;
}
