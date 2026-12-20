"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
    abrirSalaProyecto,
    filtrarAcciones,
    type AccionProyecto,
    type PresenciaProyecto,
} from "@/lib/creacion/proyecto-vivo";
import type { CanalColab, OyentesCanal } from "@/lib/vivo/doc-colaborativo/motor";
import { transporteEspacio } from "@/lib/vivo/doc-colaborativo/transporte-supabase";

export interface PresenciaProyectoProps {
    /** Espacio (os_spaces) del proyecto: una sala por proyecto. */
    espacioId: string;
    yo: { uid: string | null; nombre: string; color: string };
    /** Área y archivo en que está esta pestaña ahora mismo. */
    area: string | null;
    archivo: string | null;
    /** Solo para pruebas o transportes propios; por defecto, el canal del espacio. */
    abrirCanal?: (oyentes: OyentesCanal) => CanalColab;
}

type Sala = ReturnType<typeof abrirSalaProyecto>;

const hora = (t: number) => new Date(t).toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" });

/** Quién está en el proyecto (área y archivo, con su color) y el registro de acciones en vivo. */
export function PresenciaProyecto({ espacioId, yo, area, archivo, abrirCanal }: PresenciaProyectoProps) {
    const [presentes, setPresentes] = useState<PresenciaProyecto[]>([]);
    const [acciones, setAcciones] = useState<AccionProyecto[]>([]);
    const [soloArea, setSoloArea] = useState(false);
    const [persona, setPersona] = useState("");
    const sala = useRef<Sala | null>(null);
    const yoRef = useRef(yo);
    yoRef.current = yo;
    const claveTab = useMemo(() => `tab-${Math.random().toString(36).slice(2, 10)}`, []);

    useEffect(() => {
        const abrir = abrirCanal ?? ((o: OyentesCanal) => transporteEspacio(espacioId).abrirCanal(claveTab, o));
        const s = abrirSalaProyecto(
            { abrirCanal: abrir, yo: yoRef.current, alCambiar: (e) => { setPresentes(e.presentes); setAcciones(e.acciones); } },
            claveTab,
        );
        sala.current = s;
        return () => { s.cerrar(); sala.current = null; };
    }, [espacioId, abrirCanal, claveTab]);

    // Cada cambio de área o archivo se anuncia y queda en el registro.
    useEffect(() => {
        sala.current?.irA(area, archivo);
        if (area || archivo) sala.current?.registrar(archivo ? "Abrió un archivo" : "Entró en un área", area, archivo);
    }, [area, archivo]);

    const visibles = useMemo(() => {
        const base = filtrarAcciones(acciones, { area: soloArea && area ? area : undefined });
        const q = persona.trim().toLowerCase();
        return (q ? base.filter((a) => a.nombre.toLowerCase().includes(q)) : base).slice(-50).reverse();
    }, [acciones, soloArea, area, persona]);

    return (
        <section aria-label="Presencia en el proyecto" className="space-y-3 rounded-lg border p-3">
            <div className="flex flex-wrap items-center gap-2">
                <Users className="h-4 w-4" aria-hidden />
                <span className="text-sm font-medium">{presentes.length ? `${presentes.length} más en el proyecto` : "Estás solo en el proyecto"}</span>
                {presentes.map((p) => (
                    <Badge key={p.clave} variant="outline" title={p.archivo ?? p.area ?? "Sin área"} style={{ borderColor: p.color }}>
                        <span className="mr-1 inline-block h-2 w-2 rounded-full" style={{ background: p.color }} aria-hidden />
                        {p.nombre}{p.area ? ` · ${p.area}` : ""}{p.archivo ? ` · ${p.archivo}` : ""}
                    </Badge>
                ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
                <Input value={persona} onChange={(e) => setPersona(e.target.value)} placeholder="Filtrar por persona" className="h-8 max-w-48" />
                <label className="flex cursor-pointer items-center gap-1 text-xs">
                    <input type="checkbox" className="cursor-pointer" checked={soloArea} disabled={!area} onChange={(e) => setSoloArea(e.target.checked)} />
                    Solo esta área
                </label>
            </div>
            <ul className="max-h-48 space-y-1 overflow-auto text-xs" aria-live="polite">
                {visibles.length === 0 && <li className="text-muted-foreground">Aún no hay acciones registradas.</li>}
                {visibles.map((a) => (
                    <li key={a.id}>
                        <span className="text-muted-foreground">{hora(a.t)}</span> <strong>{a.nombre}</strong> {a.que}
                        {a.area ? ` · ${a.area}` : ""}{a.archivo ? ` · ${a.archivo}` : ""}
                    </li>
                ))}
            </ul>
        </section>
    );
}
