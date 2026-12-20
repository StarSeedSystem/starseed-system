"use client";

// src/components/creacion/pestana-proyectos.tsx
// Pestaña de proyectos: lista con filtros (míos, compartidos, públicos, área, dueño).

import { useCallback, useEffect, useState } from "react";
import { type Proyecto } from "@/lib/creacion/proyectos-almacen";

export interface ProyectoConEstado extends Proyecto {
    compartido: boolean;
}

export function filtrarProyectos(
    proyectos: ProyectoConEstado[], filtro: "todos" | "mios" | "compartidos",
) {
    if (filtro === "mios") return proyectos.filter(p => !p.compartido);
    if (filtro === "compartidos") return proyectos.filter(p => p.compartido);
    return proyectos;
}

interface ResultadoApi {
    ok: boolean;
    data?: Proyecto[];
    error?: string;
}

function computarCompartido(p: Proyecto, userId: string | null): boolean {
    if (!userId) return false;
    return p.visibilidad === "compartida" ||
           (p.participantes?.length ?? 0) > 0 ||
           Boolean(p.permisos?.lectura?.some(id => id !== userId)) ||
           Boolean(p.permisos?.escritura?.some(id => id !== userId)) ||
           Boolean(p.permisos?.admin?.some(id => id !== userId));
}

export function PestanaProyectos() {
    const [filtro, setFiltro] = useState<"todos" | "mios" | "compartidos">("todos");
    const [proyectos, setProyectos] = useState<Proyecto[]>([]);
    const [cargando, setCargando] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const cargarProyectos = useCallback(async () => {
        setCargando(true);
        setError(null);
        try {
            const res = await fetch("/api/creacion/proyectos");
            const datos: ResultadoApi = await res.json();
            if (!datos.ok) throw new Error(datos.error || "Error al cargar");
            setProyectos(datos.data || []);
        } catch (e) {
            setError(e instanceof Error ? e.message : "Error desconocido");
        } finally {
            setCargando(false);
        }
    }, []);

    useEffect(() => {
        cargarProyectos();
    }, [cargarProyectos]);

    const filtrados = filtrarProyectos(
        proyectos.map(p => ({ ...p, compartido: computarCompartido(p, null) })),
        filtro
    );

    return (
        <div className="space-y-4">
            <h2 className="text-xl font-bold">Proyectos</h2>
            <div className="flex gap-2">
                <button
                    onClick={() => setFiltro("todos")}
                    className={`px-3 py-1 text-sm rounded-lg ${filtro === "todos" ? "bg-emerald-500/20 text-emerald-300" : "bg-white/10 text-white/50 hover:bg-white/15"}`}
                >
                    Todos
                </button>
                <button
                    onClick={() => setFiltro("mios")}
                    className={`px-3 py-1 text-sm rounded-lg ${filtro === "mios" ? "bg-emerald-500/20 text-emerald-300" : "bg-white/10 text-white/50 hover:bg-white/15"}`}
                >
                    Míos
                </button>
                <button
                    onClick={() => setFiltro("compartidos")}
                    className={`px-3 py-1 text-sm rounded-lg ${filtro === "compartidos" ? "bg-emerald-500/20 text-emerald-300" : "bg-white/10 text-white/50 hover:bg-white/15"}`}
                >
                    Compartidos
                </button>
            </div>
            {cargando && <div className="text-white/60">Cargando proyectos...</div>}
            {error && <div className="text-rose-400">{error}</div>}
            {!cargando && !error && (
                <>
                    {filtrados.length === 0 ? (
                        <div className="text-white/40">No hay proyectos con este filtro.</div>
                    ) : (
                        <ul className="space-y-2">
                            {filtrados.map((p) => (
                                <li key={p.id} className="border border-white/10 rounded-lg p-3">
                                    <div className="font-medium">{p.nombre}</div>
                                    <div className="text-xs text-white/40">
                                        {p.visibilidad} • {p.tipo}
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}
                </>
            )}
        </div>
    );
}
