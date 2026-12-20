"use client";

/*
 * SelectorNivelGenesis — la entrada de /genesis con sus tres niveles (2026-10-10, contrato
 * architecture/genesis-niveles-malla-universal-estaciones.md §A):
 *   · Genesis (cada persona) · PoliGenesis (grupos y páginas) · MetaGenesis (desarrolladores).
 * GEN1220A (§A.1b): se abre en Genesis salvo que el enlace pida otro nivel y elegir MetaGenesis monta su
 * consola AQUÍ, con las tres pestañas arriba (antes un miembro saltaba solo a /metagenesis, sin pestañas).
 * MetaGenesis solo aparece si la página está abierta en esta máquina (bucle local) o si la cuenta
 * es miembro (`miAccesoMetaGenesis`). Los enlaces viejos `/genesis?pestana=…` (y `?ambito=`)
 * siguen abriendo MetaGenesis para quien tiene acceso. La consola de MetaGenesis se carga a
 * demanda: quien no la usa no la descarga.
 */

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { Code2, Loader2, UserCog, Users2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { miAccesoMetaGenesis } from "@/lib/metagenesis/accesos";
import { abiertoEnLaMac } from "@/lib/metagenesis/remoto";
import { MiGenesis } from "./mi-genesis";
import { CLAVE_NIVEL, NIVELES_GENESIS, nivelDeLaUrl, nivelInicial, type NivelGenesis } from "./niveles";

export { nivelDeLaUrl, type NivelGenesis };

const PoliGenesis = dynamic(() => import("./poligenesis").then((m) => m.PoliGenesis), { ssr: false });
const ConsolaMetaGenesis = dynamic(() => import("./consola-metagenesis").then((m) => m.ConsolaMetaGenesis), {
    ssr: false,
    loading: () => (
        <p className="flex items-center gap-2 text-xs text-white/50">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Abriendo la consola de MetaGenesis…
        </p>
    ),
});

const ICONOS: Record<NivelGenesis, typeof UserCog> = { mi: UserCog, poli: Users2, meta: Code2 };
const NIVELES = NIVELES_GENESIS.map((n) => ({ ...n, Icono: ICONOS[n.id] }));

/** Dirección de la consola nueva conservando solo `?pestana=`, `?ambito=`, `?canal=` y `?ventana=` de la URL de /genesis. */
export function urlConsolaMetaGenesis(search: string): string {
    const origen = new URLSearchParams(search);
    const destino = new URLSearchParams();
    for (const clave of ["pestana", "ambito", "canal", "ventana"]) {
        const v = origen.get(clave);
        if (v) destino.set(clave, v);
    }
    const q = destino.toString();
    return q ? `/metagenesis?${q}` : "/metagenesis";
}

/** Costura para las pruebas: la navegación al cambiar a la consola nueva. */
export const navegacion = { ir: (url: string) => window.location.replace(url) };

export function SelectorNivelGenesis() {
    const [meta, setMeta] = useState<boolean | null>(null);
    const [nivel, setNivel] = useState<NivelGenesis | null>(null);
    const [aviso, setAviso] = useState<string | null>(null);
    const [entidad, setEntidad] = useState<string | null>(null);

    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        setEntidad(params.get("entidad"));
        const pedido = nivelDeLaUrl(params);
        let guardado: string | null = null;
        try {
            guardado = window.localStorage.getItem(CLAVE_NIVEL);
        } catch {
            /* sin almacenamiento */
        }
        const decidir = (acceso: boolean) => {
            setMeta(acceso);
            // GEN1220A: se abre en Genesis salvo que el enlace pida otro nivel; nunca se salta solo a
            // MetaGenesis ni se sale de /genesis: las tres pestañas quedan siempre a la vista.
            const { nivel: inicial, sinAcceso } = nivelInicial(pedido, guardado, acceso);
            if (sinAcceso) setAviso("MetaGenesis es el Genesis de los desarrolladores del OS y tu cuenta no tiene acceso. Aquí tienes tu Genesis.");
            setNivel(inicial);
        };
        if (abiertoEnLaMac(window.location.hostname, window.location.port)) return decidir(true);
        void miAccesoMetaGenesis().then((a) => decidir(a?.miembro === true));
    }, []);

    const elegir = (n: NivelGenesis) => {
        setNivel(n);
        setAviso(null);
        try {
            // Lo último elegido solo se recuerda para Genesis y PoliGenesis (MetaGenesis nunca se abre sola).
            if (n !== "meta") window.localStorage.setItem(CLAVE_NIVEL, n);
            const url = new URL(window.location.href);
            url.searchParams.set("nivel", n);
            if (n !== "meta") url.searchParams.delete("pestana");
            window.history.replaceState(null, "", url.toString());
        } catch {
            /* la elección vale igual para esta visita */
        }
    };

    const visibles = NIVELES.filter((n) => n.id !== "meta" || meta === true);
    const actual = NIVELES.find((n) => n.id === nivel);

    return (
        <div className="space-y-5">
            <header className="space-y-3">
                <div>
                    <h1 className="text-2xl font-semibold">{actual?.nombre ?? "Genesis"}</h1>
                    <p className="mt-1 text-sm text-muted-foreground">{actual?.que ?? "Cambia tu sistema con un agente que propone y tú decides."}</p>
                </div>
                <div role="tablist" aria-label="Nivel de Genesis" className="flex flex-wrap gap-2">
                    {visibles.map((n) => (
                        <button
                            key={n.id}
                            type="button"
                            role="tab"
                            aria-selected={nivel === n.id}
                            onClick={() => elegir(n.id)}
                            data-testid={`genesis-nivel-${n.id}`}
                            className={cn(
                                "flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition-colors duration-200",
                                nivel === n.id ? "border-emerald-300/60 bg-emerald-500/15 text-white" : "border-white/15 text-white/65 hover:border-white/30 hover:text-white",
                            )}
                        >
                            <n.Icono className="h-4 w-4" aria-hidden /> {n.nombre}
                        </button>
                    ))}
                    {meta === null ? <Loader2 className="h-4 w-4 animate-spin self-center text-white/40" aria-label="Comprobando acceso" /> : null}
                </div>
                {aviso ? <p className="rounded-xl border border-amber-400/25 bg-amber-500/10 p-2 text-xs text-amber-100">{aviso}</p> : null}
            </header>
            {nivel === "mi" ? <MiGenesis /> : null}
            {nivel === "poli" ? <PoliGenesis entidadInicial={entidad} /> : null}
            {nivel === "meta" && meta ? <ConsolaMetaGenesis /> : null}
        </div>
    );
}
