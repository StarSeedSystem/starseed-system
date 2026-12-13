"use client";

import { Suspense } from "react";
import { DesignIntegrationCanvas } from "@/components/design-canvas/DesignIntegrationCanvas";
import { ArchivoCanalEnPagina } from "@/components/mando/espacio/banda-archivo-canal";
import { PersonaProvider } from "@/context/persona-context";

export default function DesignCanvasPage() {
    return (
        <div className="min-h-screen bg-[var(--background,#0F0F23)] text-white">
            {/* Archivo de un canal (`?canal=&ruta=`): el lienzo no tiene capas ni nodos de imagen o texto, así que se muestra y se copia. */}
            <Suspense fallback={null}>
                <div className="px-4 pt-3 empty:hidden">
                    <ArchivoCanalEnPagina aviso="El Design canvas aún no recibe archivos: usa el texto o abre la imagen y llévala al lienzo a mano." />
                </div>
            </Suspense>
            <PersonaProvider>
                <DesignIntegrationCanvas />
            </PersonaProvider>
        </div>
    );
}
