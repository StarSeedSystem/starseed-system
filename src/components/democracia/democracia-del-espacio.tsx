"use client";

// Lo democrático de un grupo, página o evento en su inicio: votaciones, asambleas y recursos.
import { AsambleasDe } from "./asambleas";
import { RecursosPanel } from "./recursos-panel";
import { TableroVotaciones } from "./tablero-votaciones";

export function DemocraciaDelEspacio({ ambito, slug, accent }: { ambito: "group" | "page" | "event"; slug: string; accent: string }) {
    return (
        <div className="space-y-8 px-4 sm:px-0">
            <TableroVotaciones ambito={ambito} ambitoRef={slug} color={accent} />
            <AsambleasDe siempre puedeConvocar titulo="Asambleas" ambito={ambito} ambitoRef={slug} />
            <RecursosPanel ambito={ambito} ambitoRef={slug} color={accent} />
        </div>
    );
}
