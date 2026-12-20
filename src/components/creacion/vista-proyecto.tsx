"use client";

// src/components/creacion/vista-proyecto.tsx
// Vista detallada de un proyecto.

export function VistaProyecto({ proyectoId }: { proyectoId: string }) {
    return (
        <div className="space-y-4 rounded-2xl border border-white/10 bg-white/[0.03] p-6 backdrop-blur-xl">
            <h2 className="text-xl font-bold">Proyecto {proyectoId}</h2>
            <p className="text-white/60">Detalles del proyecto en construcción.</p>
        </div>
    );
}
