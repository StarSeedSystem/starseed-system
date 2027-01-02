"use client";

// Votación de una publicación: se elige forma de votar y nivel aquí, y se abre al publicar.
import { useState } from "react";
import { Pencil, Vote } from "lucide-react";
import { Boton, Casilla } from "@/components/democracia/comun";
import { CrearVotacion } from "@/components/democracia/crear-votacion";
import { nivelDe, nivelesPara, tipoDe } from "@/lib/democracia/votaciones";
import { ambitoDeDestinos, type VotingConfig } from "@/lib/publish/publish";

export function ConfigVotacion({ voting, onVoting, destinos, titulo, opciones, encuesta }: {
    voting: VotingConfig; onVoting: (v: VotingConfig) => void;
    destinos: { kind: string; id: string }[]; titulo: string; opciones: string[]; encuesta: boolean;
}) {
    const [abierto, setAbierto] = useState(false);
    const { ambito, ref } = ambitoDeDestinos(destinos);
    const b = voting.borrador;
    const noVale = !!b && !nivelesPara(ambito, b.tipo).includes(b.nivel);
    return (
        <section aria-label="Votación" className="space-y-3 rounded-xl border border-white/10 bg-white/[0.02] p-4">
            <p className="flex items-center gap-2 text-sm font-medium text-amber-50"><Vote className="h-4 w-4 text-amber-300" aria-hidden />Votación</p>
            <Casilla
                rotulo={encuesta ? "Elegir cómo se vota la encuesta" : "Quien lea esto puede votar"}
                marcada={voting.enabled}
                alCambiar={(enabled) => { onVoting({ ...voting, enabled }); if (enabled && !b) setAbierto(true); }}
            />
            {!voting.enabled && encuesta && <p className="text-xs text-white/65">Sin tocar nada, cada cuenta elige una opción y puede cambiarla.</p>}
            {voting.enabled && (b ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white/[0.05] p-3">
                    <div className="min-w-0">
                        <p className="break-words text-sm font-medium text-white">{b.titulo}</p>
                        <p className="text-xs text-white/70">{tipoDe(b.tipo).nombre} · {nivelDe(b.nivel).nombre}. {nivelDe(b.nivel).garantias.join(". ")}.</p>
                        {noVale && <p role="alert" className="mt-1 text-xs text-amber-200">Ese nivel no vale para el destino elegido. Configúrala otra vez.</p>}
                    </div>
                    <Boton icono={Pencil} onClick={() => setAbierto(true)}>Cambiar</Boton>
                </div>
            ) : <Boton icono={Pencil} onClick={() => setAbierto(true)}>Elegir cómo se vota</Boton>)}
            {voting.enabled && <p className="text-xs text-white/65">{ambito === "global" ? "Vota cualquier cuenta de la red." : "La votación vive en el espacio donde publicas."} Se abre al publicar.</p>}
            {abierto && <CrearVotacion abierto ambito={ambito} ambitoRef={ref} inicio={{ titulo: b?.titulo || titulo, opciones: b?.opciones?.map((o) => o.texto) ?? opciones }} alCerrar={() => setAbierto(false)} alPreparar={(borrador) => onVoting({ ...voting, enabled: true, borrador })} />}
        </section>
    );
}
