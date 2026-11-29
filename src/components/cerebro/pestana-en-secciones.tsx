"use client";

/**
 * CER1128-DISEÑO · Aplica el patrón de secciones desplegables y acomodables a una pestaña de Cerebros sin tocar su
 * contenido: la sección principal (abierta) lleva el panel de siempre y «Ajustes avanzados» (plegada por defecto)
 * lleva el acceso a los ajustes de la pestaña. Orden y plegado se recuerdan por aparato, con clave propia por pestaña.
 */

import type { ReactNode } from "react";
import { SlidersHorizontal } from "lucide-react";
import { SeccionesAcomodables, type SeccionAcomodable } from "@/components/organizar/secciones-acomodables";
import type { Almacen } from "@/lib/organizar/orden";

export interface PropsPestanaEnSecciones {
    /** Id de la pestaña (memoria, habilidades…): da la clave de guardado propia. */
    pestana: string;
    etiqueta: string;
    descripcion?: string;
    children: ReactNode;
    onAbrirAjustes: () => void;
    almacen?: Almacen | null;
}

export function PestanaEnSecciones({ pestana, etiqueta, descripcion, children, onAbrirAjustes, almacen }: PropsPestanaEnSecciones) {
    const secciones: SeccionAcomodable[] = [
        { id: "principal", titulo: etiqueta, descripcion, contenido: <div className="min-w-0">{children}</div>, testId: `seccion-${pestana}-principal` },
        {
            id: "avanzado",
            titulo: "Ajustes avanzados",
            descripcion: `Opciones menos frecuentes de ${etiqueta}.`,
            abiertaPorDefecto: false,
            testId: `seccion-${pestana}-avanzado`,
            contenido: (
                <button
                    type="button"
                    onClick={onAbrirAjustes}
                    className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-white/15 px-3 text-sm text-white/80 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300"
                >
                    <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
                    Abrir los ajustes de {etiqueta}
                </button>
            ),
        },
    ];
    return <SeccionesAcomodables clave={`starseed.cerebros.${pestana}.secciones.v1`} etiqueta={`Secciones de ${etiqueta}`} secciones={secciones} almacen={almacen} />;
}

export default PestanaEnSecciones;
