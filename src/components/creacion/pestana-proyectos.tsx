"use client";

// src/components/creacion/pestana-proyectos.tsx
// Pestaña de proyectos: lista con filtros (míos, compartidos, públicos, área, dueño).

import { useState } from "react";

// src/components/creacion/pestana-proyectos.tsx
// Pestaña de proyectos: lista con filtros.

export function filtrarProyectos(
    proyectos: any[], filtro: "todos" | "mios" | "compartidos",
) {
    if (filtro === "mios") return proyectos.filter(p => !p.compartido);
    if (filtro === "compartidos") return proyectos.filter(p => p.compartido);
    return proyectos;
}

export function PestanaProyectos() {
    const [filtro, setFiltro] = useState<"todos" | "mios" | "compartidos">("todos");

    return (
        <div className="space-y-4">
            <h2 className="text-xl font-bold">Proyectos</h2>
            <div className="flex gap-2">
                <button onClick={() => setFiltro("todos")}>Todos</button>
                <button onClick={() => setFiltro("mios")}>Míos</button>
                <button onClick={() => setFiltro("compartidos")}>Compartidos</button>
            </div>
            <div className="text-white/60">Lista con {filtro} en construcción.</div>
        </div>
    );
}
