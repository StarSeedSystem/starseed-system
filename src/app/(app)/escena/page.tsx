"use client";

/**
 * /escena — Escenas 3D compartidas (L5 · 2026-09-28): crear una y abrir las mías o las que me
 * compartieron. Cada escena se abre en `/escena/<id>`.
 */

import { RigAutomatico } from "@/components/avatares/rig-automatico";
import { LanzadorEscenas } from "@/components/vivo/espacial/lanzador-escenas";

export const dynamic = "force-dynamic";

export default function PaginaEscenas() {
    return (
        <>
            <LanzadorEscenas destino="escena" />
            <div id="rig-automatico" className="mx-auto w-full max-w-2xl px-4 pb-6">
                <RigAutomatico />
            </div>
        </>
    );
}
